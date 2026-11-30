// Servidor HTTP falso con el contrato de backend/src/contract.ts, para las
// pruebas de punta a punta. El CI de Windows no puede correr los contenedores
// de Linux del backend; el backend real se prueba en su propio job (Linux) con
// PostgreSQL y MinIO. Aquí se prueba que el editor habla bien con la API.

import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

import type {
  Account,
  LibraryResponse,
  LibrarySound,
  Session,
  UserSound
} from '../../backend/src/contract'

/** WAV mono de 16 bits a 22.05 kHz con un tono. */
export function toneWav(seconds: number, frequency = 660): Buffer {
  const rate = 22050
  const frames = Math.round(seconds * rate)
  const data = Buffer.alloc(frames * 2)
  for (let i = 0; i < frames; i++)
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * frequency * i) / rate) * 12000), i * 2)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

function librarySound(id: string, title: string, seconds: number, author: string): LibrarySound {
  return {
    id,
    title,
    author,
    durationSeconds: seconds,
    license: 'cc0',
    sourceUrl: `https://freesound.org/s/${id}/`
  }
}

export const E2E_LIBRARY: LibraryResponse = {
  categories: [
    {
      id: 'trending',
      title: 'En tendencia',
      sounds: [
        librarySound('501', 'Campanita', 1.5, 'keit'),
        librarySound('502', 'Aplausos', 1, 'Estudio Norte')
      ]
    },
    {
      id: 'background',
      title: 'Música de fondo',
      sounds: [librarySound('503', 'Piano tranquilo', 2, 'Marina Solís')]
    },
    {
      id: 'effects',
      title: 'Efectos',
      sounds: [librarySound('504', 'Click', 0.5, 'Estudio Norte')]
    }
  ]
}

interface StoredSound extends UserSound {
  ownerId: string
  data: Buffer
}

export interface FakeApi {
  url: string
  /** Pedidos recibidos ("GET /library", …). */
  requests: string[]
  sounds: () => StoredSound[]
  close: () => Promise<void>
}

