// Utilidades de las pruebas: la app con la base de prueba, MinIO y un Freesound
// falso que responde con fixtures y anota cada pedido.

import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { FastifyInstance } from 'fastify'
import pg from 'pg'

import { buildApp } from '../src/app.ts'
import type { Session } from '../src/contract.ts'
import type { Catalog } from '../src/library/catalog.ts'
import { createFreesound, type Fetch } from '../src/library/freesound.ts'
import { createS3Storage, type ObjectStorage } from '../src/storage/storage.ts'
import { TEST_DATABASE_URL, TEST_STORAGE } from './env.ts'

export const FIXTURES = join(import.meta.dirname, 'fixtures')

export function fixtureJson<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as T
}

/** Bytes que pasan por una vista previa OGG (el backend no los decodifica). */
export const FAKE_OGG = Buffer.from('OggS vista previa de prueba', 'latin1')

/** WAV PCM de 16 bits, mono, con un tono; `seconds` de duración. */
export function makeWav(seconds: number, sampleRate = 8000): Buffer {
  const samples = Math.round(seconds * sampleRate)
  const data = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i++)
    data.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / sampleRate)), i * 2)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

export type FakeRoute = (url: URL) => Response | Promise<Response>

export type FakeFetch = Fetch & { calls: URL[] }

/** fetch falso: responde la ruta con el prefijo más largo que coincida. Anota todos los pedidos. */
export function fakeFetch(routes: Record<string, FakeRoute>): FakeFetch {
  const calls: URL[] = []
  const prefixes = Object.keys(routes).sort((a, b) => b.length - a.length)
  const fetch = (async (input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
    calls.push(url)
    const prefix = prefixes.find((key) => url.toString().startsWith(key))
    if (!prefix) return new Response('sin ruta', { status: 599 })
    return routes[prefix](url)
  }) as FakeFetch
  fetch.calls = calls
  return fetch
}

export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Freesound con la búsqueda del fixture, una ficha por sonido y sus vistas previas. */
export function freesoundRoutes(): Record<string, FakeRoute> {
  const search = fixtureJson<{ results: { id: number }[] }>('freesound-search.json')
  return {
    'https://freesound.org/apiv2/search/': () => json(search),
    'https://freesound.org/apiv2/sounds/': (url) => {
      const id = Number(url.pathname.split('/').filter(Boolean).at(-1))
      const sound = search.results.find((item) => item.id === id)
      return sound ? json(sound) : json({ detail: 'Not found.' }, 404)
    },
    'https://cdn.freesound.org/previews/': () =>
      new Response(FAKE_OGG, { headers: { 'Content-Type': 'audio/ogg' } })
  }
}

/** Guarda todo bajo un prefijo propio, para que cada prueba empiece con el bucket "vacío". */
function prefixedStorage(storage: ObjectStorage, prefix: string): ObjectStorage {
  return {
    ensureBucket: () => storage.ensureBucket(),
    put: (key, data, type) => storage.put(prefix + key, data, type),
    get: (key) => storage.get(prefix + key),
    remove: (key) => storage.remove(prefix + key)
  }
}

export interface TestContext {
  app: FastifyInstance
  pool: pg.Pool
  storage: ObjectStorage
  fetch: FakeFetch
  close: () => Promise<void>
}

export async function createTestApp(
  options: {
    apiKey?: string | null
    routes?: Record<string, FakeRoute>
    maxUploadBytes?: number
    library?: Catalog
  } = {}
): Promise<TestContext> {
  const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL })
  await pool.query('TRUNCATE users, sessions, user_sounds CASCADE')
  const storage = prefixedStorage(createS3Storage(TEST_STORAGE), `prueba-${randomUUID()}/`)
  const fetch = fakeFetch(options.routes ?? freesoundRoutes())
  const app = await buildApp({
    pool,
    storage,
    freesound: createFreesound({
      apiKey: options.apiKey === undefined ? 'clave-de-prueba' : options.apiKey,
      fetch
    }),
    library: options.library,
    maxUploadBytes: options.maxUploadBytes
  })
  return {
    app,
    pool,
    storage,
    fetch,
    close: async () => {
      await app.close()
      await pool.end()
    }
  }
}

let counter = 0

/** Registra una cuenta nueva y regresa su sesión. */
export async function registerUser(app: FastifyInstance, name = 'Ana López'): Promise<Session> {
  counter++
  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { name, email: `persona${counter}@ejemplo.com`, password: 'secreto123' }
  })
  if (response.statusCode !== 201) throw new Error(`El registro falló: ${response.body}`)
  return response.json<Session>()
}

export const auth = (session: Session): Record<string, string> => ({
  authorization: `Bearer ${session.token}`
})

/** Cuerpo multipart/form-data hecho a mano. */
export function multipart(
  fields: Record<string, string>,
  file?: { field?: string; name: string; data: Buffer }
): { payload: Buffer; headers: Record<string, string> } {
  const boundary = `----prueba${randomUUID()}`
  const parts: Buffer[] = []
  for (const [name, value] of Object.entries(fields))
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
      )
    )
  if (file)
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.field ?? 'file'}"; ` +
          `filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`
      ),
      file.data,
      Buffer.from('\r\n')
    )
  parts.push(Buffer.from(`--${boundary}--\r\n`))
  return {
    payload: Buffer.concat(parts),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` }
  }
}
