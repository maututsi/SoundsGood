// Pruebas de la etapa 5: el flujo Grabar audio → Grabando → ¿Suena bien? →
// Usar / descartar, y "Elegir sonidos" con vista previa y selección múltiple
// (con el motor falso de test/fake-engine).

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderApp } from '../test/render-app'

const dialog = (name: string | RegExp): HTMLElement => screen.getByRole('dialog', { name })

async function openRecorder(
  options: Parameters<typeof renderApp>[0] = {}
): Promise<ReturnType<typeof renderApp>> {
  const result = renderApp({ route: '/proyecto/p1', ...options })
  const record = await screen.findByRole('button', { name: 'Grabar una pista' })
  await waitFor(() => expect(record).toBeEnabled())
  fireEvent.click(record)
  return result
}

/** Desde "Grabar audio": graba y detiene, hasta llegar a "¿Suena bien?". */
async function recordTake(engine: ReturnType<typeof renderApp>['engine']): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Comenzar a grabar' }))
  await screen.findByRole('dialog', { name: 'Grabando audio' })
  act(() => engine.emitRecording({ recording: true, level: 0.2, position: 48000 * 2 }))
  fireEvent.click(screen.getByRole('button', { name: 'Detener la grabación' }))
  await screen.findByRole('dialog', { name: '¿Suena bien?' })
}

