import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { dialogTexts } from '../dialog-texts'
import { createSettingsService, saveFolderLabel } from './settings-service'

let dir: string
let file: string
let documentsDir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'soundsgood-settings-'))
  file = join(dir, 'settings.json')
  documentsDir = join(dir, 'Documents')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const create = (): ReturnType<typeof createSettingsService> =>
  createSettingsService({ file, documentsDir })

describe('settings', () => {
  it('sin archivo usa los valores por defecto', async () => {
    const { settings, saveFolderLabel } = await create().get()

    expect(settings).toEqual({
      language: 'es-MX',
      appearance: 'auto',
      saveFolder: join(documentsDir, 'SoundsGood'),
      autosave: true,
      tooltips: true,
      outputDevice: '',
      inputDevice: ''
    })
    expect(saveFolderLabel).toBe('Documentos > SoundsGood')
  })

  it('guarda los cambios y otra instancia los vuelve a leer', async () => {
    await create().update({ autosave: false, appearance: 'dark' })

    const { settings } = await create().get()
    expect(settings.autosave).toBe(false)
    expect(settings.appearance).toBe('dark')
    expect(settings.tooltips).toBe(true)
  })

  it('ignora valores inválidos en el archivo', async () => {
    await writeFile(
      file,
      JSON.stringify({
        appearance: 'morado',
        autosave: 'sí',
        saveFolder: 'relativa',
        tooltips: false
      })
    )

    const { settings } = await create().get()
    expect(settings.appearance).toBe('auto')
    expect(settings.autosave).toBe(true)
    expect(settings.saveFolder).toBe(join(documentsDir, 'SoundsGood'))
    expect(settings.tooltips).toBe(false)
  })

  it('guarda la salida y el micrófono elegidos; si no son texto usa los predeterminados', async () => {
    await create().update({ outputDevice: 'Audífonos (USB Audio)', inputDevice: 'Micrófono USB' })
    expect((await create().get()).settings).toMatchObject({
      outputDevice: 'Audífonos (USB Audio)',
      inputDevice: 'Micrófono USB'
    })

    await writeFile(file, JSON.stringify({ outputDevice: 3, inputDevice: null }))
    expect((await create().get()).settings).toMatchObject({ outputDevice: '', inputDevice: '' })
  })

  it('acepta español e inglés y lo demás lo ignora; language() lo da sin leer el disco', async () => {
    const service = create()
    expect(service.language()).toBe('es-MX')
    await service.update({ language: 'en' })
    expect(service.language()).toBe('en')
    expect(dialogTexts(service.language()).chooseAudio).toBe('Choose one or more audio files')

    await writeFile(file, JSON.stringify({ language: 'fr' }))
    expect((await create().get()).settings.language).toBe('es-MX')
  })

  it('con un archivo dañado arranca con los valores por defecto', async () => {
    await writeFile(file, '{ no es json')
    expect((await create().get()).settings.autosave).toBe(true)
  })

  it('update no acepta campos desconocidos ni cambia la carpeta', async () => {
    const service = create()
    await service.update({ saveFolder: 'C:\\otra', extra: 1 } as never)

    const stored = JSON.parse(await readFile(file, 'utf8'))
    expect(stored.saveFolder).toBe(join(documentsDir, 'SoundsGood'))
    expect(stored.extra).toBeUndefined()
  })

  it('setSaveFolder cambia la carpeta y su etiqueta', async () => {
    const service = create()
    const other = join(dir, 'Proyectos')

    const state = await service.setSaveFolder(other)
    expect(state.settings.saveFolder).toBe(other)
    expect(state.saveFolderLabel).toBe(other)
    expect(service.saveFolder()).toBe(other)
    await expect(service.setSaveFolder('relativa')).rejects.toThrow('ruta completa')
  })
})

describe('saveFolderLabel', () => {
  const docs = join('C:', 'Users', 'ana', 'Documents')

  it('muestra las carpetas dentro de Documentos con ">"', () => {
    expect(saveFolderLabel(join(docs, 'SoundsGood'), docs)).toBe('Documentos > SoundsGood')
    expect(saveFolderLabel(join(docs, 'Escuela', 'Audio'), docs)).toBe(
      'Documentos > Escuela > Audio'
    )
    expect(saveFolderLabel(docs, docs)).toBe('Documentos')
  })

  it('fuera de Documentos muestra la ruta completa', () => {
    const outside = join('D:', 'Audio')
    expect(saveFolderLabel(outside, docs)).toBe(outside)
  })
})
