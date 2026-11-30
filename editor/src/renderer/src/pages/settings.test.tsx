import { act, fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { createMockData } from '../data/mock-data'
import type { AppData } from '../data/types'
import { renderApp, TEST_NOW } from '../test/render-app'

async function openAudioSection(): Promise<void> {
  fireEvent.click(screen.getByRole('tab', { name: 'Audio y micrófono' }))
  await act(async () => {})
}

function settingsWith(
  changes: Partial<ReturnType<typeof createMockData>['settings']>
): Partial<AppData> {
  const data = createMockData(TEST_NOW)
  return { settings: { ...data.settings, ...changes } }
}

/** Simula la preferencia de color del sistema; regresa una función para cambiarla. */
function stubSystemTheme(dark: boolean): (dark: boolean) => void {
  let matches = dark
  const listeners = new Set<() => void>()
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      media: query,
      get matches() {
        return query === '(prefers-color-scheme: dark)' && matches
      },
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener)
    }))
  )
  return (next) => {
    matches = next
    act(() => listeners.forEach((listener) => listener()))
  }
}

const theme = (): string | undefined => document.documentElement.dataset.theme

describe('Configuración → Apariencia', () => {
  it('en Automático el tema sigue la preferencia del sistema, también cuando cambia', () => {
    const setSystemDark = stubSystemTheme(true)
    renderApp({ route: '/cuenta', data: settingsWith({ appearance: 'auto' }) })
    expect(theme()).toBe('dark')

    setSystemDark(false)
    expect(theme()).toBe('light')
    setSystemDark(true)
    expect(theme()).toBe('dark')
  })

  it('Claro y Oscuro no dependen del sistema y se guardan', async () => {
    const setSystemDark = stubSystemTheme(true)
    const { backend } = renderApp({ route: '/cuenta', data: settingsWith({ appearance: 'auto' }) })

    fireEvent.click(screen.getByRole('radio', { name: 'Claro' }))
    expect(theme()).toBe('light')
    setSystemDark(false)
    fireEvent.click(screen.getByRole('radio', { name: 'Oscuro' }))
    expect(theme()).toBe('dark')
    await act(async () => {})
    expect((await backend.getSettings()).settings.appearance).toBe('dark')
  })

  it('sin matchMedia (p. ej. jsdom) Automático usa el tema claro', () => {
    renderApp({ route: '/cuenta', data: settingsWith({ appearance: 'auto' }) })
    expect(theme()).toBe('light')
  })
})

