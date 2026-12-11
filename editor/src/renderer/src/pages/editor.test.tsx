// Pruebas de la etapa 3: importar audios a un proyecto, dibujarlos en la línea
// de tiempo y controlar la reproducción (con el motor falso de test/fake-engine).

import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EngineClip } from '../../../shared/engine'
import { renderApp } from '../test/render-app'

const choose = (): HTMLElement => screen.getByRole('button', { name: 'Elige un sonido' })

/** "Elige un sonido" → "Abrir desde tu computadora…" (el diálogo del sistema, simulado). */
async function browse(): Promise<void> {
  fireEvent.click(choose())
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir desde tu computadora…' }))
}
const position = (): HTMLElement => screen.getByTestId('transport-position')

/** Abre una herramienta de la barra (Volumen, Desvanecer, Efectos, Velocidad) si está cerrada. */
function openTool(name: string): void {
  const button = screen.getByRole('button', { name })
  if (button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button)
}

async function withImportedAudio(): Promise<ReturnType<typeof renderApp>> {
  const result = renderApp({ route: '/proyecto/p1', chosenFiles: ['C:\\Audio\\entrevista.wav'] })
  await waitFor(() => expect(choose()).toBeEnabled())
  await browse()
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

  it('"Abrir desde tu computadora…" importa los audios elegidos como pistas nuevas', async () => {
    const { engine } = renderApp({
      route: '/proyecto/p1',
      chosenFiles: ['C:\\Audio\\entrevista.wav', 'C:\\Audio\\musica.mp3']
    })
    await waitFor(() => expect(choose()).toBeEnabled())

    await browse()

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

    await browse()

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

    await browse()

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
      get: () => 672
    })
    const { engine } = await withImportedAudio()

    // 600 px para 30 s visibles = 20 px/s → x = 20 es el segundo 1.
    fireEvent.pointerDown(screen.getByTestId('ruler'), { clientX: 20, button: 0 })
    fireEvent.pointerUp(window, { clientX: 20 })

    await waitFor(() => expect(engine.seek).toHaveBeenLastCalledWith(1))
    expect(screen.getByTestId('playhead')).toHaveStyle({ left: '20px' })
  })

  it.each([
    ['la bolita', 'playhead-handle'],
    ['la línea', 'playhead-grip'],
    ['la regla', 'ruler']
  ])('el cursor se arrastra desde %s y sigue al puntero', async (_, testId) => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => 672
    })
    const { engine } = await withImportedAudio()
    const playhead = screen.getByTestId('playhead')

    // 20 px/s y el audio dura 2 s: agarrar en x = 0, arrastrar a x = 30 (1.5 s), pasar del
    // final (se queda en 2 s, x = 40) y soltar en x = 10 (0.5 s).
    fireEvent.pointerDown(screen.getByTestId(testId), { clientX: 0, button: 0 })
    fireEvent.pointerMove(window, { clientX: 30 })
    expect(playhead).toHaveStyle({ left: '30px' })
    expect(playhead.closest('[class*="scrubbing"]')).not.toBeNull()
    await waitFor(() => expect(engine.seek).toHaveBeenLastCalledWith(1.5))
    fireEvent.pointerMove(window, { clientX: 300 })
    expect(playhead).toHaveStyle({ left: '40px' })

    fireEvent.pointerUp(window, { clientX: 10 })
    await waitFor(() => expect(engine.seek).toHaveBeenLastCalledWith(0.5))
    await waitFor(() => expect(playhead).toHaveStyle({ left: '10px' }))
    expect(playhead.closest('[class*="scrubbing"]')).toBeNull()

    // Ya suelto, mover el puntero no mueve el cursor.
    const calls = vi.mocked(engine.seek).mock.calls.length
    fireEvent.pointerMove(window, { clientX: 30 })
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(engine.seek).toHaveBeenCalledTimes(calls)
    expect(playhead).toHaveStyle({ left: '10px' })
  })

  it('salir del proyecto pausa la reproducción', async () => {
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByRole('button', { name: 'Reproducir' }))
    await screen.findByRole('button', { name: 'Pausar' })

    fireEvent.click(screen.getByRole('link', { name: 'Inicio' }))

    await waitFor(() => expect(engine.pause).toHaveBeenCalled())
  })
})