function send(response: ServerResponse, status: number, body?: unknown): void {
  if (body === undefined) {
    response.writeHead(status).end()
    return
  }
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

async function readBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

function publicSound(sound: StoredSound): UserSound {
  const copy: Partial<StoredSound> = { ...sound }
  delete copy.ownerId
  delete copy.data
  return copy as UserSound
}

export async function startFakeApi(): Promise<FakeApi> {
  const accounts = new Map<string, Account & { password: string }>()
  const sessions = new Map<string, string>()
  let sounds: StoredSound[] = []
  const requests: string[] = []

  const server: Server = createServer((request, response) => {
    void handle(request, response).catch((error: Error) =>
      send(response, 500, { code: 'INTERNAL', message: error.message })
    )
  })

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://localhost')
    const method = request.method ?? 'GET'
    requests.push(`${method} ${url.pathname}`)
    const body = await readBody(request)
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1]
    const accountId = token ? sessions.get(token) : undefined
    const account = [...accounts.values()].find((item) => item.id === accountId)
    const json = (): Record<string, string> => JSON.parse(body.toString() || '{}')
    const session = (item: Account & { password: string }): Session => {
      const next = randomUUID()
      sessions.set(next, item.id)
      return {
        token: next,
        account: { id: item.id, name: item.name, email: item.email, createdAt: item.createdAt }
      }
    }
    const unauthorized = (): void =>
      send(response, 401, { code: 'UNAUTHORIZED', message: 'Inicia sesión para continuar.' })

    if (method === 'POST' && url.pathname === '/auth/register') {
      const { name, email, password } = json()
      if (accounts.has(email.toLowerCase()))
        return send(response, 409, {
          code: 'EMAIL_TAKEN',
          message: 'Ya hay una cuenta con ese correo.'
        })
      const item = {
        id: randomUUID(),
        name,
        email,
        password,
        createdAt: new Date().toISOString()
      }
      accounts.set(email.toLowerCase(), item)
      return send(response, 201, session(item))
    }
    if (method === 'POST' && url.pathname === '/auth/login') {
      const { email, password } = json()
      const item = accounts.get(email.trim().toLowerCase())
      if (!item || item.password !== password)
        return send(response, 401, {
          code: 'INVALID_CREDENTIALS',
          message: 'El correo o la contraseña no son correctos.'
        })
      return send(response, 200, session(item))
    }
    if (url.pathname === '/library' && method === 'GET') return send(response, 200, E2E_LIBRARY)
    if (url.pathname === '/library/search' && method === 'GET') {
      const query = (url.searchParams.get('q') ?? '').toLowerCase()
      const all = E2E_LIBRARY.categories.flatMap((category) => category.sounds)
      return send(response, 200, {
        query,
        page: 1,
        hasMore: false,
        sounds: all.filter((sound) => sound.title.toLowerCase().includes(query))
      })
    }
    const libraryAudio = /^\/library\/sounds\/(\d+)\/audio$/.exec(url.pathname)
    if (libraryAudio && method === 'GET') {
      const sound = E2E_LIBRARY.categories
        .flatMap((category) => category.sounds)
        .find((item) => item.id === libraryAudio[1])
      if (!sound) return send(response, 404, { code: 'NOT_FOUND', message: 'No existe.' })
      response.writeHead(200, { 'content-type': 'audio/wav' }).end(toneWav(sound.durationSeconds))
      return
    }

    // Lo que sigue pide sesión.
    if (!account) return unauthorized()

    if (url.pathname === '/auth/logout' && method === 'POST') {
      sessions.delete(token!)
      return send(response, 204)
    }
    if (url.pathname === '/me' && method === 'GET')
      return send(response, 200, session(account).account)
    if (url.pathname === '/me/sounds' && method === 'GET')
      return send(response, 200, {
        sounds: sounds.filter((sound) => sound.ownerId === account.id).map(publicSound)
      })
    if (url.pathname === '/me/sounds' && method === 'POST') {
      const form = await new Request('http://localhost/', {
        method: 'POST',
        headers: { 'content-type': request.headers['content-type'] ?? '' },
        body: new Uint8Array(body)
      }).formData()
      const file = form.get('file') as File
      const data = Buffer.from(await file.arrayBuffer())
      const sound: StoredSound = {
        id: randomUUID(),
        title: file.name.replace(/\.[^.]+$/, ''),
        durationSeconds: (data.length - 44) / (48000 * 4),
        fileName: file.name,
        sizeBytes: data.length,
        published: false,
        createdAt: new Date().toISOString(),
        publishedAt: null,
        author: account.name,
        ownerId: account.id,
        data
      }
      sounds = [sound, ...sounds]
      return send(response, 201, publicSound(sound))
    }
    const mine = /^\/me\/sounds\/([\w-]+)(\/audio)?$/.exec(url.pathname)
    const sound = mine && sounds.find((item) => item.id === mine[1] && item.ownerId === account.id)
    if (mine && !sound) return send(response, 404, { code: 'NOT_FOUND', message: 'No existe.' })
    if (sound && mine?.[2] && method === 'GET') {
      response.writeHead(200, { 'content-type': 'audio/wav' }).end(sound.data)
      return
    }
    if (sound && method === 'PATCH') {
      const changes = JSON.parse(body.toString()) as { published?: boolean; title?: string }
      if (changes.published !== undefined) {
        sound.published = changes.published
        sound.publishedAt = changes.published ? new Date().toISOString() : null
      }
      if (changes.title) sound.title = changes.title
      return send(response, 200, publicSound(sound))
    }
    if (sound && method === 'DELETE') {
      sounds = sounds.filter((item) => item !== sound)
      return send(response, 204)
    }
    send(response, 404, { code: 'NOT_FOUND', message: 'Esa ruta no existe.' })
  }

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    sounds: () => sounds,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  }
}
