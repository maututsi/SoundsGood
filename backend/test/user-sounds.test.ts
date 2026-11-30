// "Tus audios": subir, listar, publicar, renombrar, bajar y borrar.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Session, UserSound, UserSoundsResponse } from '../src/contract.ts'
import {
  auth,
  createTestApp,
  FIXTURES,
  makeWav,
  multipart,
  registerUser,
  type TestContext
} from './helpers.ts'

describe('Tus audios', () => {
  let ctx: TestContext
  let ana: Session

  beforeEach(async () => {
    ctx = await createTestApp({ maxUploadBytes: 2 * 1024 * 1024 })
    ana = await registerUser(ctx.app, 'Ana López')
  })

  afterEach(() => ctx.close())

  async function upload(
    session: Session,
    name: string,
    data: Buffer,
    fields: Record<string, string> = {}
  ) {
    const body = multipart(fields, { name, data })
    return ctx.app.inject({
      method: 'POST',
      url: '/me/sounds',
      headers: { ...auth(session), ...body.headers },
      payload: body.payload
    })
  }

  const list = async (session: Session): Promise<UserSound[]> =>
    (await ctx.app.inject({ url: '/me/sounds', headers: auth(session) })).json<UserSoundsResponse>()
      .sounds

  it('subir un WAV: guarda el archivo y lee su duración', async () => {
    const wav = makeWav(2.5)
    const response = await upload(ana, 'Entrevista con Beto.wav', wav)
    expect(response.statusCode).toBe(201)
    const sound = response.json<UserSound>()
    expect(sound).toMatchObject({
      title: 'Entrevista con Beto',
      fileName: 'Entrevista con Beto.wav',
      sizeBytes: wav.length,
      published: false,
      publishedAt: null,
      author: 'Ana López'
    })
    expect(sound.durationSeconds).toBeCloseTo(2.5, 3)
  })

  it('subir con un nombre propio', async () => {
    const response = await upload(ana, 'toma3.wav', makeWav(1), { title: '  Intro del episodio ' })
    expect(response.json<UserSound>().title).toBe('Intro del episodio')
  })

  it('subir un OGG real (fixture)', async () => {
    const ogg = readFileSync(join(FIXTURES, 'tono.ogg'))
    const response = await upload(ana, 'tono.ogg', ogg)
    expect(response.statusCode).toBe(201)
    expect(response.json<UserSound>().durationSeconds).toBeCloseTo(1, 1)
  })

  it('bajar el audio regresa los mismos bytes', async () => {
    const wav = makeWav(1)
    const sound = (await upload(ana, 'voz.wav', wav)).json<UserSound>()
    const response = await ctx.app.inject({
      url: `/me/sounds/${sound.id}/audio`,
      headers: auth(ana)
    })
    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('audio/wav')
    expect(response.rawPayload.equals(wav)).toBe(true)
  })

  it('listar: los más nuevos primero y solo los propios', async () => {
    const beto = await registerUser(ctx.app, 'Beto')
    await upload(ana, 'primero.wav', makeWav(1))
    await upload(ana, 'segundo.wav', makeWav(1))
    await upload(beto, 'de beto.wav', makeWav(1))

    expect((await list(ana)).map((sound) => sound.title)).toEqual(['segundo', 'primero'])
    expect((await list(beto)).map((sound) => sound.title)).toEqual(['de beto'])
  })

  it('publicar y despublicar', async () => {
    const sound = (await upload(ana, 'voz.wav', makeWav(1))).json<UserSound>()
    const patch = (payload: object) =>
      ctx.app.inject({
        method: 'PATCH',
        url: `/me/sounds/${sound.id}`,
        headers: auth(ana),
        payload
      })

    const published = (await patch({ published: true })).json<UserSound>()
    expect(published.published).toBe(true)
    expect(Date.parse(published.publishedAt!)).not.toBeNaN()

    // Publicar otra vez no cambia la fecha.
    expect((await patch({ published: true })).json<UserSound>().publishedAt).toBe(
      published.publishedAt
    )

    const unpublished = (await patch({ published: false })).json<UserSound>()
    expect(unpublished).toMatchObject({ published: false, publishedAt: null })

    expect((await patch({ published: 'sí' })).statusCode).toBe(400)
  })

  it('renombrar', async () => {
    const sound = (await upload(ana, 'voz.wav', makeWav(1))).json<UserSound>()
    const rename = (title: string) =>
      ctx.app.inject({
        method: 'PATCH',
        url: `/me/sounds/${sound.id}`,
        headers: auth(ana),
        payload: { title }
      })
    expect((await rename('Saludo')).json<UserSound>().title).toBe('Saludo')
    expect((await rename('  ')).statusCode).toBe(400)
  })

  it('borrar quita el registro y el archivo', async () => {
    const sound = (await upload(ana, 'voz.wav', makeWav(1))).json<UserSound>()
    const { rows } = await ctx.pool.query<{ object_key: string }>(
      'SELECT object_key FROM user_sounds WHERE id = $1',
      [sound.id]
    )

    const response = await ctx.app.inject({
      method: 'DELETE',
      url: `/me/sounds/${sound.id}`,
      headers: auth(ana)
    })
    expect(response.statusCode).toBe(204)
    expect(await list(ana)).toEqual([])
    expect(await ctx.storage.get(rows[0].object_key)).toBeNull()
  })

  it('otra persona no puede ver, cambiar, bajar ni borrar mis audios', async () => {
    const sound = (await upload(ana, 'voz.wav', makeWav(1))).json<UserSound>()
    const beto = await registerUser(ctx.app, 'Beto')
    const requests = [
      { method: 'GET' as const, url: `/me/sounds/${sound.id}/audio` },
      { method: 'PATCH' as const, url: `/me/sounds/${sound.id}`, payload: { published: true } },
      { method: 'DELETE' as const, url: `/me/sounds/${sound.id}` }
    ]
    for (const request of requests) {
      const response = await ctx.app.inject({ ...request, headers: auth(beto) })
      expect(response.statusCode).toBe(404)
    }
    expect(await list(ana)).toHaveLength(1)
  })

  it('sin sesión: 401 en todas las rutas', async () => {
    const body = multipart({}, { name: 'voz.wav', data: makeWav(1) })
    const responses = await Promise.all([
      ctx.app.inject('/me/sounds'),
      ctx.app.inject({ method: 'POST', url: '/me/sounds', ...body }),
      ctx.app.inject({ method: 'DELETE', url: '/me/sounds/x' })
    ])
    expect(responses.map((response) => response.statusCode)).toEqual([401, 401, 401])
  })

  it('un id que no es UUID da 404', async () => {
    const response = await ctx.app.inject({ url: '/me/sounds/123/audio', headers: auth(ana) })
    expect(response.statusCode).toBe(404)
  })

  it.each([
    ['notas.txt', Buffer.from('hola'), 'UNSUPPORTED_FORMAT'],
    ['falso.wav', Buffer.from('esto no es un wav'), 'INVALID_AUDIO'],
    ['vacio.wav', Buffer.alloc(0), 'INVALID_AUDIO']
  ])('rechaza %s (%s)', async (name, data, code) => {
    const response = await upload(ana, name, data)
    expect(response.statusCode).toBe(400)
    expect(response.json().code).toBe(code)
    expect(await list(ana)).toEqual([])
  })

  it('sin archivo: 400', async () => {
    const body = multipart({ title: 'nada' })
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/me/sounds',
      headers: { ...auth(ana), ...body.headers },
      payload: body.payload
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().code).toBe('MISSING_FILE')
  })

  it('un archivo más grande que el límite da 413', async () => {
    const response = await upload(ana, 'largo.wav', makeWav(140)) // ~2.2 MB > 2 MB
    expect(response.statusCode).toBe(413)
    expect(response.json()).toEqual({
      code: 'FILE_TOO_LARGE',
      message: 'El archivo pesa más de 2 MB.'
    })
    expect(await list(ana)).toEqual([])
  })
})
