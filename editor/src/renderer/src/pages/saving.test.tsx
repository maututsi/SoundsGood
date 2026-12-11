// Pruebas de la etapa 6: guardar (autoguardado, Ctrl+S, al salir y al cerrar
// la pestaña), audios que faltan, miniaturas y pestañas que conservan su estado
// (con el motor falso de test/fake-engine).

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { AUTOSAVE_INTERVAL_MS } from '../../../shared/engine'
import { createMockData } from '../data/mock-data'
import { renderApp, TEST_NOW } from '../test/render-app'

const status = (): HTMLElement => screen.getByTestId('save-status')

/** Espera a que el proyecto esté abierto en el motor y le agrega una pista. */
async function addTrack(): Promise<void> {
  const button = await screen.findByRole('button', { name: 'Agregar pista' })
  await waitFor(() => expect(button).toBeEnabled())
  fireEvent.click(button)
  await waitFor(() => expect(status()).toHaveTextContent('Cambios sin guardar'))
}

function settingsWith(autosave: boolean): ReturnType<typeof createMockData>['settings'] {
  return { ...createMockData(TEST_NOW).settings, autosave }
}

describe('guardar', () => {
  it('con el autoguardado activado, guarda cada pocos segundos si hay cambios', async () => {
    const { engine } = renderApp({ route: '/proyecto/p1', fakeIntervals: true })
    await addTrack()
    expect(engine.saveProject).not.toHaveBeenCalled()

    await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS))

    expect(engine.saveProject).toHaveBeenCalledWith('p1', { onlyIfDirty: true })
    expect(engine.saves.get('p1')).toBe(1)
    expect(status()).toHaveTextContent('Guardado')

    // Sin cambios nuevos no vuelve a guardar.
    await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS * 3))
    expect(engine.saves.get('p1')).toBe(1)
  })

  it('con el autoguardado desactivado no guarda solo; Ctrl+S sí guarda', async () => {
    const { engine } = renderApp({
      route: '/proyecto/p1',
      fakeIntervals: true,
      data: { settings: settingsWith(false) }
    })
    await addTrack()

    await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_INTERVAL_MS * 3))
    expect(engine.saveProject).not.toHaveBeenCalled()

    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    await waitFor(() => expect(status()).toHaveTextContent('Guardado'))
    expect(engine.saveProject).toHaveBeenCalledWith('p1', undefined)
    expect(engine.saves.get('p1')).toBe(1)
  })

  it('al salir del proyecto se guardan sus cambios', async () => {
    const { engine } = renderApp({ route: '/proyecto/p1' })
    await addTrack()

    fireEvent.click(screen.getByRole('link', { name: 'Inicio' }))

    await waitFor(() => expect(engine.saves.get('p1')).toBe(1))
    expect(engine.saveProject).toHaveBeenCalledWith('p1', { onlyIfDirty: true })
  })

  it('cerrar la pestaña guarda y cierra el proyecto en el motor', async () => {
    const { engine } = renderApp({ route: '/proyecto/p1' })
    await addTrack()
    const tabs = screen.getByRole('tablist', { name: 'Proyectos abiertos' })

    fireEvent.click(within(tabs).getByRole('button', { name: 'Cerrar Episodio 1' }))

    await waitFor(() => expect(engine.closeProject).toHaveBeenCalledWith('p1'))
    await waitFor(() => expect(engine.open.has('p1')).toBe(false))
    expect(engine.saves.get('p1')).toBe(1)
  })

  it('si guardar falla, lo avisa y el proyecto sigue con cambios sin guardar', async () => {
    const { engine } = renderApp({ route: '/proyecto/p1' })
    await addTrack()
    vi.mocked(engine.saveProject).mockRejectedValueOnce(new Error('Disco lleno'))

    fireEvent.keyDown(window, { key: 's', ctrlKey: true })

    expect(await screen.findByRole('alert')).toHaveTextContent('Disco lleno')
    expect(status()).toHaveTextContent('Cambios sin guardar')
  })

  it('un proyecto recién abierto aparece como guardado', async () => {
    renderApp({ route: '/proyecto/p1' })
    await waitFor(() => expect(status()).toHaveTextContent('Guardado'))
  })
})

describe('abrir', () => {
  it('avisa qué audios faltan en la carpeta del proyecto', async () => {
    const { engine } = renderApp({ route: '/proyecto/p2' })
    engine.setMissingFiles('p1', ['voz.wav', 'música.flac'])

    fireEvent.click(
      within(screen.getByRole('tablist', { name: 'Proyectos abiertos' })).getByRole('tab', {
        name: 'Episodio 1'
      })
    )

    expect(await screen.findByTestId('missing-files')).toHaveTextContent(
      'No se encontraron estos audios en la carpeta del proyecto: voz.wav, música.flac.'
    )
  })

  it('un project.json dañado muestra el error del motor', async () => {
    const { engine } = renderApp({ route: '/proyecto/p2' })
    vi.mocked(engine.openProject).mockRejectedValueOnce(
      new Error('El archivo project.json está dañado: no es JSON válido.')
    )

    fireEvent.click(
      within(screen.getByRole('tablist', { name: 'Proyectos abiertos' })).getByRole('tab', {
        name: 'Episodio 1'
      })
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('project.json está dañado')
  })
})

describe('pestañas', () => {
  it('cada pestaña conserva su proyecto y su zoom, y solo suena la activa', async () => {
    const { engine } = renderApp({
      route: '/proyecto/p1',
      chosenFiles: ['C:\\Audio\\entrevista.wav']
    })
    const tabs = screen.getByRole('tablist', { name: 'Proyectos abiertos' })
    await addTrack()
    const zoomOut = (): HTMLElement => screen.getByRole('button', { name: 'Alejar' })
    expect(zoomOut()).toBeDisabled()
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'Acercar' }))
    expect(zoomOut()).toBeEnabled()

    fireEvent.click(within(tabs).getByRole('tab', { name: 'Episodio 2' }))
    await waitFor(() => expect(engine.setActiveProject).toHaveBeenLastCalledWith('p2'))
    expect(engine.pause).toHaveBeenCalled()
    expect(zoomOut()).toBeDisabled()
    expect(screen.queryByRole('group', { name: 'Pista Pista 1' })).not.toBeInTheDocument()

    fireEvent.click(within(tabs).getByRole('tab', { name: 'Episodio 1' }))
    expect(await screen.findByRole('group', { name: 'Pista Pista 1' })).toBeInTheDocument()
    expect(zoomOut()).toBeEnabled()
    await waitFor(() => expect(engine.setActiveProject).toHaveBeenLastCalledWith('p1'))
  })
})

describe('miniaturas', () => {
  it('Mis proyectos dibuja los picos guardados y una línea plana si está vacío', () => {
    const base = createMockData(TEST_NOW)
    const projects = [
      { ...base.projects[0], durationSeconds: 3, peaks: [1, 0.5, 0] },
      { ...base.projects[1], durationSeconds: 0, peaks: undefined }
    ]
    renderApp({ route: '/proyectos', data: { projects } })

    const heights = (name: string): string[] =>
      Array.from(
        screen.getByRole('button', { name: `Abrir ${name}` }).querySelectorAll('rect')
      ).map((rect) => rect.getAttribute('height') ?? '')

    expect(heights(projects[0].name)).toEqual(['66', '33', '2'])
    const flat = heights(projects[1].name)
    expect(flat).toHaveLength(60)
    expect(new Set(flat)).toEqual(new Set(['2']))
  })
})
