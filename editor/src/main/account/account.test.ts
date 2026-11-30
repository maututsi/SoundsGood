import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Account, Session, UserSound } from '../../shared/account'
import {
  createAccountService,
  LOGIN_REQUIRED,
  SESSION_EXPIRED,
  type AccountService
} from './account-service'
import { ApiRequestError, createApiClient, OFFLINE_MESSAGE, type ApiClient } from './api-client'
import { createSessionStore, type TokenCipher } from './session-store'
import { createSoundFiles, extensionFor } from './sound-files'

const ACCOUNT: Account = {
  id: 'cuenta-1',
  name: 'Ana López',
  email: 'ana@ejemplo.com',
  createdAt: '2026-09-01T00:00:00.000Z'
}

const SOUND: UserSound = {
  id: '6f1c2b1e-0000-4000-8000-000000000001',
  title: 'Saludo',
  durationSeconds: 2,
  fileName: 'Saludo.wav',
  sizeBytes: 10,
  published: false,
  createdAt: '2026-09-01T00:00:00.000Z',
  publishedAt: null,
  author: 'Ana López'
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'soundsgood-cuenta-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('api-client', () => {
  it('manda JSON y el token, y lee la respuesta', async () => {
    const fetch = vi.fn<typeof fetch>(async () => json(ACCOUNT))
    const client = createApiClient({ baseUrl: 'http://api.local/', fetch })

    expect(await client.rename('tok', 'Ana')).toEqual(ACCOUNT)
    expect(fetch).toHaveBeenCalledWith('http://api.local/me', {
      method: 'PATCH',
      headers: { authorization: 'Bearer tok', 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ana' })
    })
  })

  it('la búsqueda codifica el texto y la página', async () => {
    const fetch = vi.fn<typeof fetch>(async () =>
      json({ query: 'a', page: 2, sounds: [], hasMore: false })
    )
    await createApiClient({ baseUrl: 'http://api.local', fetch }).search('lluvia & truenos', 2)
    expect(fetch.mock.calls[0][0]).toBe(
      'http://api.local/library/search?q=lluvia+%26+truenos&page=2'
    )
  })

  it('un error del servidor llega con su código y mensaje', async () => {
    const fetch = vi.fn<typeof fetch>(async () =>
      json(
        { code: 'INVALID_CREDENTIALS', message: 'El correo o la contraseña no son correctos.' },
        401
      )
    )
    const error = await createApiClient({ baseUrl: 'http://api.local', fetch })
      .login({ email: 'a', password: 'b' })
      .catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(ApiRequestError)
    expect(error).toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'El correo o la contraseña no son correctos.'
    })
  })

  it('un error sin JSON da un mensaje genérico', async () => {
    const fetch = vi.fn<typeof fetch>(async () => new Response('Bad gateway', { status: 502 }))
    await expect(createApiClient({ baseUrl: 'http://x', fetch }).library()).rejects.toThrow(
      'El servidor respondió con un error (502).'
    )
  })

  it('sin servidor: OFFLINE con un mensaje claro', async () => {
    const fetch = vi.fn<typeof fetch>(async () => {
      throw new TypeError('fetch failed')
    })
    await expect(createApiClient({ baseUrl: 'http://x', fetch }).library()).rejects.toMatchObject({
      status: 0,
      code: 'OFFLINE',
      message: OFFLINE_MESSAGE
    })
  })

  it('subir manda multipart con el nombre del archivo', async () => {
    const fetch = vi.fn<typeof fetch>(async () => json(SOUND, 201))
    await createApiClient({ baseUrl: 'http://x', fetch }).upload(
      'tok',
      'Saludo.wav',
      Buffer.from('RIFF')
    )
    const body = fetch.mock.calls[0][1]?.body as FormData
    const file = body.get('file') as File
    expect(file.name).toBe('Saludo.wav')
    expect(Buffer.from(await file.arrayBuffer()).toString()).toBe('RIFF')
  })

  it('bajar un audio regresa los bytes y el tipo', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () => new Response(Buffer.from('OggS'), { headers: { 'content-type': 'audio/ogg' } })
    )
    const file = await createApiClient({ baseUrl: 'http://x', fetch }).libraryAudio('123')
    expect(file).toEqual({ data: Buffer.from('OggS'), contentType: 'audio/ogg' })
    expect(fetch.mock.calls[0][0]).toBe('http://x/library/sounds/123/audio')
  })
})

