// Biblioteca sobre Freesound, con un Freesound falso que responde fixtures.

import { afterEach, describe, expect, it } from 'vitest'

import type { LibraryResponse, LibrarySearchResponse } from '../src/contract.ts'
import { CATEGORIES, TtlCache } from '../src/library/catalog.ts'
import { cleanTitle, LICENSE_FILTER, toLicense } from '../src/library/freesound.ts'
import { createTestApp, FAKE_OGG, freesoundRoutes, json, type TestContext } from './helpers.ts'

describe('licencias y títulos de Freesound', () => {
  it.each([
    ['Creative Commons 0', 'cc0'],
    ['http://creativecommons.org/publicdomain/zero/1.0/', 'cc0'],
    ['Attribution', 'cc-by'],
    ['Attribution 4.0', 'cc-by'],
    ['https://creativecommons.org/licenses/by/4.0/', 'cc-by'],
    ['http://creativecommons.org/licenses/by/3.0/', 'cc-by'],
    ['Attribution NonCommercial', null],
    ['https://creativecommons.org/licenses/by-nc/4.0/', null],
    ['http://creativecommons.org/licenses/sampling+/1.0/', null]
  ])('%s → %s', (license, expected) => {
    expect(toLicense(license)).toBe(expected)
  })

  it.each([
    ['Lluvia suave.wav', 'Lluvia suave'],
    ['bell.AIFF', 'bell'],
    ['sin extension', 'sin extension'],
    ['.wav', '.wav']
  ])('%s → %s', (name, expected) => {
    expect(cleanTitle(name)).toBe(expected)
  })
})

describe('TtlCache', () => {
  it('reusa el valor hasta que vence y no guarda errores', async () => {
    let now = 0
    const cache = new TtlCache<number>(1000, 10, () => now)
    let loads = 0
    const load = async (): Promise<number> => ++loads

    expect(await cache.get('a', load)).toBe(1)
    expect(await cache.get('a', load)).toBe(1)
    now = 1001
    expect(await cache.get('a', load)).toBe(2)

    await expect(cache.get('b', () => Promise.reject(new Error('falla')))).rejects.toThrow()
    expect(await cache.get('b', load)).toBe(3)
  })

  it('dos pedidos iguales a la vez cargan una sola vez', async () => {
    const cache = new TtlCache<number>(1000, 10)
    let loads = 0
    const load = async (): Promise<number> => ++loads
    const [a, b] = await Promise.all([cache.get('x', load), cache.get('x', load)])
    expect([a, b, loads]).toEqual([1, 1, 1])
  })

  it('no pasa del máximo de entradas (se va la más vieja)', async () => {
    const cache = new TtlCache<string>(1000, 2)
    let loads = 0
    const load = (value: string) => async (): Promise<string> => (loads++, value)
    await cache.get('a', load('a'))
    await cache.get('b', load('b'))
    await cache.get('c', load('c'))
    await cache.get('a', load('a'))
    expect(loads).toBe(4)
  })
})

