import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { exportBaseName, freeExportPath, prepareExportPath } from './export-files'

describe('exportBaseName', () => {
  it.each([
    ['Episodio 1 - Bienvenida', 'Episodio 1 - Bienvenida'],
    ['  Entrevista: parte 1/2?  ', 'Entrevista parte 12'],
    ['mezcla.wav', 'mezcla'],
    ['mezcla.OGG', 'mezcla'],
    ['versión 1.2', 'versión 1.2'],
    ['termina en punto...', 'termina en punto'],
    ['<>:"/\\|?*', 'Audio'],
    ['   ', 'Audio'],
    ['NUL', 'NUL_'],
    ['Canción ñandú', 'Canción ñandú']
  ])('%j → %j', (input, expected) => {
    expect(exportBaseName(input)).toBe(expected)
  })
})

describe('freeExportPath', () => {
  const folder = 'C:\\Exportados'

  it('usa el nombre con la extensión del formato', () => {
    expect(freeExportPath(folder, 'Episodio 1', 'flac', [])).toBe(join(folder, 'Episodio 1.flac'))
  })

  it('no pisa un archivo que ya existe, sin importar mayúsculas', () => {
    const existing = ['episodio 1.wav', 'Episodio 1 (2).WAV']
    expect(freeExportPath(folder, 'Episodio 1', 'wav', existing)).toBe(
      join(folder, 'Episodio 1 (3).wav')
    )
  })

  it('un archivo con otra extensión no estorba', () => {
    expect(freeExportPath(folder, 'Episodio 1', 'ogg', ['Episodio 1.wav'])).toBe(
      join(folder, 'Episodio 1.ogg')
    )
  })
})

describe('prepareExportPath', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'soundsgood-export-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('crea la carpeta que falta (con subcarpetas)', async () => {
    const folder = join(dir, 'Audios', 'Podcast')
    const path = await prepareExportPath(folder, 'Episodio 1', 'wav')

    expect(path).toBe(join(folder, 'Episodio 1.wav'))
    expect(await readdir(folder)).toEqual([])
  })

  it('elige otro nombre si el archivo ya está en la carpeta', async () => {
    await writeFile(join(dir, 'Episodio 1.ogg'), 'anterior')

    expect(await prepareExportPath(dir, 'Episodio 1', 'ogg')).toBe(join(dir, 'Episodio 1 (2).ogg'))
  })

  it('una carpeta relativa da un error claro', async () => {
    await expect(prepareExportPath('Documentos', 'Episodio 1', 'wav')).rejects.toThrow(
      'Elige una carpeta'
    )
  })
})