describe('copiar y pegar clips', () => {
  const press = (key: string): boolean => fireEvent.keyDown(window, { key, ctrlKey: true })

  it('Ctrl+C copia el clip y Ctrl+V lo pega en otro proyecto, en una pista nueva y en el cursor', async () => {
    const { engine } = await withImportedAudio()
    // Sin nada copiado, Ctrl+V no hace nada.
    press('v')
    expect(engine.pasteClip).not.toHaveBeenCalled()

    fireEvent.click(screen.getByTestId('clip'))
    const clipId = engine.projects.get('p1')!.tracks[0].clips[0].id
    press('c')
    await act(async () => undefined)
    expect(engine.copyClip).toHaveBeenCalledWith('p1', clipId)

    fireEvent.click(
      within(screen.getByRole('tablist', { name: 'Proyectos abiertos' })).getByRole('tab', {
        name: 'Episodio 2'
      })
    )
    await waitFor(() => expect(engine.setActiveProject).toHaveBeenLastCalledWith('p2'))
    act(() => engine.emit({ position: 24000 }))
    press('v')

    const lane = await screen.findByRole('group', { name: 'Pista Pista 1' })
    expect(within(lane).getByTestId('clip')).toHaveTextContent('entrevista.wav')
    expect(engine.pasteClip).toHaveBeenCalledWith('p2', {
      trackId: null,
      trackName: 'Pista 1',
      timelineStart: 24000
    })
    expect(engine.projects.get('p2')!.sources).toHaveLength(1)

    // Se puede deshacer.
    press('z')
    await waitFor(() => expect(screen.queryByTestId('clip')).not.toBeInTheDocument())
  })

  it('en el mismo proyecto pega en la pista del clip seleccionado', async () => {
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByTestId('clip'))
    press('c')
    await act(async () => undefined)

    act(() => engine.emit({ position: 96000 }))
    press('v')

    const lane = screen.getByRole('group', { name: 'Pista entrevista.wav' })
    await waitFor(() => expect(within(lane).getAllByTestId('clip')).toHaveLength(2))
    expect(engine.pasteClip).toHaveBeenCalledWith('p1', {
      trackId: engine.projects.get('p1')!.tracks[0].id,
      trackName: 'Pista 2',
      timelineStart: 96000
    })
    expect(engine.projects.get('p1')!.sources).toHaveLength(1)
  })

  it('Ctrl+C dentro de un campo de texto no copia el clip', async () => {
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByTestId('clip'))
    // El editor ya no tiene campos de texto fijos (el zoom son botones): se usa uno de prueba.
    const field = document.body.appendChild(document.createElement('input'))
    fireEvent.keyDown(field, { key: 'c', ctrlKey: true })
    await act(async () => undefined)
    expect(engine.copyClip).not.toHaveBeenCalled()
    field.remove()
  })
})

