// Biblioteca local: la que se usa sin clave de Freesound.

import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { DEFAULT_LOCAL_LIBRARY, loadConfig } from '../src/config.ts'
import type { LibraryResponse, LibrarySearchResponse } from '../src/contract.ts'
import { CATEGORY_SIZE, SEARCH_PAGE_SIZE } from '../src/library/catalog.ts'
import { loadLocalLibrary } from '../src/library/local-library.ts'
import type { StoredObject } from '../src/storage/storage.ts'
import { createTestApp, FIXTURES, type TestContext } from './helpers.ts'

async function bytes(audio: StoredObject): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of audio.stream) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

let folder: string | null = null
afterEach(async () => {
  if (folder) await rm(folder, { recursive: true, force: true })
  folder = null
})

/** Escribe un JSON de biblioteca en una carpeta temporal y regresa su ruta. */
async function writeLibrary(data: unknown): Promise<string> {
  folder = await mkdtemp(join(tmpdir(), 'biblioteca-local-'))
  const file = join(folder, 'sonidos.json')
  await writeFile(file, JSON.stringify(data))
  return file
}

const category = { id: 'effects', title: 'Efectos' }
const sound = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Sonido ${id}`,
  author: 'Ana',
  license: 'cc0',
  categories: ['effects'],
  durationSeconds: 1,
  ...extra
})

describe('biblioteca local', () => {
  it('sin FREESOUND_API_KEY se usa el JSON de demo del repo (o el de LOCAL_LIBRARY_FILE)', () => {
    expect(loadConfig({}).localLibraryFile).toBe(DEFAULT_LOCAL_LIBRARY)
    expect(loadConfig({ LOCAL_LIBRARY_FILE: ' /otro.json ' }).localLibraryFile).toBe('/otro.json')
  })

  it('el catálogo de demo llena las tres categorías, sin páginas de Freesound', async () => {
    const library = await loadLocalLibrary(DEFAULT_LOCAL_LIBRARY)
    const { categories } = await library.categories()
    expect(categories.map((item) => [item.id, item.sounds.length])).toEqual([
      ['trending', CATEGORY_SIZE],
      ['background', 6],
      ['effects', 10]
    ])
    for (const item of categories.flatMap((entry) => entry.sounds)) {
      expect(item.id).toMatch(/^demo-/)
      expect(item.sourceUrl).toBe('')
      expect(item.durationSeconds).toBeGreaterThan(0)
    }
  })

  it('busca sin distinguir acentos ni mayúsculas, en título y etiquetas', async () => {
    const library = await loadLocalLibrary(DEFAULT_LOCAL_LIBRARY)
    const titles = async (query: string) =>
      (await library.search(query, undefined)).sounds.map((item) => item.title)
    expect(await titles('CAFETERIA')).toEqual(['Ambiente de cafetería'])
    expect(await titles('música piano')).toEqual(['Piano tranquilo'])
    expect(await titles('nada parecido')).toEqual([])
    await expect(library.search('  ', undefined)).rejects.toMatchObject({ code: 'EMPTY_QUERY' })
    await expect(library.search('lluvia', '0')).rejects.toMatchObject({ code: 'INVALID_PAGE' })
  })

  it('la búsqueda tiene páginas', async () => {
    const total = SEARCH_PAGE_SIZE + 5
    const library = await loadLocalLibrary(
      await writeLibrary({
        categories: [category],
        sounds: Array.from({ length: total }, (_, i) => sound(`s${i}`))
      })
    )
    const first = await library.search('sonido', '1')
    expect([first.sounds.length, first.hasMore]).toEqual([SEARCH_PAGE_SIZE, true])
    const second = await library.search('sonido', '2')
    expect([second.sounds.length, second.hasMore]).toEqual([5, false])
  })

  it('sin archivo genera un WAV de la duración del sonido, distinto para cada id', async () => {
    const library = await loadLocalLibrary(DEFAULT_LOCAL_LIBRARY)
    const audio = await library.audio('demo-campana')
    const data = await bytes(audio)
    expect(audio.contentType).toBe('audio/wav')
    expect(audio.size).toBe(data.length)
    expect(data.toString('ascii', 0, 4)).toBe('RIFF')
    expect(data.readUInt32LE(24)).toBe(22050)
    expect(data.readUInt32LE(40)).toBe(Math.round(1.5 * 22050) * 2)
    const other = await bytes(await library.audio('demo-error'))
    expect(other.subarray(44, 4000).equals(data.subarray(44, 4000))).toBe(false)
    await expect(library.audio('1001')).rejects.toMatchObject({ statusCode: 404 })
  })

  it('con archivo sirve ese audio y lee su duración si no se da', async () => {
    const file = await writeLibrary({
      categories: [category],
      sounds: [sound('tono', { file: 'tono.ogg', durationSeconds: undefined })]
    })
    await copyFile(join(FIXTURES, 'tono.ogg'), join(folder!, 'tono.ogg'))
    const library = await loadLocalLibrary(file)
    const [listed] = (await library.categories()).categories[0].sounds
    expect(listed.durationSeconds).toBeGreaterThan(0)
    const audio = await library.audio('tono')
    expect(audio.contentType).toBe('audio/ogg')
    expect((await bytes(audio)).equals(await readFile(join(FIXTURES, 'tono.ogg')))).toBe(true)
  })

  it.each([
    [{ sounds: [] }, 'necesita las listas'],
    [{ categories: [category], sounds: [sound('a'), sound('a')] }, 'está repetido'],
    [{ categories: [category], sounds: [sound('a', { categories: ['otra'] })] }, '"otra"'],
    [{ categories: [category], sounds: [sound('a', { license: 'cc-by-nc' })] }, 'licencia'],
    [{ categories: [category], sounds: [sound('a', { durationSeconds: 0 })] }, 'durationSeconds'],
    [{ categories: [category], sounds: [sound('a', { durationSeconds: 600 })] }, 'como mucho'],
    [{ categories: [category], sounds: [sound('../a')] }, 'id no válido'],
    [
      { categories: [category], sounds: [sound('a', { file: '../fuera.ogg' })] },
      'carpeta del JSON'
    ],
    [
      {
        categories: [category],
        sounds: [sound('a', { file: 'falta.ogg', durationSeconds: undefined })]
      },
      'no se encontró'
    ]
  ])('un JSON mal escrito no arranca y dice qué corregir (%#)', async (data, message) => {
    await expect(loadLocalLibrary(await writeLibrary(data))).rejects.toThrow(message)
  })
})

describe('rutas /library con la biblioteca local', () => {
  let ctx: TestContext
  afterEach(async () => ctx?.close())

  it('responde con los sonidos locales y no llama a Freesound', async () => {
    ctx = await createTestApp({
      apiKey: null,
      library: await loadLocalLibrary(DEFAULT_LOCAL_LIBRARY)
    })
    const library = await ctx.app.inject('/library')
    expect(library.statusCode).toBe(200)
    expect((library.json() as LibraryResponse).categories[0].sounds[0].id).toBe('demo-lluvia')

    const search = await ctx.app.inject('/library/search?q=lluvia')
    expect((search.json() as LibrarySearchResponse).sounds.map((item) => item.id)).toEqual([
      'demo-lluvia'
    ])

    const audio = await ctx.app.inject('/library/sounds/demo-lluvia/audio')
    expect(audio.statusCode).toBe(200)
    expect(audio.headers['content-type']).toBe('audio/wav')
    expect(audio.rawPayload.toString('ascii', 0, 4)).toBe('RIFF')
    expect((await ctx.app.inject('/library/sounds/demo-nada/audio')).statusCode).toBe(404)
    expect(ctx.fetch.calls).toHaveLength(0)
  })
})