describe('session-store', () => {
  const cipher: TokenCipher = {
    encrypt: (text) => Buffer.from(`cifrado:${text}`),
    decrypt: (data) => data.toString().replace(/^cifrado:/, '')
  }

  it('guarda y lee la sesión; el token va cifrado en el archivo', async () => {
    const file = join(dir, 'sub', 'sesion.json')
    const store = createSessionStore({ file, cipher })
    await store.save({ token: 'secreto', account: ACCOUNT })

    expect(await readFile(file, 'utf8')).not.toContain('"secreto"')
    expect(await store.load()).toEqual({ token: 'secreto', account: ACCOUNT })

    await store.clear()
    expect(await store.load()).toBeNull()
  })

  it('sin cifrado disponible guarda el token tal cual', async () => {
    const file = join(dir, 'sesion.json')
    const store = createSessionStore({ file, cipher: null })
    await store.save({ token: 'abc', account: ACCOUNT })
    expect(await store.load()).toEqual({ token: 'abc', account: ACCOUNT })
  })

  it('un archivo dañado o que no se puede descifrar no es una sesión', async () => {
    const file = join(dir, 'sesion.json')
    await writeFile(file, '{ no es json')
    expect(await createSessionStore({ file, cipher }).load()).toBeNull()

    await createSessionStore({ file, cipher }).save({ token: 't', account: ACCOUNT })
    const broken: TokenCipher = {
      ...cipher,
      decrypt: () => {
        throw new Error('otra máquina')
      }
    }
    expect(await createSessionStore({ file, cipher: broken }).load()).toBeNull()
    expect(await createSessionStore({ file, cipher: null }).load()).toBeNull()
  })
})

describe('sound-files', () => {
  it.each([
    ['audio/ogg', 'library', 'ogg'],
    ['audio/wav; charset=binary', 'mine', 'wav'],
    ['audio/mpeg', 'mine', 'mp3'],
    ['application/octet-stream', 'library', 'ogg'],
    ['application/octet-stream', 'mine', 'wav']
  ] as const)('%s (%s) → .%s', (type, source, extension) => {
    expect(extensionFor(type, source)).toBe(extension)
  })

  it('baja cada audio una vez, con su título como nombre, y lo puede olvidar', async () => {
    const download = vi.fn(async () => ({ data: Buffer.from('OggS'), contentType: 'audio/ogg' }))
    const files = createSoundFiles({ dir, download })

    const [first, second] = await Promise.all([
      files.localFile('library', '1001', 'Lluvia: suave?'),
      files.localFile('library', '1001', 'Lluvia: suave?')
    ])
    expect(first).toBe(join(dir, 'library-1001', 'Lluvia suave.ogg'))
    expect(second).toBe(first)
    expect(await files.localFile('library', '1001')).toBe(first)
    expect(download).toHaveBeenCalledTimes(1)
    expect(await readFile(first, 'utf8')).toBe('OggS')
    expect(await readdir(join(dir, 'library-1001'))).toEqual(['Lluvia suave.ogg'])

    await files.forget('library', '1001')
    expect(existsSync(first)).toBe(false)
  })

  it('si la descarga falla no queda nada y el siguiente intento vuelve a bajar', async () => {
    const download = vi
      .fn()
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue({ data: Buffer.from('RIFF'), contentType: 'audio/wav' })
    const files = createSoundFiles({ dir, download })

    await expect(files.localFile('mine', 'abc', 'Voz')).rejects.toThrow('sin red')
    expect(await files.localFile('mine', 'abc', 'Voz')).toBe(join(dir, 'mine-abc', 'Voz.wav'))
  })

  it('rechaza ids que podrían salir de la carpeta', async () => {
    const files = createSoundFiles({ dir, download: vi.fn() })
    expect(() => files.localFile('library', '../fuera')).toThrow('Ese sonido no existe.')
  })
})

