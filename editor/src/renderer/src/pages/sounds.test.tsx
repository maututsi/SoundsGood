// Etapa 9 en el editor: Sonidos (Biblioteca de Freesound y Tus audios), Elegir
// sonidos y Mi cuenta, con el servidor simulado (test/fake-backend.ts).

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { FAKE_ACCOUNT, FAKE_PASSWORD, fakeLocalPath } from '../test/fake-backend'
import { renderApp } from '../test/render-app'

const shelf = (name: string): HTMLElement => screen.getByRole('region', { name })
const findShelf = (name: string): Promise<HTMLElement> => screen.findByRole('region', { name })
const search = (value: string): void => {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar audio' }), { target: { value } })
}

describe('Sonidos: Biblioteca', () => {
  it('muestra las categorías del servidor, 4 sonidos por categoría', async () => {
    const { server } = renderApp({ route: '/sonidos' })

    expect(screen.getByText('Cargando la biblioteca…')).toBeInTheDocument()
    const trending = await findShelf('En tendencia')
    expect(server.sounds.library).toHaveBeenCalledTimes(1)
    expect(within(trending).getAllByRole('listitem')).toHaveLength(4)
    expect(within(trending).getByText('Ambientación')).toBeInTheDocument()
    expect(within(trending).getByText('2:05 • Ernesto León')).toBeInTheDocument()
    expect(within(trending).queryByText('Lluvia suave')).not.toBeInTheDocument()

    expect(shelf('Música de fondo')).toBeInTheDocument()
    // La flecha sale en todas, aunque quepan en una página.
    expect(
      within(shelf('Efectos')).getByRole('button', { name: 'Ver todo en Efectos' })
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Sonidos de Freesound.org con licencia CC0 o CC BY/)
    ).toBeInTheDocument()
  })

  it('la flecha abre la categoría sola, con todos sus sonidos, y "Regresar" vuelve a todas', async () => {
    renderApp({ route: '/sonidos' })
    const trending = await findShelf('En tendencia')

    fireEvent.click(within(trending).getByRole('button', { name: 'Ver todo en En tendencia' }))
    const opened = shelf('En tendencia')
    expect(within(opened).getAllByRole('listitem')).toHaveLength(8)
    expect(within(opened).getByText('Lluvia suave')).toBeInTheDocument()
    expect(within(opened).getByText('Suspenso')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Música de fondo' })).not.toBeInTheDocument()
    // Entra deslizándose desde la derecha y el foco queda en "Regresar".
    expect(opened.parentElement?.className).toMatch(/slideForward/)
    const back = screen.getByRole('button', { name: 'Regresar a Explorar audios' })
    expect(back).toHaveFocus()

    // Se puede escuchar desde aquí.
    fireEvent.click(within(opened).getByRole('button', { name: 'Escuchar Suspenso' }))
    expect(await screen.findByRole('button', { name: 'Pausar Suspenso' })).toBeInTheDocument()

    fireEvent.click(back)
    expect(shelf('Música de fondo')).toBeInTheDocument()
    expect(within(shelf('En tendencia')).getAllByRole('listitem')).toHaveLength(4)
    expect(shelf('En tendencia').parentElement?.className).toMatch(/slideBack/)
    expect(screen.getByRole('button', { name: 'Ver todo en En tendencia' })).toHaveFocus()
  })

  it('con una categoría abierta, buscar muestra resultados y al borrar vuelve a la categoría', async () => {
    renderApp({ route: '/sonidos' })
    fireEvent.click(
      within(await findShelf('Efectos')).getByRole('button', { name: 'Ver todo en Efectos' })
    )
    expect(screen.getByRole('button', { name: 'Regresar a Explorar audios' })).toBeInTheDocument()

    search('lluvia')
    expect(within(await findShelf('Resultados')).getByText('Lluvia suave')).toBeInTheDocument()

    search('')
    expect(
      await screen.findByRole('button', { name: 'Regresar a Explorar audios' })
    ).toBeInTheDocument()
    expect(within(shelf('Efectos')).getAllByRole('listitem')).toHaveLength(4)
  })

  it('buscar pregunta al servidor (después de dejar de escribir)', async () => {
    const { server } = renderApp({ route: '/sonidos' })
    await findShelf('En tendencia')

    search('llu')
    search('lluvia')
    expect(screen.getByText('Buscando en la biblioteca…')).toBeInTheDocument()
    const results = await findShelf('Resultados')
    expect(within(results).getByText('Lluvia suave')).toBeInTheDocument()
    // Solo la última búsqueda llega al servidor.
    expect(server.sounds.search).toHaveBeenCalledTimes(1)
    expect(server.sounds.search).toHaveBeenCalledWith('lluvia')

    search('xyz')
    expect(await screen.findByText('Ningún audio coincide con “xyz”.')).toBeInTheDocument()

    search('')
    expect(await findShelf('En tendencia')).toBeInTheDocument()
  })

  it('▶ baja la vista previa y la reproduce en el motor; el mismo botón pausa', async () => {
    const { engine, server } = renderApp({ route: '/sonidos' })
    const trending = await findShelf('En tendencia')

    fireEvent.click(within(trending).getByRole('button', { name: 'Escuchar Ambientación' }))
    const pause = await within(trending).findByRole('button', { name: 'Pausar Ambientación' })
    expect(server.sounds.localFile).toHaveBeenCalledWith('library', '1001', 'Ambientación')
    expect(engine.previewFile).toHaveBeenCalledWith(
      fakeLocalPath('library', '1001', 'Ambientación')
    )

    fireEvent.click(pause)
    await within(trending).findByRole('button', { name: 'Escuchar Ambientación' })
    expect(engine.previewPause).toHaveBeenCalled()
  })

  it('el menú de un sonido abre su página en Freesound (crédito al autor)', async () => {
    const open = vi.fn()
    vi.stubGlobal('open', open)
    renderApp({ route: '/sonidos' })
    const trending = await findShelf('En tendencia')

    fireEvent.click(within(trending).getByRole('button', { name: 'Más opciones de Ambientación' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ver en Freesound' }))
    expect(open).toHaveBeenCalledWith('https://freesound.org/s/1001/', '_blank')
  })

  it('sin servidor explica el problema y deja reintentar', async () => {
    const { server } = renderApp({
      route: '/sonidos',
      server: { library: new Error('No se pudo conectar con el servidor de Sounds Good.') }
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor de Sounds Good.'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(server.sounds.library).toHaveBeenCalledTimes(2))
  })
})

describe('Sonidos: Tus audios', () => {
  const openMine = async (): Promise<void> => {
    fireEvent.click(screen.getByRole('radio', { name: 'Tus audios' }))
    await findShelf('Tus audios sin publicar')
  }

  it('separa sin publicar y publicados', async () => {
    renderApp({ route: '/sonidos' })
    await openMine()

    expect(within(shelf('Tus audios sin publicar')).getByText('One vs All')).toBeInTheDocument()
    expect(
      within(shelf('Tus audios publicados')).getByText('Intro del podcast')
    ).toBeInTheDocument()
    expect(screen.getByText('Arrastra un audio para subirlo')).toBeInTheDocument()
  })

  it('sin audios muestra "Nada por aquí…"', async () => {
    renderApp({ route: '/sonidos', server: { mySounds: [] } })
    await openMine()
    expect(within(shelf('Tus audios publicados')).getByText('Nada por aquí…')).toBeInTheDocument()
  })

  it('la búsqueda filtra tus audios por nombre', async () => {
    const { server } = renderApp({ route: '/sonidos' })
    await openMine()

    search('intro')
    expect(within(shelf('Tus audios sin publicar')).getByText('Intro nueva')).toBeInTheDocument()
    expect(within(shelf('Tus audios sin publicar')).queryByText('One vs All')).toBeNull()
    expect(server.sounds.search).not.toHaveBeenCalled()
  })

  it('publicar y dejar de publicar mueve el audio de sección', async () => {
    const { server } = renderApp({ route: '/sonidos' })
    await openMine()

    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de One vs All' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Publicar' }))
    expect(
      await within(shelf('Tus audios publicados')).findByText('One vs All')
    ).toBeInTheDocument()
    expect(server.sounds.setPublished).toHaveBeenCalledWith('u1', true)

    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de One vs All' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Dejar de publicar' }))
    expect(
      await within(shelf('Tus audios sin publicar')).findByText('One vs All')
    ).toBeInTheDocument()
  })

  it('eliminar pide confirmación y lo borra del servidor', async () => {
    const { server } = renderApp({ route: '/sonidos' })
    await openMine()

    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de Click' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    const confirm = screen.getByRole('dialog', { name: 'Eliminar audio' })
    expect(confirm).toHaveTextContent('¿Eliminar “Click” de tu cuenta?')

    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancelar' }))
    expect(server.sounds.remove).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de Click' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Eliminar audio' })).getByRole('button', {
        name: 'Eliminar'
      })
    )
    await waitFor(() =>
      expect(within(shelf('Tus audios sin publicar')).queryByText('Click')).toBeNull()
    )
    expect(server.sounds.remove).toHaveBeenCalledWith('u4')
  })

  it('subir con "Elegir archivo" agrega los audios arriba de sin publicar', async () => {
    const { server } = renderApp({
      route: '/sonidos',
      server: { chosenUploads: ['C:\\Audios\\Saludo.wav'] }
    })
    await openMine()

    fireEvent.click(screen.getByRole('button', { name: 'Elegir archivo' }))
    const unpublished = shelf('Tus audios sin publicar')
    expect(await within(unpublished).findByText('Saludo')).toBeInTheDocument()
    expect(within(unpublished).getAllByRole('listitem')[0]).toHaveTextContent('Saludo')
    expect(server.sounds.chooseAndUpload).toHaveBeenCalled()
  })

  it('arrastrar archivos a la zona los sube', async () => {
    const { server, engine } = renderApp({ route: '/sonidos' })
    await openMine()
    vi.mocked(engine.pathForFile).mockImplementation((file: File) => `C:\\Audios\\${file.name}`)

    const file = new File(['x'], 'Entrevista.wav', { type: 'audio/wav' })
    fireEvent.drop(screen.getByRole('region', { name: 'Subir audios' }), {
      dataTransfer: { files: [file] }
    })
    expect(
      await within(shelf('Tus audios sin publicar')).findByText('Entrevista')
    ).toBeInTheDocument()
    expect(server.sounds.upload).toHaveBeenCalledWith('C:\\Audios\\Entrevista.wav')
  })

  it('un error al subir se muestra', async () => {
    const { server } = renderApp({ route: '/sonidos' })
    await openMine()
    vi.mocked(server.sounds.chooseAndUpload).mockRejectedValueOnce(
      new Error(
        "Error invoking remote method 'sounds:choose-and-upload': Error: El archivo no parece ser un audio válido."
      )
    )

    fireEvent.click(screen.getByRole('button', { name: 'Elegir archivo' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^El archivo no parece ser un audio válido\.$/
    )
  })

  it('sin sesión invita a iniciarla y lleva a Mi cuenta', async () => {
    const { server } = renderApp({ route: '/sonidos', server: { account: null } })
    fireEvent.click(screen.getByRole('radio', { name: 'Tus audios' }))

    expect(
      await screen.findByText('Inicia sesión para ver y subir tus audios.')
    ).toBeInTheDocument()
    expect(server.sounds.mine).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cuenta y configuración' })
    ).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Mi cuenta' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('form', { name: 'Iniciar sesión' })).toBeInTheDocument()
  })

  it('si la sesión vence, Tus audios vuelve a pedirla', async () => {
    const { server } = renderApp({ route: '/sonidos' })
    await openMine()

    act(() => server.account.expire())
    expect(
      await screen.findByText('Inicia sesión para ver y subir tus audios.')
    ).toBeInTheDocument()
  })
})

