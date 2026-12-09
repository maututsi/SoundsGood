import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderApp } from './test/render-app'

const sidebar = (): HTMLElement => screen.getByRole('navigation', { name: 'Menú principal' })
const tabs = (): HTMLElement => screen.getByRole('tablist', { name: 'Proyectos abiertos' })

describe('menú lateral', () => {
  it.each([
    ['/', 'Inicio', '¿Qué quieres crear hoy?'],
    ['/proyectos', 'Proyectos', 'Mis Proyectos'],
    ['/sonidos', 'Sonidos', 'Sonidos'],
    ['/papelera', 'Papelera', 'Papelera']
  ])('en %s resalta "%s"', (route, label, heading) => {
    renderApp({ route })

    expect(within(sidebar()).getByRole('link', { name: label })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
    const others = within(sidebar())
      .getAllByRole('link')
      .filter((link) => link.textContent !== label)
    others.forEach((link) => expect(link).not.toHaveAttribute('aria-current'))
  })

  it('navega entre secciones al hacer clic', () => {
    renderApp()

    fireEvent.click(within(sidebar()).getByRole('link', { name: 'Papelera' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Papelera' })).toBeInTheDocument()

    fireEvent.click(within(sidebar()).getByRole('link', { name: 'Inicio' }))
    expect(
      screen.getByRole('heading', { level: 1, name: '¿Qué quieres crear hoy?' })
    ).toBeInTheDocument()
  })

  it('el bloque del usuario lleva a Cuenta y configuración', async () => {
    renderApp()

    fireEvent.click(await screen.findByRole('link', { name: /Jason Duval/ }))
    expect(
      screen.getByRole('heading', { level: 1, name: 'Cuenta y configuración' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Jason Duval/ })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('una ruta desconocida regresa a Inicio', () => {
    renderApp({ route: '/no-existe' })
    expect(
      screen.getByRole('heading', { level: 1, name: '¿Qué quieres crear hoy?' })
    ).toBeInTheDocument()
  })
})

describe('pestañas de proyectos', () => {
  it('muestra los proyectos abiertos y ninguno activo fuera de un proyecto', () => {
    renderApp()

    const open = within(tabs()).getAllByRole('tab')
    expect(open.map((tab) => tab.textContent)).toEqual(['Episodio 1', 'Episodio 2'])
    open.forEach((tab) => expect(tab).toHaveAttribute('aria-selected', 'false'))
  })

  it('al hacer clic abre el proyecto y marca su pestaña', () => {
    renderApp()

    fireEvent.click(within(tabs()).getByRole('tab', { name: 'Episodio 2' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Episodio 2' })).toBeInTheDocument()
    expect(within(tabs()).getByRole('tab', { name: 'Episodio 2' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('al cerrar la pestaña activa pasa a la vecina, y al cerrar la última vuelve a Inicio', () => {
    renderApp({ route: '/proyecto/p1' })

    fireEvent.click(within(tabs()).getByRole('button', { name: 'Cerrar Episodio 1' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Episodio 2' })).toBeInTheDocument()
    expect(within(tabs()).queryByRole('tab', { name: 'Episodio 1' })).not.toBeInTheDocument()

    fireEvent.click(within(tabs()).getByRole('button', { name: 'Cerrar Episodio 2' }))
    expect(
      screen.getByRole('heading', { level: 1, name: '¿Qué quieres crear hoy?' })
    ).toBeInTheDocument()
    expect(within(tabs()).queryAllByRole('tab')).toHaveLength(0)
  })

  it('cerrar una pestaña que no está activa no cambia de página', () => {
    renderApp({ route: '/sonidos' })

    fireEvent.click(within(tabs()).getByRole('button', { name: 'Cerrar Episodio 1' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Sonidos' })).toBeInTheDocument()
  })

  it('el botón + crea un proyecto y lo abre en una pestaña nueva', async () => {
    renderApp()

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo proyecto' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Proyecto sin título' })
    ).toBeInTheDocument()
    expect(within(tabs()).getByRole('tab', { name: 'Proyecto sin título' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('abrir un proyecto por su ruta agrega su pestaña', () => {
    renderApp({ route: '/proyecto/p3', openProjectIds: [] })

    expect(within(tabs()).getByRole('tab', { name: 'Narración video Edson' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('un proyecto inexistente muestra un aviso', () => {
    renderApp({ route: '/proyecto/no-existe' })
    expect(
      screen.getByRole('heading', { level: 1, name: 'No se encontró el proyecto' })
    ).toBeInTheDocument()
  })
})

describe('motor de audio', () => {
  it('muestra la versión en Configuración → Audio y micrófono', async () => {
    renderApp({ route: '/cuenta' })

    fireEvent.click(screen.getByRole('tab', { name: 'Audio y micrófono' }))
    expect(await screen.findByTestId('engine-status')).toHaveTextContent('0.1.0 · JUCE v9.0.3')
  })

  it('avisa en toda la app si el motor no cargó', async () => {
    renderApp({ engine: { available: false, error: 'No se encontró el motor de audio' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontró el motor de audio')
  })

  it('avisa si falla la llamada por IPC', async () => {
    renderApp({ engine: new Error('IPC caído') })
    expect(await screen.findByRole('alert')).toHaveTextContent('IPC caído')
  })
})
