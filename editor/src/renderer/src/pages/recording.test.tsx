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

  it('la ✕ cierra "Grabar audio" y, mientras se graba, también descarta la toma', async () => {
    const { engine } = await openRecorder()
    fireEvent.click(within(dialog('Grabar audio')).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Grabar una pista' }))
    fireEvent.click(screen.getByRole('button', { name: 'Comenzar a grabar' }))
    const recording = await screen.findByRole('dialog', { name: 'Grabando audio' })
    fireEvent.click(within(recording).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(engine.discardTake).toHaveBeenCalledWith('toma-1'))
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