describe('rutas de la biblioteca', () => {
  let ctx: TestContext

  afterEach(() => ctx?.close())

  const searchCalls = () => ctx.fetch.calls.filter((url) => url.pathname === '/apiv2/search/')

  it('GET /library: las categorías con sonidos de licencia libre y duración razonable', async () => {
    ctx = await createTestApp()
    const response = await ctx.app.inject('/library')
    expect(response.statusCode).toBe(200)
    const { categories } = response.json<LibraryResponse>()

    expect(categories.map((category) => category.title)).toEqual([
      'En tendencia',
      'Música de fondo',
      'Efectos'
    ])
    // NonCommercial (1003) y la de una hora (1004) no aparecen.
    expect(categories[0].sounds).toEqual([
      {
        id: '1001',
        title: 'Lluvia suave',
        author: 'ana_sonidos',
        durationSeconds: 42.5,
        license: 'cc0',
        sourceUrl: 'https://freesound.org/people/ana_sonidos/sounds/1001/'
      },
      {
        id: '1002',
        title: 'Campana de bicicleta',
        author: 'pedal',
        durationSeconds: 1.2,
        license: 'cc-by',
        sourceUrl: 'https://freesound.org/people/pedal/sounds/1002/'
      },
      {
        id: '1005',
        title: 'Aplausos',
        author: 'publico',
        durationSeconds: 6.25,
        license: 'cc-by',
        sourceUrl: 'https://freesound.org/people/publico/sounds/1005/'
      }
    ])
  })

  it('a Freesound le pide solo licencias libres, los campos necesarios y con la clave', async () => {
    ctx = await createTestApp()
    await ctx.app.inject('/library')
    const calls = searchCalls()
    expect(calls).toHaveLength(CATEGORIES.length)
    for (const url of calls) {
      expect(url.searchParams.get('token')).toBe('clave-de-prueba')
      expect(url.searchParams.get('filter')).toContain(LICENSE_FILTER)
      expect(url.searchParams.get('filter')).toContain('duration:[* TO 600]')
      expect(url.searchParams.get('fields')).toBe('id,name,username,duration,license,url,previews')
      expect(url.searchParams.get('page_size')).toBe('12')
    }
    expect(calls.map((url) => url.searchParams.get('sort'))).toEqual([
      'downloads_desc',
      'downloads_desc',
      'downloads_desc'
    ])
  })

  it('la segunda vez sale de la caché (no vuelve a llamar a Freesound)', async () => {
    ctx = await createTestApp()
    await ctx.app.inject('/library')
    await ctx.app.inject('/library')
    expect(searchCalls()).toHaveLength(CATEGORIES.length)
  })

  it('GET /library/search: busca por texto con paginado', async () => {
    ctx = await createTestApp()
    const response = await ctx.app.inject('/library/search?q=%20lluvia%20%20fuerte%20&page=2')
    expect(response.statusCode).toBe(200)
    const result = response.json<LibrarySearchResponse>()
    expect(result).toMatchObject({ query: 'lluvia fuerte', page: 2, hasMore: true })
    expect(result.sounds.map((sound) => sound.id)).toEqual(['1001', '1002', '1005'])

    const [call] = searchCalls()
    expect(call.searchParams.get('query')).toBe('lluvia fuerte')
    expect(call.searchParams.get('page')).toBe('2')
    expect(call.searchParams.get('sort')).toBe('score')
    expect(call.searchParams.get('page_size')).toBe('20')
  })

  it('la última página dice que no hay más', async () => {
    ctx = await createTestApp({
      routes: {
        ...freesoundRoutes(),
        'https://freesound.org/apiv2/search/': () => json({ count: 0, next: null, results: [] })
      }
    })
    const result = (await ctx.app.inject('/library/search?q=nada')).json<LibrarySearchResponse>()
    expect(result).toEqual({ query: 'nada', page: 1, sounds: [], hasMore: false })
  })

  it.each([
    ['/library/search', 'EMPTY_QUERY'],
    ['/library/search?q=%20%20', 'EMPTY_QUERY'],
    [`/library/search?q=${'a'.repeat(101)}`, 'BAD_REQUEST'],
    ['/library/search?q=lluvia&page=0', 'INVALID_PAGE'],
    ['/library/search?q=lluvia&page=uno', 'INVALID_PAGE']
  ])('%s → 400 %s', async (url, code) => {
    ctx = await createTestApp()
    const response = await ctx.app.inject(url)
    expect(response.statusCode).toBe(400)
    expect(response.json().code).toBe(code)
    expect(searchCalls()).toHaveLength(0)
  })

  it('descarga: la vista previa OGG se baja una vez y luego sale del bucket', async () => {
    ctx = await createTestApp()
    await ctx.app.inject('/library')

    const first = await ctx.app.inject('/library/sounds/1001/audio')
    expect(first.statusCode).toBe(200)
    expect(first.headers['content-type']).toBe('audio/ogg')
    expect(first.rawPayload.equals(FAKE_OGG)).toBe(true)

    const second = await ctx.app.inject('/library/sounds/1001/audio')
    expect(second.rawPayload.equals(FAKE_OGG)).toBe(true)

    const downloads = ctx.fetch.calls.filter((url) => url.hostname === 'cdn.freesound.org')
    expect(downloads.map((url) => url.pathname)).toEqual(['/previews/1/1001-hq.ogg'])
    expect(await ctx.storage.get('library/1001.ogg')).not.toBeNull()
  })

  it('descarga de un sonido que no se listó: pide su ficha a Freesound', async () => {
    ctx = await createTestApp()
    const response = await ctx.app.inject('/library/sounds/1005/audio')
    expect(response.statusCode).toBe(200)
    expect(ctx.fetch.calls.map((url) => url.pathname)).toEqual([
      '/apiv2/sounds/1005/',
      '/previews/1/1005-hq.ogg'
    ])
  })

  it('no descarga sonidos con licencia no libre ni ids raros', async () => {
    ctx = await createTestApp()
    expect((await ctx.app.inject('/library/sounds/1003/audio')).statusCode).toBe(404)
    expect((await ctx.app.inject('/library/sounds/9999/audio')).statusCode).toBe(404)
    expect((await ctx.app.inject('/library/sounds/..%2F1/audio')).statusCode).toBe(404)
    expect(ctx.fetch.calls.some((url) => url.hostname === 'cdn.freesound.org')).toBe(false)
  })

  it('sin clave de Freesound: 503 con un mensaje claro y sin llamar a Freesound', async () => {
    ctx = await createTestApp({ apiKey: null })
    const response = await ctx.app.inject('/library')
    expect(response.statusCode).toBe(503)
    expect(response.json().code).toBe('LIBRARY_NOT_CONFIGURED')
    expect(ctx.fetch.calls).toHaveLength(0)
  })

  it.each([
    [429, 503, 'LIBRARY_BUSY'],
    [401, 503, 'LIBRARY_KEY_INVALID'],
    [500, 502, 'LIBRARY_ERROR']
  ])('Freesound responde %i → %i %s', async (upstream, status, code) => {
    ctx = await createTestApp({
      routes: { 'https://freesound.org/': () => json({ detail: 'x' }, upstream) }
    })
    const response = await ctx.app.inject('/library/search?q=lluvia')
    expect(response.statusCode).toBe(status)
    expect(response.json().code).toBe(code)
  })

  it('sin conexión con Freesound: 502, y el siguiente pedido lo vuelve a intentar', async () => {
    let fail = true
    ctx = await createTestApp({
      routes: {
        ...freesoundRoutes(),
        'https://freesound.org/apiv2/search/': () => {
          if (fail) throw new TypeError('fetch failed')
          return json({ count: 0, next: null, results: [] })
        }
      }
    })
    const response = await ctx.app.inject('/library/search?q=lluvia')
    expect(response.statusCode).toBe(502)
    expect(response.json().message).toBe('No se pudo conectar con Freesound.')

    fail = false
    expect((await ctx.app.inject('/library/search?q=lluvia')).statusCode).toBe(200)
  })
})
