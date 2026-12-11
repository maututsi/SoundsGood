// Etapa 8: "Compartir tu audio" (exportar la mezcla), con el motor falso.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { ExportResult } from '../../../shared/export'
import { renderApp, type RenderAppOptions } from '../test/render-app'
import { CELEBRATE_MS } from './ExportPage'

/** Importa un audio de 2 s en "Episodio 1" y entra a Exportar desde el proyecto. */
async function openExportPage(
  options: Partial<RenderAppOptions> = {}
): Promise<ReturnType<typeof renderApp>> {
  const result = renderApp({
    route: '/proyecto/p1',
    chosenFiles: ['C:\\Audio\\entrevista.wav'],
    ...options
  })
  const choose = (): HTMLElement => screen.getByRole('button', { name: 'Elige un sonido' })
  await waitFor(() => expect(choose()).toBeEnabled())
  fireEvent.click(choose())
  fireEvent.click(await screen.findByRole('button', { name: 'Abrir desde tu computadora…' }))
  await screen.findByRole('group', { name: 'Pista entrevista.wav' })

  fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
  await screen.findByRole('heading', { name: 'Compartir tu audio' })
  // Espera el estimado de los tamaños.
  await waitFor(() => expect(screen.getByTestId('size-light')).not.toHaveTextContent('Calculando'))
  return result
}

const summary = (): HTMLElement => screen.getByRole('complementary', { name: 'Resumen' })
const row = (name: string): string =>
  within(summary()).getByText(name).closest('div')!.querySelector('dd')!.textContent ?? ''
const exportNow = (): HTMLElement => screen.getByRole('button', { name: 'Exportar ahora' })
const doneDialog = (): HTMLElement => screen.getByRole('dialog', { name: '¡Listo!' })

