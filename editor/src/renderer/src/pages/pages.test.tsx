import { fireEvent, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { renderApp } from '../test/render-app'

const heading = (name: string): HTMLElement => screen.getByRole('heading', { level: 1, name })

describe('Inicio', () => {
  it('muestra la fecha y los 3 proyectos más recientes', () => {
    renderApp()

    expect(screen.getByText('Miércoles, 9 de septiembre')).toBeInTheDocument()
    const recent = within(screen.getByRole('region', { name: 'Recientes' })).getAllByRole('button')
    expect(recent).toHaveLength(3)
    expect(recent[0]).toHaveTextContent('Episodio 1')
    expect(recent[0]).toHaveTextContent('2:05 • Modificado hace 2 horas')
    expect(recent[2]).toHaveTextContent('Narración video Edson')
    expect(recent[2]).toHaveTextContent('hace 1 semana')
  })

  it('sin proyectos muestra un mensaje en Recientes', () => {
    renderApp({ data: { projects: [] }, openProjectIds: [] })
    expect(
      screen.getByText('Aquí aparecerán los proyectos en los que trabajes.')
    ).toBeInTheDocument()
  })

  it('"Empezar un proyecto" crea uno y lo abre', async () => {
    renderApp()

    fireEvent.click(screen.getByRole('button', { name: /Empezar un proyecto/ }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Proyecto sin título' })
    ).toBeInTheDocument()
  })

  it('un proyecto reciente se abre al hacer clic', () => {
    renderApp()

    fireEvent.click(
      screen.getByRole('button', { name: /Canción para curis|Narración video Edson/ })
    )
    expect(heading('Narración video Edson')).toBeInTheDocument()
  })
})

describe('Mis proyectos', () => {
  const names = (): string[] =>
    screen
      .getAllByRole('button', { name: /^Abrir / })
      .map((button) => button.getAttribute('aria-label')!.replace('Abrir ', ''))

  it('lista todos los proyectos del más nuevo al más viejo', () => {
    renderApp({ route: '/proyectos' })

    expect(names()).toHaveLength(9)
    expect(names()[0]).toBe('Episodio 1')
    expect(names()[8]).toBe('Mensaje de cumpleaños')
  })

  it('filtra por favoritos y compartidos', () => {
    renderApp({ route: '/proyectos' })

    fireEvent.click(screen.getByRole('radio', { name: 'Favoritos' }))
    expect(names()).toEqual(['Episodio 1', 'Canción para curis', 'Intro del podcast'])

    fireEvent.click(screen.getByRole('radio', { name: 'Compartidos' }))
    expect(names()).toEqual(['Episodio 2', 'Narración video Edson', 'Entrevista con la directora'])
  })

  it('busca sin importar mayúsculas', () => {
    renderApp({ route: '/proyectos' })

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar Proyecto' }), {
      target: { value: 'EPISODIO' }
    })
    expect(names()).toEqual(['Episodio 1', 'Episodio 2'])
  })

  it('explica por qué no hay resultados', () => {
    renderApp({ route: '/proyectos' })

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar Proyecto' }), {
      target: { value: 'zzz' }
    })
    expect(screen.getByText('No hay proyectos que coincidan con “zzz”.')).toBeInTheDocument()
  })

  it('sin proyectos invita a crear uno', () => {
    renderApp({ route: '/proyectos', data: { projects: [] }, openProjectIds: [] })
    expect(
      screen.getByText('Todavía no tienes proyectos. Empieza uno desde Inicio.')
    ).toBeInTheDocument()
  })

  it('la estrella agrega y quita de favoritos', () => {
    renderApp({ route: '/proyectos' })

    const star = screen.getByRole('button', { name: 'Agregar Episodio 2 a favoritos' })
    expect(star).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(star)

    const pressed = screen.getByRole('button', { name: 'Quitar Episodio 2 de favoritos' })
    expect(pressed).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Favoritos' }))
    expect(names()).toContain('Episodio 2')
  })

  it('una tarjeta abre su proyecto', () => {
    renderApp({ route: '/proyectos' })

    fireEvent.click(screen.getByRole('button', { name: 'Abrir Intro del podcast' }))
    expect(heading('Intro del podcast')).toBeInTheDocument()
  })
})