describe('account-service', () => {
  function fakeClient(overrides: Partial<ApiClient> = {}): ApiClient {
    const session: Session = { token: 'tok-1', account: ACCOUNT }
    return {
      register: vi.fn(async () => session),
      login: vi.fn(async () => session),
      logout: vi.fn(async () => undefined),
      me: vi.fn(async () => ACCOUNT),
      rename: vi.fn(async (_token: string, name: string) => ({ ...ACCOUNT, name })),
      library: vi.fn(async () => ({ categories: [] })),
      search: vi.fn(async (query: string) => ({ query, page: 1, sounds: [], hasMore: false })),
      libraryAudio: vi.fn(async () => ({ data: Buffer.from('OggS'), contentType: 'audio/ogg' })),
      mySounds: vi.fn(async () => [SOUND]),
      upload: vi.fn(async () => SOUND),
      updateSound: vi.fn(async () => ({ ...SOUND, published: true })),
      deleteSound: vi.fn(async () => undefined),
      mySoundAudio: vi.fn(async () => ({ data: Buffer.from('RIFF'), contentType: 'audio/wav' })),
      ...overrides
    }
  }

  function service(
    client: ApiClient,
    onChange = vi.fn()
  ): { service: AccountService; file: string; onChange: typeof onChange } {
    const file = join(dir, 'sesion.json')
    return {
      file,
      onChange,
      service: createAccountService({
        client,
        store: createSessionStore({ file, cipher: null }),
        files: (download) => createSoundFiles({ dir: join(dir, 'sonidos'), download }),
        onChange,
        readAudio: async () => Buffer.from('RIFF')
      })
    }
  }

  it('iniciar sesión guarda la sesión; al volver a abrir la app sigue ahí', async () => {
    const client = fakeClient()
    const first = service(client).service
    expect((await first.login({ email: 'ana@ejemplo.com', password: 'x' })).account).toEqual(
      ACCOUNT
    )

    const second = service(client).service
    await second.init()
    expect(second.state().account).toEqual(ACCOUNT)
  })

  it('cerrar sesión la borra aunque el servidor no conteste', async () => {
    const client = fakeClient({
      logout: vi.fn(async () => {
        throw new ApiRequestError(0, 'OFFLINE', OFFLINE_MESSAGE)
      })
    })
    const { service: account, file } = service(client)
    await account.register({ name: 'Ana', email: 'a@e.com', password: 'secreto123' })

    expect(await account.logout()).toEqual({ account: null })
    expect(client.logout).toHaveBeenCalledWith('tok-1')
    expect(existsSync(file)).toBe(false)
  })

  it('al abrir, si el servidor dice que la sesión ya no sirve, la cierra y avisa', async () => {
    const client = fakeClient({
      me: vi.fn(async () => {
        throw new ApiRequestError(401, 'SESSION_EXPIRED', 'Tu sesión venció.')
      })
    })
    await service(fakeClient()).service.login({ email: 'a', password: 'b' })

    const { service: account, onChange } = service(client)
    await account.init()
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith({ account: null }))
    expect(account.state().account).toBeNull()
  })

  it('al abrir sin servidor conserva la sesión guardada', async () => {
    await service(fakeClient()).service.login({ email: 'a', password: 'b' })
    const client = fakeClient({
      me: vi.fn(async () => {
        throw new ApiRequestError(0, 'OFFLINE', OFFLINE_MESSAGE)
      })
    })
    const { service: account, onChange } = service(client)
    await account.init()
    await vi.waitFor(() => expect(client.me).toHaveBeenCalled())
    expect(account.state().account).toEqual(ACCOUNT)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('Tus audios sin sesión pide iniciarla y no llama al servidor', async () => {
    const client = fakeClient()
    const { service: account } = service(client)
    await expect(account.mine()).rejects.toThrow(LOGIN_REQUIRED)
    await expect(account.upload('C:\\a.wav')).rejects.toThrow(LOGIN_REQUIRED)
    expect(client.mySounds).not.toHaveBeenCalled()
  })

  it('un 401 en Tus audios cierra la sesión y avisa', async () => {
    const client = fakeClient({
      mySounds: vi.fn(async () => {
        throw new ApiRequestError(401, 'SESSION_EXPIRED', 'Tu sesión venció.')
      })
    })
    const { service: account, onChange } = service(client)
    await account.login({ email: 'a', password: 'b' })

    await expect(account.mine()).rejects.toThrow(SESSION_EXPIRED)
    expect(account.state().account).toBeNull()
    expect(onChange).toHaveBeenCalledWith({ account: null })
  })

  it('subir lee el archivo y lo manda con su nombre', async () => {
    const client = fakeClient()
    const { service: account } = service(client)
    await account.login({ email: 'a', password: 'b' })

    await account.upload('C:\\Audios\\Saludo.wav')
    expect(client.upload).toHaveBeenCalledWith('tok-1', 'Saludo.wav', Buffer.from('RIFF'))
  })

  it('la Biblioteca no pide sesión; sus audios se bajan sin token', async () => {
    const client = fakeClient()
    const { service: account } = service(client)

    await account.library()
    const path = await account.localFile('library', '1001', 'Lluvia')
    expect(path).toBe(join(dir, 'sonidos', 'library-1001', 'Lluvia.ogg'))
    expect(client.libraryAudio).toHaveBeenCalledWith('1001')
  })

  it('borrar uno de Tus audios borra también la copia local', async () => {
    const client = fakeClient()
    const { service: account } = service(client)
    await account.login({ email: 'a', password: 'b' })
    const path = await account.localFile('mine', SOUND.id, 'Saludo')
    expect(existsSync(path)).toBe(true)

    await account.remove(SOUND.id)
    expect(client.deleteSound).toHaveBeenCalledWith('tok-1', SOUND.id)
    expect(existsSync(path)).toBe(false)
  })

  it('cambiar el nombre actualiza la sesión guardada', async () => {
    const { service: account, file } = service(fakeClient())
    await account.login({ email: 'a', password: 'b' })
    expect((await account.rename('Ana María')).account?.name).toBe('Ana María')
    expect(JSON.parse(await readFile(file, 'utf8')).account.name).toBe('Ana María')
  })
})