describe('edición de la etapa 4', () => {
  it('corta en el cursor y deshace/rehace con botones y teclado', async () => {
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByTestId('clip'))
    act(() => engine.emit({ position: 48000 }))
    fireEvent.click(screen.getByRole('button', { name: 'Cortar' }))
    await waitFor(() => expect(screen.getAllByTestId('clip')).toHaveLength(2))
    expect(engine.execute).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ type: 'split_clip', at: 48000 })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(screen.getAllByTestId('clip')).toHaveLength(1))
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true })
    await waitFor(() => expect(screen.getAllByTestId('clip')).toHaveLength(2))
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    await waitFor(() => expect(screen.getAllByTestId('clip')).toHaveLength(1))
  })

  it('silencia, borra y recupera un clip; agrega y elimina una pista', async () => {
    await withImportedAudio()
    const mute = screen.getByRole('button', { name: 'Silenciar entrevista.wav' })
    fireEvent.click(mute)
    await waitFor(() => expect(mute).toHaveAttribute('aria-pressed', 'true'))
    fireEvent.click(screen.getByTestId('clip'))
    fireEvent.click(screen.getByRole('button', { name: 'Borrar clip' }))
    await waitFor(() => expect(screen.queryByTestId('clip')).not.toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    await screen.findByTestId('clip')
    fireEvent.click(screen.getByRole('button', { name: 'Agregar pista' }))
    await screen.findByRole('group', { name: 'Pista Pista 2' })
    fireEvent.click(screen.getByRole('button', { name: 'Borrar pista Pista 2' }))
    await waitFor(() =>
      expect(screen.queryByRole('group', { name: 'Pista Pista 2' })).not.toBeInTheDocument()
    )
  })

  it('las lupas acercan y alejan la línea de tiempo en saltos, de 1× a 8×', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1000 })
    await withImportedAudio()
    const zoomIn = screen.getByRole('button', { name: 'Acercar' })
    const zoomOut = screen.getByRole('button', { name: 'Alejar' })
    const width = (): string =>
      document.querySelector<HTMLElement>('[style*="max(100%"]')?.style.width ?? ''
    // La línea de tiempo se ensancha con el zoom.
    const at1 = width()
    expect(zoomOut).toBeDisabled()

    fireEvent.click(zoomIn)
    expect(zoomOut).toBeEnabled()
    expect(width()).not.toBe(at1)
    fireEvent.click(zoomOut)
    expect(width()).toBe(at1)
    expect(zoomOut).toBeDisabled()

    for (let i = 0; i < 9; i++) fireEvent.click(zoomIn)
    expect(zoomIn).toBeDisabled()
  })

  it('mueve un clip entre pistas con zoom sin importar archivos', async () => {
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 972 })
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar pista' }))
    const lane = await screen.findByRole('group', { name: 'Pista Pista 2' })
    // 1× → 1.25× → 1.5× → 2×
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Acercar' }))
    const id = engine.projects.get('p1')!.tracks[0].clips[0].id
    const drop = createEvent.drop(lane, {
      clientX: 120,
      dataTransfer: {
        getData: () => JSON.stringify({ id, offset: 0 }),
        types: ['application/x-soundsgood-clip']
      }
    })
    Object.defineProperty(drop, 'clientX', { value: 120 })
    fireEvent(lane, drop)
    await waitFor(() => expect(within(lane).getAllByTestId('clip')).toHaveLength(1))
    expect(engine.execute).toHaveBeenLastCalledWith(
      'p1',
      expect.objectContaining({ type: 'move_clip', timelineStart: 96000 })
    )
    expect(
      within(screen.getByRole('group', { name: 'Pista entrevista.wav' })).queryByTestId('clip')
    ).not.toBeInTheDocument()
  })
})

it('aplica volumen y fades al clip seleccionado y permite deshacerlos', async () => {
  const { engine } = await withImportedAudio()
  fireEvent.click(screen.getByTestId('clip'))
  openTool('Volumen')
  fireEvent.change(screen.getByLabelText('Volumen (dB)'), { target: { value: '-6' } })
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar volumen' }))
  await waitFor(() => expect(engine.projects.get('p1')!.tracks[0].clips[0].gainDb).toBe(-6))
  openTool('Desvanecer')
  fireEvent.change(screen.getByLabelText('Entrada (s)'), { target: { value: '0.5' } })
  fireEvent.change(screen.getByLabelText('Salida (s)'), { target: { value: '1' } })
  fireEvent.change(screen.getByLabelText('Curva'), { target: { value: 'smooth' } })
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar desvanecimientos' }))
  await waitFor(() => expect(engine.projects.get('p1')!.tracks[0].clips[0].fadeIn).toBe(24000))
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
  await waitFor(() => expect(screen.getByLabelText('Entrada (s)')).toHaveValue(0))
  openTool('Volumen')
  expect(screen.getByLabelText('Volumen (dB)')).toHaveValue(-6)
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
  await waitFor(() => expect(screen.getByLabelText('Volumen (dB)')).toHaveValue(0))
})

