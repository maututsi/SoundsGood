// Pruebas de la etapa 3: importar audios a un proyecto, dibujarlos en la línea
// de tiempo y controlar la reproducción (con el motor falso de test/fake-engine).

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { renderApp } from '../test/render-app'

const choose = (): HTMLElement => screen.getByRole('button', { name: 'Elige un sonido' })
const position = (): HTMLElement => screen.getByTestId('transport-position')

async function withImportedAudio(): Promise<ReturnType<typeof renderApp>> {
  const result = renderApp({ route: '/proyecto/p1', chosenFiles: ['C:\\Audio\\entrevista.wav'] })
  await waitFor(() => expect(choose()).toBeEnabled())
  fireEvent.click(choose())
  await screen.findByRole('group', { name: 'Pista entrevista.wav' })
  return result
}

afterEach(() => {
  // Restaura el ancho simulado en las pruebas de la regla.
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth
})

describe('importar audios', () => {
  it('un proyecto nuevo muestra solo la zona para importar', async () => {
    const { engine } = renderApp({ route: '/proyecto/p1' })

    expect(
      await screen.findByText('Arrastra un audio aquí para sumarlo como pista o')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Grabar una pista' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Reproducción' })).not.toBeInTheDocument()
    await waitFor(() => expect(engine.setActiveProject).toHaveBeenCalledWith('p1'))
  })

  it('"Elige un sonido" importa los audios elegidos como pistas nuevas', async () => {
    const { engine } = renderApp({
      route: '/proyecto/p1',
      chosenFiles: ['C:\\Audio\\entrevista.wav', 'C:\\Audio\\musica.mp3']
    })
    await waitFor(() => expect(choose()).toBeEnabled())

    fireEvent.click(choose())

    const first = await screen.findByRole('group', { name: 'Pista entrevista.wav' })
    expect(within(first).getByTestId('clip')).toHaveTextContent('entrevista.wav')
    expect(screen.getByRole('group', { name: 'Pista musica.mp3' })).toBeInTheDocument()
    expect(engine.chooseAndImport).toHaveBeenCalledWith('p1')
    expect(screen.getByRole('button', { name: 'Grabar nueva pista' })).toBeInTheDocument()
    expect(position()).toHaveTextContent('0:00')
    expect(screen.getByText('/ 0:02')).toBeInTheDocument()
  })

  it('cancelar el diálogo no cambia nada', async () => {
    renderApp({ route: '/proyecto/p1', chosenFiles: [] })
    await waitFor(() => expect(choose()).toBeEnabled())

    fireEvent.click(choose())

    await waitFor(() => expect(choose()).toBeEnabled())
    expect(screen.queryByTestId('clip')).not.toBeInTheDocument()
  })

  it('arrastrar archivos los importa con su ruta en disco', async () => {
    const { engine } = renderApp({ route: '/proyecto/p1' })
    await waitFor(() => expect(choose()).toBeEnabled())
    const file = new File(['audio'], 'voz.flac')

    fireEvent.drop(
      screen.getByText('Arrastra un audio aquí para sumarlo como pista o').closest('section, div')!,
      {
        dataTransfer: { files: [file], types: ['Files'] }
      }
    )

    expect(await screen.findByRole('group', { name: 'Pista voz.flac' })).toBeInTheDocument()
    expect(engine.importFile).toHaveBeenCalledWith('p1', 'C:\\Audio\\voz.flac')
  })

  it('un archivo que no es audio muestra el error del motor', async () => {
    renderApp({ route: '/proyecto/p1', chosenFiles: ['C:\\Docs\\notas.txt'] })
    await waitFor(() => expect(choose()).toBeEnabled())

    fireEvent.click(choose())

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo abrir notas.txt')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sin motor de audio lo explica y no deja importar', async () => {
    renderApp({ route: '/proyecto/p1', engine: { available: false, error: 'Falta el addon' } })

    expect(await screen.findByText(/El motor de audio no está disponible/)).toBeInTheDocument()
    expect(choose()).toBeDisabled()
  })
})

describe('reproducción', () => {
  it('Reproducir y Pausar llaman al motor y cambian el botón', async () => {
    const { engine } = await withImportedAudio()

    fireEvent.click(screen.getByRole('button', { name: 'Reproducir' }))
    expect(await screen.findByRole('button', { name: 'Pausar' })).toBeInTheDocument()
    expect(engine.play).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }))
    expect(await screen.findByRole('button', { name: 'Reproducir' })).toBeInTheDocument()
    expect(engine.pause).toHaveBeenCalled()
  })

  it('la posición que avisa el motor se muestra en el tiempo', async () => {
    const { engine } = await withImportedAudio()

    act(() => engine.emit({ playing: true, position: 48000 * 1.5 }))

    expect(position()).toHaveTextContent('0:01')
    expect(screen.getByRole('button', { name: 'Pausar' })).toBeInTheDocument()
  })

  it('adelantar y retroceder mueven el cursor 5 segundos sin salirse', async () => {
    const { engine } = await withImportedAudio()

    fireEvent.click(screen.getByRole('button', { name: 'Adelantar 5 segundos' }))
    await waitFor(() => expect(engine.seek).toHaveBeenLastCalledWith(5))
    expect(
      await screen.findByText('0:02', { selector: '[data-testid="transport-position"]' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Retroceder 5 segundos' }))
    await waitFor(() => expect(engine.seek).toHaveBeenLastCalledWith(0))
  })

  it('Espacio reproduce y pausa, pero no si el foco está en un botón', async () => {
    const { engine } = await withImportedAudio()

    fireEvent.keyDown(document.body, { code: 'Space' })
    expect(await screen.findByRole('button', { name: 'Pausar' })).toBeInTheDocument()

    fireEvent.keyDown(screen.getByRole('button', { name: 'Pausar' }), { code: 'Space' })
    expect(engine.pause).not.toHaveBeenCalled()

    fireEvent.keyDown(document.body, { code: 'Space' })
    expect(await screen.findByRole('button', { name: 'Reproducir' })).toBeInTheDocument()
  })

  it('un clic en la regla mueve el cursor a ese tiempo', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => 600
    })
    const { engine } = await withImportedAudio()

    // 600 px para 30 s visibles = 20 px/s → x = 20 es el segundo 1.
    fireEvent.click(screen.getByTestId('ruler'), { clientX: 20 })

    await waitFor(() => expect(engine.seek).toHaveBeenLastCalledWith(1))
    expect(screen.getByTestId('playhead')).toHaveStyle({ left: '20px' })
  })

  it('salir del proyecto pausa la reproducción', async () => {
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByRole('button', { name: 'Reproducir' }))
    await screen.findByRole('button', { name: 'Pausar' })

    fireEvent.click(screen.getByRole('link', { name: 'Inicio' }))

    await waitFor(() => expect(engine.pause).toHaveBeenCalled())
  })
})