describe('grabar una pista', () => {
  it('abre "Grabar audio" con el botón del micrófono', async () => {
    await openRecorder()

    const modal = dialog('Grabar audio')
    expect(modal).toHaveAccessibleDescription('Presiona cuando quieras comenzar a grabar')
    expect(within(modal).getByRole('button', { name: 'Comenzar a grabar' })).toHaveFocus()
    expect(within(modal).queryByRole('timer')).not.toBeInTheDocument()
  })

  it('Grabando: el cronómetro y el anillo siguen al motor', async () => {
    const { engine } = await openRecorder()

    fireEvent.click(screen.getByRole('button', { name: 'Comenzar a grabar' }))
    const modal = await screen.findByRole('dialog', { name: 'Grabando audio' })
    expect(engine.startRecording).toHaveBeenCalled()
    expect(modal).toHaveAccessibleDescription('Presiona para detener la grabación')
    expect(within(modal).getByRole('timer')).toHaveTextContent('0:00')

    act(() => engine.emitRecording({ recording: true, level: 0, position: 0 }))
    const quiet = Number(screen.getByTestId('level-ring').getAttribute('data-level'))
    act(() => engine.emitRecording({ recording: true, level: 0.25, position: 48000 * 14 }))
    expect(within(modal).getByRole('timer')).toHaveTextContent('0:14')
    const loud = Number(screen.getByTestId('level-ring').getAttribute('data-level'))
    expect(quiet).toBe(0)
    expect(loud).toBeGreaterThan(0.5)
  })

  it('detener lleva a "¿Suena bien?" y reproduce la toma', async () => {
    const { engine } = await openRecorder()
    await recordTake(engine)

    expect(engine.stopRecording).toHaveBeenCalled()
    expect(engine.previewTake).toHaveBeenCalledWith('toma-1')
    const modal = dialog('¿Suena bien?')
    expect(modal).toHaveAccessibleDescription('Escucha la grabación')
    await waitFor(() =>
      expect(within(modal).getByRole('button', { name: 'Pausar' })).toBeInTheDocument()
    )
    expect(screen.getByTestId('preview-time')).toHaveTextContent('0:00 / 0:03')

    // La posición avanza con los avisos del motor y el control la mueve.
    act(() => engine.emitPreview({ position: 48000 * 2 }))
    expect(screen.getByTestId('preview-time')).toHaveTextContent('0:02 / 0:03')
    fireEvent.change(within(modal).getByRole('slider', { name: 'Posición de la grabación' }), {
      target: { value: '1' }
    })
    expect(engine.previewSeek).toHaveBeenCalledWith(1)

    fireEvent.click(within(modal).getByRole('button', { name: 'Pausar' }))
    await waitFor(() => expect(engine.previewPause).toHaveBeenCalled())
    fireEvent.click(await within(modal).findByRole('button', { name: 'Reproducir' }))
    await waitFor(() => expect(engine.previewPlay).toHaveBeenCalled())
  })

  it('"Usar" agrega la grabación como pista nueva y cierra', async () => {
    const { engine } = await openRecorder()
    await recordTake(engine)

    fireEvent.click(within(dialog('¿Suena bien?')).getByRole('button', { name: 'Usar' }))

    const track = await screen.findByRole('group', { name: 'Pista Grabación' })
    expect(within(track).getByTestId('clip')).toBeInTheDocument()
    expect(engine.commitTake).toHaveBeenCalledWith('p1', 'toma-1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(engine.discardTake).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Grabar nueva pista' })).toBeInTheDocument()
  })

  it('"descartar y regrabar" borra la toma y regresa a "Grabar audio"', async () => {
    const { engine } = await openRecorder()
    await recordTake(engine)

    fireEvent.click(screen.getByRole('button', { name: 'descartar y regrabar' }))

    expect(await screen.findByRole('dialog', { name: 'Grabar audio' })).toBeInTheDocument()
    expect(engine.discardTake).toHaveBeenCalledWith('toma-1')
    expect(engine.takes.size).toBe(0)
    expect(screen.queryByTestId('clip')).not.toBeInTheDocument()

    // Se puede volver a grabar.
    await recordTake(engine)
    expect(engine.previewTake).toHaveBeenLastCalledWith('toma-2')
  })

  it('cerrar mientras se graba detiene y descarta la grabación', async () => {
    const { engine } = await openRecorder()
    fireEvent.click(screen.getByRole('button', { name: 'Comenzar a grabar' }))
    await screen.findByRole('dialog', { name: 'Grabando audio' })

    // Un clic fuera no cierra mientras se graba; Escape sí.
    fireEvent.mouseDown(screen.getByTestId('modal-overlay'))
    expect(dialog('Grabando audio')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(engine.discardTake).toHaveBeenCalledWith('toma-1'))
    expect(engine.takes.size).toBe(0)
  })

  it('cerrar en "¿Suena bien?" descarta la toma y detiene la vista previa', async () => {
    const { engine } = await openRecorder()
    await recordTake(engine)

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(engine.discardTake).toHaveBeenCalledWith('toma-1'))
    expect(engine.previewStop).toHaveBeenCalled()
    expect(screen.queryByTestId('clip')).not.toBeInTheDocument()
  })

  it('sin micrófono muestra el error y deja intentar de nuevo', async () => {
    await openRecorder({ recordingError: 'No se encontró un micrófono.' })

    fireEvent.click(screen.getByRole('button', { name: 'Comenzar a grabar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontró un micrófono.')
    expect(dialog('Grabar audio')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Comenzar a grabar' })).toBeEnabled()
  })
})

describe('elegir sonidos', () => {
  async function openChooser(): Promise<ReturnType<typeof renderApp>> {
    const result = renderApp({ route: '/proyecto/p1' })
    const choose = await screen.findByRole('button', { name: 'Elige un sonido' })
    await waitFor(() => expect(choose).toBeEnabled())
    fireEvent.click(choose)
    await screen.findByRole('region', { name: 'Efectos' })
    return result
  }

  it('muestra la biblioteca por categoría, de 4 en 4', async () => {
    const { engine } = await openChooser()

    const modal = dialog('Elegir sonidos')
    expect(engine.listExampleSounds).toHaveBeenCalled()
    expect(within(modal).getByRole('radio', { name: 'Biblioteca' })).toBeChecked()
    const effects = within(modal).getByRole('region', { name: 'Efectos' })
    expect(within(effects).getAllByRole('listitem')).toHaveLength(4)
    expect(within(effects).getByText('0:01 • Sounds Good')).toBeInTheDocument()
    fireEvent.click(within(effects).getByRole('button', { name: 'Ver más de Efectos' }))
    expect(within(effects).getAllByRole('listitem')).toHaveLength(1)
    expect(within(effects).getByText('Ruido rosa')).toBeInTheDocument()
    expect(within(modal).getByRole('region', { name: 'Tonos' })).toBeInTheDocument()
    expect(within(modal).getByRole('button', { name: 'Usar' })).toBeDisabled()
  })

  it('▶ reproduce la vista previa y el mismo botón la pausa', async () => {
    const { engine } = await openChooser()

    fireEvent.click(screen.getByRole('button', { name: 'Escuchar Campanita' }))
    const pause = await screen.findByRole('button', { name: 'Pausar Campanita' })
    expect(engine.previewFile).toHaveBeenCalledWith('C:\\Ejemplos\\campanita.wav')

    fireEvent.click(pause)
    await screen.findByRole('button', { name: 'Escuchar Campanita' })
    expect(engine.previewPause).toHaveBeenCalled()

    // Otro sonido reemplaza al anterior.
    fireEvent.click(screen.getByRole('button', { name: 'Escuchar Click' }))
    await screen.findByRole('button', { name: 'Pausar Click' })
    expect(screen.getByRole('button', { name: 'Escuchar Campanita' })).toBeInTheDocument()

    // Cuando termina, el botón regresa a ▶.
    act(() => engine.emitPreview({ playing: false }))
    expect(screen.getByRole('button', { name: 'Escuchar Click' })).toBeInTheDocument()
  })

  it('elige varios sonidos y "Usar" los importa en ese orden', async () => {
    const { engine } = await openChooser()

    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Click' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Tono de 440 Hz' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Campanita' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Campanita' }))
    fireEvent.click(screen.getByRole('button', { name: 'Usar (2)' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByRole('group', { name: 'Pista tono-440.wav' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Pista click.wav' })).toBeInTheDocument()
    expect(engine.importFile).toHaveBeenNthCalledWith(1, 'p1', 'C:\\Ejemplos\\click.wav')
    expect(engine.importFile).toHaveBeenNthCalledWith(2, 'p1', 'C:\\Ejemplos\\tono-440.wav')
    expect(engine.previewStop).toHaveBeenCalled()
  })

  it('la búsqueda filtra por nombre', async () => {
    await openChooser()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar audio' }), {
      target: { value: 'tono' }
    })
    expect(screen.queryByRole('region', { name: 'Efectos' })).not.toBeInTheDocument()
    expect(screen.getByText('Tono de 440 Hz')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar audio' }), {
      target: { value: 'xyz' }
    })
    expect(screen.getByText('No hay sonidos que coincidan con “xyz”.')).toBeInTheDocument()
  })

  it('"Tus audios" está vacío hasta que haya cuentas', async () => {
    await openChooser()

    fireEvent.click(screen.getByRole('radio', { name: 'Tus audios' }))
    expect(screen.getByRole('region', { name: 'Tus audios sin publicar' })).toHaveTextContent(
      'Nada por aquí…'
    )
    expect(screen.getByRole('region', { name: 'Tus audios publicados' })).toHaveTextContent(
      'Nada por aquí…'
    )
  })
})
