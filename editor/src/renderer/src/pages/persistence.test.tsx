// Pruebas de la etapa 2: acciones que se guardan en el backend (disco en la
// app, memoria en estas pruebas) y cómo responde la interfaz cuando fallan.

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { renderApp } from '../test/render-app'

const openMenu = (projectName: string): HTMLElement => {
  fireEvent.click(screen.getByRole('button', { name: `Más opciones de ${projectName}` }))
  return screen.getByRole('menu', { name: `Más opciones de ${projectName}` })
}

describe('renombrar un proyecto', () => {
  it('cambia el nombre en la tarjeta y en el backend', async () => {
    const { backend } = renderApp({ route: '/proyectos' })

    fireEvent.click(within(openMenu('Episodio 2')).getByRole('menuitem', { name: 'Renombrar' }))
    const dialog = screen.getByRole('dialog', { name: 'Renombrar proyecto' })
    const input = within(dialog).getByRole('textbox', { name: 'Nombre' })
    expect(input).toHaveValue('Episodio 2')
    expect(input).toHaveFocus()

    fireEvent.change(input, { target: { value: 'Episodio 2 - Entrevista' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(
      await screen.findByRole('button', { name: 'Abrir Episodio 2 - Entrevista' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect((await backend.listProjects()).map((project) => project.name)).toContain(
      'Episodio 2 - Entrevista'
    )
  })

  it('muestra el error del backend dentro del diálogo y no lo cierra', async () => {
    renderApp({
      route: '/proyectos',
      backend: {
        renameProject: () =>
          Promise.reject(new Error('El nombre del proyecto puede tener hasta 120 caracteres.'))
      }
    })

    fireEvent.click(within(openMenu('Episodio 1')).getByRole('menuitem', { name: 'Renombrar' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Otro nombre' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('hasta 120 caracteres')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('no deja guardar un nombre vacío', () => {
    renderApp({ route: '/proyectos' })

    fireEvent.click(within(openMenu('Episodio 1')).getByRole('menuitem', { name: 'Renombrar' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: '   ' } })
    expect(within(dialog).getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })
})

describe('mandar a la papelera', () => {
  it('lo quita de Mis proyectos, cierra su pestaña y aparece en la Papelera', async () => {
    const { backend, engine } = renderApp({ route: '/proyectos' })
    const tabs = screen.getByRole('tablist', { name: 'Proyectos abiertos' })
    expect(within(tabs).getByRole('tab', { name: 'Episodio 1' })).toBeInTheDocument()

    fireEvent.click(
      within(openMenu('Episodio 1')).getByRole('menuitem', { name: 'Mover a la papelera' })
    )

    // La pestaña se cierra de inmediato; la tarjeta, cuando el motor ya guardó y cerró el proyecto.
    expect(within(tabs).queryByRole('tab', { name: 'Episodio 1' })).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Abrir Episodio 1' })).not.toBeInTheDocument()
    )
    expect(engine.closeProject).toHaveBeenCalledWith('p1')
    await waitFor(async () =>
      expect((await backend.listTrash()).map((item) => item.name)).toContain('Episodio 1')
    )

    fireEvent.click(screen.getByRole('link', { name: 'Papelera' }))
    expect(screen.getByRole('row', { name: /Episodio 1/ })).toHaveTextContent('Hoy30 días')
  })
})

describe('cuando guardar falla', () => {
  it('avisa, regresa al estado real y el aviso se puede cerrar', async () => {
    renderApp({
      route: '/proyectos',
      backend: { setFavorite: () => Promise.reject(new Error('Acceso denegado')) }
    })

    fireEvent.click(screen.getByRole('button', { name: 'Agregar Episodio 2 a favoritos' }))
    // Se ve el cambio al instante…
    expect(
      screen.getByRole('button', { name: 'Quitar Episodio 2 de favoritos' })
    ).toBeInTheDocument()

    // …y al fallar se avisa y se vuelve a leer el backend.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo guardar el cambio: Acceso denegado'
    )
    expect(
      await screen.findByRole('button', { name: 'Agregar Episodio 2 a favoritos' })
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('si no se puede crear el proyecto se queda en la página y avisa', async () => {
    renderApp({ backend: { createProject: () => Promise.reject(new Error('Disco lleno')) } })

    fireEvent.click(screen.getByRole('button', { name: /Empezar un proyecto/ }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Disco lleno')
    expect(
      screen.getByRole('heading', { level: 1, name: '¿Qué quieres crear hoy?' })
    ).toBeInTheDocument()
  })
})

describe('carpeta de guardado', () => {
  it('"Cambiar" usa la carpeta elegida y vuelve a cargar los proyectos', async () => {
    renderApp({ route: '/cuenta', nextSaveFolder: 'D:\\Audio' })
    expect(screen.getByText('Documentos > SoundsGood')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    expect(await screen.findByText('D:\\Audio')).toBeInTheDocument()

    // La carpeta nueva está vacía en el backend de prueba.
    fireEvent.click(screen.getByRole('link', { name: 'Proyectos' }))
    expect(
      screen.getByText('Todavía no tienes proyectos. Empieza uno desde Inicio.')
    ).toBeInTheDocument()
  })

  it('si se cancela el diálogo no cambia nada', async () => {
    const chooseSaveFolder = vi.fn(() => Promise.resolve(null))
    renderApp({ route: '/cuenta', backend: { chooseSaveFolder } })

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))

    await waitFor(() => expect(chooseSaveFolder).toHaveBeenCalled())
    expect(screen.getByText('Documentos > SoundsGood')).toBeInTheDocument()
  })

  it('los interruptores se guardan en el backend', async () => {
    const { backend } = renderApp({ route: '/cuenta' })

    fireEvent.click(screen.getByRole('switch', { name: 'Consejos al pasar el cursor' }))

    await waitFor(async () => expect((await backend.getSettings()).settings.tooltips).toBe(false))
  })
})