describe('Configuración → Idioma', () => {
  it('cambiar a inglés cambia los textos de toda la app y se guarda', async () => {
    const { backend } = renderApp({ route: '/cuenta' })
    expect(screen.getByRole('heading', { name: 'Cuenta y configuración' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('es')

    fireEvent.change(screen.getByRole('combobox', { name: 'Idioma' }), { target: { value: 'en' } })

    expect(screen.getByRole('heading', { name: 'Account and settings' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Keyboard shortcuts' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Tips on hover' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Automatic' })).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    await act(async () => {})
    expect((await backend.getSettings()).settings.language).toBe('en')
  })

  it('en inglés también traduce las otras páginas, fechas y plurales', () => {
    renderApp({ route: '/papelera', data: settingsWith({ language: 'en' }) })

    expect(screen.getByRole('heading', { name: 'Trash' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Empty trash' })).toBeInTheDocument()
    expect(screen.getAllByText(/^\d+ days?$/).length).toBeGreaterThan(0)
    expect(screen.queryByText(/días/)).not.toBeInTheDocument()
  })
})

describe('Configuración → Atajos del teclado', () => {
  it('lista los atajos que reconoce el editor, con las teclas traducidas', () => {
    renderApp({ route: '/cuenta' })
    fireEvent.click(screen.getByRole('tab', { name: 'Atajos del teclado' }))

    expect(screen.getByTestId('shortcut-playPause')).toHaveTextContent('Reproducir o pausarEspacio')
    expect(screen.getByTestId('shortcut-undo')).toHaveTextContent('CtrlZ')
    expect(screen.getByTestId('shortcut-redo')).toHaveTextContent('CtrlYoCtrlMayúsZ')
    expect(screen.getByTestId('shortcut-save')).toHaveTextContent('Guardar el proyectoCtrlS')
    expect(screen.getByTestId('shortcut-close')).toHaveTextContent('Esc')
  })
})

describe('Consejos al pasar el cursor', () => {
  it('con los consejos activados, pasar el cursor por una herramienta la explica', async () => {
    renderApp({ route: '/proyecto/p1' })
    const undo = screen.getByRole('button', { name: 'Deshacer' })

    fireEvent.mouseEnter(undo.parentElement!)
    const tip = await screen.findByRole('tooltip')
    expect(tip).toHaveTextContent('Regresa el último cambio (Ctrl+Z).')
    expect(undo).toHaveAttribute('aria-describedby', tip.id)
    // No se muestra también el nombre nativo del navegador.
    expect(undo).not.toHaveAttribute('title')

    fireEvent.mouseLeave(undo.parentElement!)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('también al llegar con el teclado, y Escape lo cierra', async () => {
    renderApp({ route: '/proyecto/p1' })
    const cut = screen.getByRole('button', { name: 'Cortar' })

    fireEvent.focus(cut)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Corta el clip en dos justo donde está la línea de reproducción.'
    )
    fireEvent.keyDown(cut, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('con los consejos desactivados no aparece ninguno', async () => {
    renderApp({ route: '/proyecto/p1', data: settingsWith({ tooltips: false }) })
    const undo = screen.getByRole('button', { name: 'Deshacer' })

    fireEvent.mouseEnter(undo)
    fireEvent.focus(screen.getByRole('button', { name: 'Cortar' }))
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    // Queda el nombre del botón, como cualquier botón de solo ícono.
    expect(undo).toHaveAttribute('title', 'Deshacer')
  })
})

describe('Configuración → Audio y micrófono', () => {
  it('lista las salidas y micrófonos con el predeterminado de Windows primero', async () => {
    renderApp({ route: '/cuenta' })
    await openAudioSection()

    const output = screen.getByRole('combobox', { name: 'Bocinas o audífonos' })
    expect(output).toHaveValue('')
    expect(
      within(output)
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual([
      'Predeterminado de Windows (Bocinas (Realtek Audio))',
      'Bocinas (Realtek Audio)',
      'Audífonos (USB Audio)'
    ])
    const input = screen.getByRole('combobox', { name: 'Micrófono' })
    expect(within(input).getAllByRole('option')).toHaveLength(3)
  })

  it('elegir una salida y un micrófono se lo pide al motor y lo guarda en la configuración', async () => {
    const { engine, backend } = renderApp({ route: '/cuenta' })
    await openAudioSection()

    fireEvent.change(screen.getByRole('combobox', { name: 'Bocinas o audífonos' }), {
      target: { value: 'Audífonos (USB Audio)' }
    })
    fireEvent.change(screen.getByRole('combobox', { name: 'Micrófono' }), {
      target: { value: 'Micrófono (USB Audio)' }
    })
    await act(async () => {})

    expect(engine.setOutputDevice).toHaveBeenCalledWith('Audífonos (USB Audio)')
    expect(engine.setInputDevice).toHaveBeenCalledWith('Micrófono (USB Audio)')
    expect(screen.getByRole('combobox', { name: 'Bocinas o audífonos' })).toHaveValue(
      'Audífonos (USB Audio)'
    )
    const { settings } = await backend.getSettings()
    expect(settings.outputDevice).toBe('Audífonos (USB Audio)')
    expect(settings.inputDevice).toBe('Micrófono (USB Audio)')
  })

  it('si el motor rechaza el dispositivo, muestra el error y no lo guarda', async () => {
    const { engine, backend } = renderApp({ route: '/cuenta' })
    await openAudioSection()
    vi.mocked(engine.setOutputDevice).mockRejectedValueOnce(
      new Error(
        'Error invoking remote method \'engine:set-output-device\': Error: No se encontró la salida de audio "Audífonos (USB Audio)". Puede que se haya desconectado.'
      )
    )

    fireEvent.change(screen.getByRole('combobox', { name: 'Bocinas o audífonos' }), {
      target: { value: 'Audífonos (USB Audio)' }
    })
    await act(async () => {})

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se encontró la salida de audio "Audífonos (USB Audio)". Puede que se haya desconectado.'
    )
    expect(screen.getByRole('combobox', { name: 'Bocinas o audífonos' })).toHaveValue('')
    expect((await backend.getSettings()).settings.outputDevice).toBe('')
  })

  it('avisa si el dispositivo guardado ya no está conectado', async () => {
    renderApp({ route: '/cuenta', data: settingsWith({ inputDevice: 'Micrófono viejo' }) })
    await openAudioSection()

    expect(
      screen.getByText('"Micrófono viejo" no está conectado; se usa el predeterminado.')
    ).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Micrófono' })).toHaveValue('')
  })

  it('sin dispositivos lo explica y "Buscar de nuevo" vuelve a preguntar al motor', async () => {
    const { engine } = renderApp({
      route: '/cuenta',
      devices: { outputs: [], inputs: [], defaultOutput: '', defaultInput: '' }
    })
    await openAudioSection()

    expect(screen.getByText('No se encontró ninguna salida de audio.')).toBeInTheDocument()
    expect(screen.getByText('No se encontró ningún micrófono.')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Micrófono' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Buscar de nuevo' }))
    await act(async () => {})
    expect(engine.listDevices).toHaveBeenCalledTimes(2)
  })

  it('sin motor no muestra dispositivos', async () => {
    renderApp({ route: '/cuenta', engine: { available: false, error: 'sin addon' } })
    await openAudioSection()

    expect(screen.getByText('No disponible')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Micrófono' })).not.toBeInTheDocument()
  })
})