describe('Compartir tu audio', () => {
  it('Exportar abre la pantalla con el nombre del proyecto, la carpeta de guardado y el resumen', async () => {
    await openExportPage()

    expect(screen.getByLabelText('Nombre del archivo')).toHaveValue('Episodio 1')
    expect(screen.getByText('Documentos > SoundsGood')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Formato de salida' })).toHaveValue('wav')
    expect(screen.getByRole('radio', { name: /Recomendada/ })).toHaveAttribute(
      'aria-checked',
      'true'
    )

    // WAV de 2 s estéreo: 16, 24 y 32 bits.
    expect(screen.getByTestId('size-light')).toHaveTextContent('≈ 384 KB')
    expect(screen.getByTestId('size-recommended')).toHaveTextContent('≈ 576 KB')
    expect(screen.getByTestId('size-maximum')).toHaveTextContent('≈ 768 KB')

    expect(row('Proyecto')).toBe('Episodio 1')
    expect(row('Duración')).toBe('0:02')
    expect(row('Formato')).toBe('WAV')
    expect(row('Calidad')).toBe('Recomendada • 24 bits')
    expect(row('Tamaño aprox.')).toBe('576 KB')
    // La pestaña del proyecto sigue activa.
    expect(screen.getByRole('tab', { name: 'Episodio 1' })).toHaveAttribute('aria-selected', 'true')
  })

  it('cambiar el formato y la calidad actualiza los niveles, los tamaños y el resumen', async () => {
    const { engine } = await openExportPage()

    fireEvent.change(screen.getByRole('combobox', { name: 'Formato de salida' }), {
      target: { value: 'ogg' }
    })
    await waitFor(() => expect(screen.getByTestId('size-light')).toHaveTextContent('≈ 32 KB'))
    expect(engine.estimateExport).toHaveBeenLastCalledWith('p1', 'ogg')
    expect(screen.getByRole('radio', { name: /Ligera/ })).toHaveTextContent('128 kbps')
    expect(screen.getByRole('radio', { name: /Máxima/ })).toHaveTextContent('256 kbps')

    fireEvent.click(screen.getByRole('radio', { name: /Máxima/ }))
    expect(screen.getByRole('radio', { name: /Máxima/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: /Recomendada/ })).toHaveAttribute(
      'aria-checked',
      'false'
    )
    expect(row('Formato')).toBe('OGG (Vorbis)')
    expect(row('Calidad')).toBe('Máxima • 256 kbps')
    expect(row('Tamaño aprox.')).toBe('64 KB')

    fireEvent.change(screen.getByRole('combobox', { name: 'Formato de salida' }), {
      target: { value: 'flac' }
    })
    await waitFor(() => expect(row('Calidad')).toBe('Máxima • 24 bits · compresión máxima'))
  })

  it('Exportar ahora manda la configuración y muestra dónde quedó el archivo', async () => {
    const { engine } = await openExportPage({ nextExportFolder: 'D:\\Audios' })

    fireEvent.change(screen.getByLabelText('Nombre del archivo'), {
      target: { value: 'Mi mezcla' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    await screen.findByText('D:\\Audios')
    fireEvent.click(screen.getByRole('radio', { name: /Ligera/ }))
    fireEvent.click(exportNow())

    // El aviso sale en un modal, ya no debajo del botón.
    const done = await screen.findByRole('dialog', { name: '¡Listo!' })
    expect(within(done).getByRole('status')).toHaveTextContent('Se guardó Mi mezcla.wav (384 KB).')
    expect(within(summary()).queryByRole('status')).not.toBeInTheDocument()
    expect(engine.exportProject).toHaveBeenCalledWith({
      projectId: 'p1',
      fileName: 'Mi mezcla',
      folder: 'D:\\Audios',
      format: 'wav',
      quality: 'light'
    })

    fireEvent.click(within(done).getByRole('button', { name: 'Mostrar en la carpeta' }))
    expect(engine.showExportedFile).toHaveBeenCalledWith('D:\\Audios\\Mi mezcla.wav')

    // "Volver al editor" cierra el modal y regresa al proyecto.
    fireEvent.click(within(done).getByRole('button', { name: 'Volver al editor' }))
    expect(await screen.findByRole('toolbar', { name: 'Pistas y vista' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Compartir tu audio' })).not.toBeInTheDocument()
  })

  it.each([
    ['la ✕', () => fireEvent.click(within(doneDialog()).getByRole('button', { name: 'Cerrar' }))],
    ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })]
  ])('cerrar el modal de "¡Listo!" con %s regresa al editor', async (_, close) => {
    await openExportPage()
    fireEvent.click(exportNow())
    await screen.findByRole('dialog', { name: '¡Listo!' })

    close()
    expect(await screen.findByRole('toolbar', { name: 'Pistas y vista' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('cancelar el diálogo de la carpeta deja la que estaba', async () => {
    const { engine } = await openExportPage({ nextExportFolder: null })

    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))

    await waitFor(() => expect(engine.chooseExportFolder).toHaveBeenCalled())
    expect(screen.getByText('Documentos > SoundsGood')).toBeInTheDocument()
  })

  it('mientras exporta muestra el avance y se puede cancelar sin dejar archivo', async () => {
    const { engine } = await openExportPage()
    let finish!: (result: ExportResult) => void
    vi.mocked(engine.exportProject).mockImplementationOnce(
      () =>
        new Promise<ExportResult>((resolve) => {
          finish = resolve
        })
    )

    fireEvent.click(exportNow())
    const bar = await screen.findByRole('progressbar', { name: 'Exportando' })
    act(() => engine.emitExportProgress({ projectId: 'p1', fraction: 0.4 }))
    expect(bar).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByText('Exportando… 40 %')).toBeInTheDocument()
    // El avance de otro proyecto no cuenta.
    act(() => engine.emitExportProgress({ projectId: 'p2', fraction: 0.9 }))
    expect(bar).toHaveAttribute('aria-valuenow', '40')
    // La configuración no se puede cambiar a medias.
    expect(screen.getByLabelText('Nombre del archivo')).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Formato de salida' })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(engine.cancelExport).toHaveBeenCalledOnce()
    await act(async () => finish({ status: 'canceled' }))

    expect(within(summary()).getByRole('status')).toHaveTextContent(
      'Se canceló la exportación. No se guardó ningún archivo.'
    )
    expect(exportNow()).toBeEnabled()
  })

  it('el botón se llena con el avance, no exporta dos veces y dice "¡Listo!" al terminar', async () => {
    const { engine } = await openExportPage()
    let finish!: (result: ExportResult) => void
    vi.mocked(engine.exportProject).mockImplementationOnce(
      () =>
        new Promise<ExportResult>((resolve) => {
          finish = resolve
        })
    )

    const button = exportNow()
    fireEvent.click(button)
    await screen.findByRole('progressbar', { name: 'Exportando' })
    act(() => engine.emitExportProgress({ projectId: 'p1', fraction: 0.4 }))
    // Es el mismo botón: se llena hasta el 40 % y no se puede volver a presionar.
    expect(button).toHaveTextContent('Exportando… 40 %')
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button.querySelector('[style*="width"]')).toHaveStyle({ width: '40%' })
    fireEvent.click(button)
    expect(engine.exportProject).toHaveBeenCalledTimes(1)

    await act(async () => finish({ status: 'done', path: 'C:\\Docs\\Mezcla.wav', bytes: 1024 }))
    expect(button).toHaveAccessibleName('¡Listo!')
    expect(button.querySelector('[style*="width"]')).toHaveStyle({ width: '100%' })
    fireEvent.click(button)
    expect(engine.exportProject).toHaveBeenCalledTimes(1)

    // Al rato vuelve a "Exportar ahora", vacío y listo para otra exportación.
    await waitFor(() => expect(button).toHaveAccessibleName('Exportar ahora'), {
      timeout: CELEBRATE_MS + 1000
    })
    expect(button).not.toHaveAttribute('aria-disabled')
    expect(button.querySelector('[style*="width"]')).toHaveStyle({ width: '0%' })
  })

  it('un error del motor se muestra sin el prefijo de Electron y se puede reintentar', async () => {
    const { engine } = await openExportPage()
    vi.mocked(engine.exportProject).mockRejectedValueOnce(
      new Error(
        "Error invoking remote method 'engine:export-project': Error: No se pudo crear el archivo."
      )
    )

    fireEvent.click(exportNow())

    expect(await screen.findByRole('alert')).toHaveTextContent(/^No se pudo crear el archivo\.$/)
    expect(exportNow()).toBeEnabled()
    fireEvent.click(exportNow())
    expect(await screen.findByRole('dialog', { name: '¡Listo!' })).toBeInTheDocument()
  })

  it('sin nombre no deja exportar', async () => {
    await openExportPage()

    fireEvent.change(screen.getByLabelText('Nombre del archivo'), { target: { value: '   ' } })

    expect(exportNow()).toBeDisabled()
  })

  it('un proyecto sin audio lo explica y no deja exportar', async () => {
    renderApp({ route: '/proyecto/p2/exportar' })

    expect(await screen.findByText(/Este proyecto todavía no tiene audio/)).toBeInTheDocument()
    expect(exportNow()).toBeDisabled()
  })

  it('en el proyecto, Exportar está desactivado mientras no haya pistas', async () => {
    renderApp({ route: '/proyecto/p1' })

    await screen.findByText('Arrastra un audio aquí para sumarlo como pista o')
    expect(screen.getByRole('button', { name: 'Exportar' })).toBeDisabled()
  })

  it('la flecha regresa al proyecto', async () => {
    await openExportPage()

    fireEvent.click(screen.getByRole('link', { name: 'Regresar al proyecto' }))

    await screen.findByRole('group', { name: 'Pista entrevista.wav' })
    expect(screen.queryByRole('heading', { name: 'Compartir tu audio' })).not.toBeInTheDocument()
  })
})