describe('Sonidos', () => {
  const shelf = (name: string): HTMLElement => screen.getByRole('region', { name })

  it('la biblioteca muestra sus categorías de 4 en 4 y la flecha pasa de página', () => {
    renderApp({ route: '/sonidos' })

    const trending = shelf('En tendencia')
    expect(within(trending).getAllByRole('listitem')).toHaveLength(4)
    expect(within(trending).getByText('Ambientación')).toBeInTheDocument()

    fireEvent.click(within(trending).getByRole('button', { name: 'Ver más de En tendencia' }))
    expect(within(trending).queryByText('Ambientación')).not.toBeInTheDocument()
    expect(within(trending).getByText('Lluvia suave')).toBeInTheDocument()

    fireEvent.click(within(trending).getByRole('button', { name: 'Ver más de En tendencia' }))
    expect(within(trending).getByText('Ambientación')).toBeInTheDocument()
  })

  it('una categoría de una sola página no muestra flecha', () => {
    renderApp({ route: '/sonidos' })
    expect(
      within(shelf('Efectos')).queryByRole('button', { name: /Ver más/ })
    ).not.toBeInTheDocument()
  })

  it('"Tus audios" separa sin publicar y publicados', () => {
    renderApp({ route: '/sonidos' })

    fireEvent.click(screen.getByRole('radio', { name: 'Tus audios' }))
    expect(within(shelf('Tus audios sin publicar')).getByText('One vs All')).toBeInTheDocument()
    expect(
      within(shelf('Tus audios publicados')).getByText('Intro del podcast')
    ).toBeInTheDocument()
    expect(screen.getByText('Arrastra un audio para subirlo')).toBeInTheDocument()
  })

  it('sin audios publicados muestra "Nada por aquí…"', () => {
    renderApp({ route: '/sonidos', data: { userSounds: { unpublished: [], published: [] } } })

    fireEvent.click(screen.getByRole('radio', { name: 'Tus audios' }))
    expect(within(shelf('Tus audios publicados')).getByText('Nada por aquí…')).toBeInTheDocument()
  })

  it('busca por título o autor', () => {
    renderApp({ route: '/sonidos' })

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar audio' }), {
      target: { value: 'keit' }
    })
    const items = within(shelf('En tendencia')).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Goofy ahh sound0:07 • keit')
    expect(items[1]).toHaveTextContent('Campanita0:03 • keit')
    expect(
      within(shelf('Música de fondo')).getByText('Ningún audio coincide con “keit”.')
    ).toBeInTheDocument()
  })
})

describe('Papelera', () => {
  const rows = (): HTMLElement[] => screen.getAllByRole('row').slice(1)

  it('lista lo borrado con fecha y días restantes', () => {
    renderApp({ route: '/papelera' })

    expect(rows()).toHaveLength(5)
    expect(rows()[0]).toHaveTextContent('Prueba de voz (borrador)Proyecto · 0:48Hoy30 días')
    expect(rows()[1]).toHaveTextContent('Ayer29 días')
    expect(rows()[3]).toHaveTextContent('5 días')
  })

  it('restaurar un proyecto lo quita de la papelera y vuelve a Mis proyectos', async () => {
    renderApp({ route: '/papelera' })

    fireEvent.click(screen.getByRole('button', { name: 'Restaurar Prueba de voz (borrador)' }))
    expect(rows()).toHaveLength(4)

    fireEvent.click(screen.getByRole('link', { name: 'Proyectos' }))
    expect(
      await screen.findByRole('button', { name: 'Abrir Prueba de voz (borrador)' })
    ).toBeInTheDocument()
  })

  it('eliminar para siempre quita solo ese elemento', () => {
    renderApp({ route: '/papelera' })

    fireEvent.click(
      screen.getByRole('button', { name: 'Eliminar ruido_ventilador.m4a para siempre' })
    )
    expect(rows()).toHaveLength(4)
    expect(screen.queryByText('ruido_ventilador.m4a')).not.toBeInTheDocument()
  })

  it('vaciar pide confirmación', () => {
    renderApp({ route: '/papelera' })

    fireEvent.click(screen.getByRole('button', { name: 'Vaciar papelera' }))
    const dialog = screen.getByRole('dialog', { name: '¿Vaciar la papelera?' })
    expect(dialog).toHaveTextContent('Se eliminarán para siempre 5 elementos.')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(rows()).toHaveLength(5)

    fireEvent.click(screen.getByRole('button', { name: 'Vaciar papelera' }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Vaciar papelera' })
    )
    expect(screen.getByText('La papelera está vacía.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vaciar papelera' })).toBeDisabled()
  })
})

describe('Cuenta y configuración', () => {
  it('cambia los interruptores y la apariencia', () => {
    renderApp({ route: '/cuenta' })

    const autosave = screen.getByRole('switch', { name: 'Guardar los proyectos automáticamente' })
    expect(autosave).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(autosave)
    expect(autosave).toHaveAttribute('aria-checked', 'false')

    expect(screen.getByRole('radio', { name: 'Automático' })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Oscuro' }))
    expect(screen.getByRole('radio', { name: 'Oscuro' })).toHaveAttribute('aria-checked', 'true')
  })

  it('las secciones cambian el panel y conservan los cambios', () => {
    renderApp({ route: '/cuenta' })

    fireEvent.click(screen.getByRole('switch', { name: 'Consejos al pasar el cursor' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Mi cuenta' }))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Aquí podrás iniciar sesión')

    fireEvent.click(screen.getByRole('tab', { name: 'General' }))
    expect(screen.getByRole('switch', { name: 'Consejos al pasar el cursor' })).toHaveAttribute(
      'aria-checked',
      'false'
    )
  })
})