describe('Mi cuenta', () => {
  const openAccount = async (
    options: Parameters<typeof renderApp>[0] = {}
  ): Promise<ReturnType<typeof renderApp>> => {
    const result = renderApp({ route: '/cuenta', ...options })
    fireEvent.click(screen.getByRole('tab', { name: 'Mi cuenta' }))
    return result
  }

  it('la barra lateral muestra la cuenta con sesión', async () => {
    renderApp({ route: '/' })
    expect(await screen.findByRole('link', { name: /Jason Duval/ })).toHaveAttribute(
      'href',
      '/cuenta'
    )
  })

  it('sin sesión la barra lateral invita a iniciarla', async () => {
    renderApp({ route: '/', server: { account: null } })
    expect(await screen.findByRole('link', { name: /Iniciar sesión/ })).toHaveAttribute(
      'href',
      '/cuenta?seccion=mi-cuenta'
    )
  })

  it('iniciar sesión: contraseña mala da error y la buena entra', async () => {
    await openAccount({ server: { account: null } })
    const form = await screen.findByRole('form', { name: 'Iniciar sesión' })

    fireEvent.change(within(form).getByLabelText('Correo'), {
      target: { value: FAKE_ACCOUNT.email }
    })
    fireEvent.change(within(form).getByLabelText('Contraseña'), { target: { value: 'otra' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Iniciar sesión' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El correo o la contraseña no son correctos.'
    )

    fireEvent.change(within(form).getByLabelText('Contraseña'), {
      target: { value: FAKE_PASSWORD }
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Iniciar sesión' }))
    expect(await screen.findByRole('form', { name: 'Tu cuenta' })).toHaveTextContent(
      `Sesión iniciada como ${FAKE_ACCOUNT.email}.`
    )
    expect(screen.getByRole('link', { name: /Jason Duval/ })).toBeInTheDocument()
  })

  it('crear cuenta: un correo repetido da un error limpio; uno nuevo entra', async () => {
    const { server } = await openAccount({ server: { account: null } })
    fireEvent.click(await screen.findByRole('button', { name: 'Crear una cuenta' }))
    const form = screen.getByRole('form', { name: 'Crear cuenta' })
    expect(form).toHaveTextContent('Al menos 8 caracteres.')

    fireEvent.change(within(form).getByLabelText('Nombre'), { target: { value: 'Ana López' } })
    fireEvent.change(within(form).getByLabelText('Correo'), {
      target: { value: FAKE_ACCOUNT.email }
    })
    fireEvent.change(within(form).getByLabelText('Contraseña'), {
      target: { value: 'secreto123' }
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Crear cuenta' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^Ya hay una cuenta con ese correo\.$/
    )

    fireEvent.change(within(form).getByLabelText('Correo'), {
      target: { value: 'ana@ejemplo.com' }
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Crear cuenta' }))
    expect(await screen.findByRole('link', { name: /Ana López/ })).toBeInTheDocument()
    expect(server.account.register).toHaveBeenLastCalledWith({
      name: 'Ana López',
      email: 'ana@ejemplo.com',
      password: 'secreto123'
    })
  })

  it('cambiar el nombre y cerrar sesión', async () => {
    await openAccount()
    const form = await screen.findByRole('form', { name: 'Tu cuenta' })
    const save = within(form).getByRole('button', { name: 'Guardar' })
    expect(save).toBeDisabled()

    fireEvent.change(within(form).getByLabelText('Nombre'), { target: { value: 'Jason D.' } })
    fireEvent.click(save)
    expect(await within(form).findByText('Nombre guardado.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Jason D\./ })).toBeInTheDocument()

    fireEvent.click(within(form).getByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByRole('form', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Iniciar sesión/ })).toBeInTheDocument()
  })
})

describe('Elegir sonidos', () => {
  async function openChooser(
    options: Parameters<typeof renderApp>[0] = {}
  ): Promise<ReturnType<typeof renderApp>> {
    const result = renderApp({ route: '/proyecto/p1', ...options })
    const choose = await screen.findByRole('button', { name: 'Elige un sonido' })
    await waitFor(() => expect(choose).toBeEnabled())
    fireEvent.click(choose)
    return result
  }

  const modal = (): HTMLElement => screen.getByRole('dialog', { name: 'Elegir sonidos' })

  it('la ✕ de arriba a la derecha cierra "Elegir sonidos" sin agregar nada', async () => {
    const { engine } = await openChooser()
    await within(modal()).findByRole('region', { name: 'Efectos' })

    fireEvent.click(within(modal()).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(engine.importFile).not.toHaveBeenCalled()
  })

  it('muestra la Biblioteca del servidor por categoría, de 4 en 4', async () => {
    await openChooser()

    const effects = await within(modal()).findByRole('region', { name: 'Efectos' })
    expect(within(modal()).getByRole('radio', { name: 'Biblioteca' })).toBeChecked()
    expect(within(effects).getAllByRole('listitem')).toHaveLength(4)
    expect(within(effects).getByText('0:01 • Estudio Norte')).toBeInTheDocument()
    const trending = within(modal()).getByRole('region', { name: 'En tendencia' })
    fireEvent.click(within(trending).getByRole('button', { name: 'Ver más de En tendencia' }))
    expect(within(trending).getByText('Lluvia suave')).toBeInTheDocument()
    expect(within(modal()).getByRole('button', { name: 'Usar' })).toBeDisabled()
  })

  it('▶ baja el sonido y lo escucha; otro sonido reemplaza al anterior', async () => {
    const { engine } = await openChooser()
    await within(modal()).findByRole('region', { name: 'Efectos' })

    fireEvent.click(screen.getByRole('button', { name: 'Escuchar Click' }))
    await screen.findByRole('button', { name: 'Pausar Click' })
    expect(engine.previewFile).toHaveBeenCalledWith(fakeLocalPath('library', '1015', 'Click'))

    fireEvent.click(screen.getByRole('button', { name: 'Escuchar Puerta' }))
    await screen.findByRole('button', { name: 'Pausar Puerta' })
    expect(screen.getByRole('button', { name: 'Escuchar Click' })).toBeInTheDocument()

    act(() => engine.emitPreview({ playing: false }))
    expect(screen.getByRole('button', { name: 'Escuchar Puerta' })).toBeInTheDocument()
  })

  it('elige de la Biblioteca y de Tus audios; "Usar" los baja y los importa en ese orden', async () => {
    const { engine, server } = await openChooser()
    await within(modal()).findByRole('region', { name: 'Efectos' })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Puerta' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Tus audios' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Elegir Intro del podcast' }))
    // Volver a la Biblioteca conserva lo elegido.
    fireEvent.click(screen.getByRole('radio', { name: 'Biblioteca' }))
    expect(await screen.findByRole('checkbox', { name: 'Elegir Puerta' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Usar (2)' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(server.sounds.localFile).toHaveBeenNthCalledWith(1, 'library', '1016', 'Puerta')
    expect(server.sounds.localFile).toHaveBeenNthCalledWith(2, 'mine', 'u6', 'Intro del podcast')
    await waitFor(() => expect(engine.importFile).toHaveBeenCalledTimes(2))
    expect(engine.importFile).toHaveBeenNthCalledWith(
      1,
      'p1',
      fakeLocalPath('library', '1016', 'Puerta')
    )
    expect(engine.importFile).toHaveBeenNthCalledWith(
      2,
      'p1',
      fakeLocalPath('mine', 'u6', 'Intro del podcast')
    )
    expect(engine.previewStop).toHaveBeenCalled()
  })

  it('si un sonido no se puede bajar, el diálogo sigue abierto con el error', async () => {
    const { engine, server } = await openChooser()
    await within(modal()).findByRole('region', { name: 'Efectos' })
    vi.mocked(server.sounds.localFile).mockRejectedValueOnce(
      new Error('No se pudo conectar con Freesound.')
    )

    fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir Puerta' }))
    fireEvent.click(screen.getByRole('button', { name: 'Usar' }))
    expect(await within(modal()).findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con Freesound.'
    )
    expect(engine.importFile).not.toHaveBeenCalled()
    expect(within(modal()).getByRole('button', { name: 'Usar' })).toBeEnabled()
  })

  it('la búsqueda pregunta a la Biblioteca', async () => {
    const { server } = await openChooser()
    await within(modal()).findByRole('region', { name: 'Efectos' })

    search('piano')
    const results = await within(modal()).findByRole('region', { name: 'Resultados' })
    expect(within(results).getByText('Piano tranquilo')).toBeInTheDocument()
    expect(server.sounds.search).toHaveBeenCalledWith('piano')

    search('xyz')
    expect(
      await within(modal()).findByText('No hay sonidos que coincidan con “xyz”.')
    ).toBeInTheDocument()
  })

  it('"Tus audios" sin sesión pide iniciarla', async () => {
    await openChooser({ server: { account: null } })

    fireEvent.click(screen.getByRole('radio', { name: 'Tus audios' }))
    expect(
      await screen.findByText('Inicia sesión en Mi cuenta para usar tus audios.')
    ).toBeInTheDocument()
  })
})