it('libera las herramientas tras un error del motor y permite reintentar', async () => {
  const { engine } = await withImportedAudio()
  fireEvent.click(screen.getByTestId('clip'))
  vi.mocked(engine.execute).mockRejectedValueOnce(new Error('No se pudo procesar el clip'))
  openTool('Volumen')
  fireEvent.change(screen.getByLabelText('Volumen (dB)'), { target: { value: '-6' } })
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar volumen' }))
  expect(await screen.findByText('No se pudo procesar el clip')).toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Aplicar volumen' })).toBeEnabled())
  expect(screen.queryByText('Procesando clip…')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar volumen' }))
  await waitFor(() => expect(engine.projects.get('p1')!.tracks[0].clips[0].gainDb).toBe(-6))
})

it('una edición pendiente de otra pestaña no reemplaza el proyecto visible', async () => {
  const { engine } = await withImportedAudio()
  const original = engine.execute
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  vi.mocked(engine.execute).mockImplementationOnce(async (id, command) => {
    await pending
    return original(id, command)
  })
  fireEvent.click(screen.getByTestId('clip'))
  openTool('Volumen')
  fireEvent.change(screen.getByLabelText('Volumen (dB)'), { target: { value: '-6' } })
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar volumen' }))
  expect(await screen.findByText('Procesando clip…')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Episodio 2' }))
  await screen.findByRole('heading', { name: 'Episodio 2' })
  await act(async () => {
    release()
    await pending
  })
  await waitFor(() => expect(engine.projects.get('p1')!.tracks[0].clips[0].gainDb).toBe(-6))
  expect(screen.queryByTestId('clip')).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Agregar pista' })).toBeEnabled())
  fireEvent.click(screen.getByRole('tab', { name: 'Episodio 1' }))
  await screen.findByTestId('clip')
})

describe('herramientas de la etapa 7', () => {
  const firstClip = (engine: ReturnType<typeof renderApp>['engine']): EngineClip =>
    engine.projects.get('p1')!.tracks[0].clips[0]

  it('aplica y restablece eco y reverberación con deshacer', async () => {
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByTestId('clip'))
    const clipId = firstClip(engine).id

    openTool('Efectos')
    fireEvent.change(screen.getByLabelText('Eco (%)'), { target: { value: '50' } })
    fireEvent.change(screen.getByLabelText('Reverberación (%)'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar efectos' }))

    await waitFor(() => expect(firstClip(engine).echo).toBe(0.5))
    expect(engine.execute).toHaveBeenLastCalledWith('p1', {
      type: 'set_clip_effects',
      clipId,
      echo: 0.5,
      reverb: 0.4
    })
    expect(screen.getByLabelText('Reverberación (%)')).toHaveValue(40)

    fireEvent.click(screen.getByRole('button', { name: 'Restablecer efectos' }))
    await waitFor(() => expect(screen.getByLabelText('Eco (%)')).toHaveValue(0))
    expect(firstClip(engine).reverb).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(screen.getByLabelText('Eco (%)')).toHaveValue(50))
    expect(screen.getByLabelText('Reverberación (%)')).toHaveValue(40)
  })

  it('cambia la velocidad: el clip conserva su inicio y cambia de largo', async () => {
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByTestId('clip'))
    const before = firstClip(engine)

    openTool('Velocidad')
    fireEvent.change(screen.getByLabelText('Velocidad (×)'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar velocidad' }))

    await waitFor(() => expect(firstClip(engine).speed).toBe(2))
    expect(engine.execute).toHaveBeenLastCalledWith('p1', {
      type: 'set_clip_speed',
      clipId: before.id,
      speed: 2
    })
    expect(firstClip(engine).length).toBe(before.length / 2)
    expect(firstClip(engine).timelineStart).toBe(before.timelineStart)

    fireEvent.click(screen.getByRole('button', { name: 'Restablecer velocidad' }))
    await waitFor(() => expect(screen.getByLabelText('Velocidad (×)')).toHaveValue(1))
    expect(firstClip(engine).length).toBe(before.length)

    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(screen.getByLabelText('Velocidad (×)')).toHaveValue(2))
  })

  it('los desvanecimientos se piden en segundos y se mandan en samples', async () => {
    const { engine } = await withImportedAudio()
    fireEvent.click(screen.getByTestId('clip'))

    openTool('Desvanecer')
    fireEvent.change(screen.getByLabelText('Entrada (s)'), { target: { value: '0.25' } })
    fireEvent.change(screen.getByLabelText('Salida (s)'), { target: { value: '0.1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar desvanecimientos' }))

    await waitFor(() =>
      expect(engine.execute).toHaveBeenLastCalledWith(
        'p1',
        expect.objectContaining({
          type: 'set_clip_fades',
          fadeIn: 12000,
          fadeOut: 4800,
          smooth: false
        })
      )
    )
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer desvanecimientos' }))
    await waitFor(() => expect(screen.getByLabelText('Entrada (s)')).toHaveValue(0))
    expect(firstClip(engine).fadeOut).toBe(0)
  })

  it('la barra abre una herramienta a la vez y solo con un clip seleccionado', async () => {
    await withImportedAudio()
    const volume = screen.getByRole('button', { name: 'Volumen' })
    expect(volume).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cortar' })).toBeDisabled()

    fireEvent.click(screen.getByTestId('clip'))
    expect(volume).toBeEnabled()
    expect(volume).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(volume)
    expect(volume).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('region', { name: 'Volumen del clip' })).toBeInTheDocument()

    // Abrir otra cierra la anterior.
    const effects = screen.getByRole('button', { name: 'Efectos' })
    fireEvent.click(effects)
    expect(screen.queryByRole('region', { name: 'Volumen del clip' })).not.toBeInTheDocument()
    const panel = screen.getByRole('region', { name: 'Efectos del clip' })

    // Escape cierra y regresa el foco al botón de la barra.
    fireEvent.keyDown(within(panel).getByLabelText('Eco (%)'), { key: 'Escape' })
    expect(screen.queryByRole('region', { name: 'Efectos del clip' })).not.toBeInTheDocument()
    expect(effects).toHaveFocus()

    // El mismo botón y la X también la cierran.
    fireEvent.click(screen.getByRole('button', { name: 'Velocidad' }))
    fireEvent.click(screen.getByRole('button', { name: 'Velocidad' }))
    expect(screen.queryByRole('region', { name: 'Velocidad del clip' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Desvanecer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar desvanecer' }))
    expect(screen.queryByRole('region', { name: 'Desvanecer del clip' })).not.toBeInTheDocument()
  })

  it('Ctrl+Y justo después de Ctrl+Z no se pierde mientras se vuelve a leer la lista de proyectos', async () => {
    const { engine, backend } = await withImportedAudio()
    fireEvent.click(screen.getByTestId('clip'))
    act(() => engine.emit({ position: 48000 }))
    fireEvent.click(screen.getByRole('button', { name: 'Cortar' }))
    await waitFor(() => expect(screen.getAllByTestId('clip')).toHaveLength(2))

    // Desde aquí, volver a leer la lista de proyectos (después de cada edición) se queda esperando.
    const listProjects = backend.listProjects.bind(backend)
    let release!: () => void
    const slow = new Promise<void>((resolve) => {
      release = resolve
    })
    backend.listProjects = async () => {
      await slow
      return listProjects()
    }

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true })
    await waitFor(() => expect(screen.getAllByTestId('clip')).toHaveLength(1))
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true })
    await waitFor(() => expect(screen.getAllByTestId('clip')).toHaveLength(2))
    expect(engine.redo).toHaveBeenCalledTimes(1)

    await act(async () => release())
  })
})
