// La API: rutas de salud, cuentas, biblioteca y Tus audios.
//
// buildApp recibe sus dependencias ya creadas (base, almacenamiento, Freesound),
// así las pruebas pueden usar una base de prueba y respuestas grabadas de Freesound.

import multipart from '@fastify/multipart'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import type pg from 'pg'

import { createAccounts, type Accounts } from './auth/accounts.ts'
import type {
  Account,
  ApiError,
  LoginRequest,
  RegisterRequest,
  UpdateAccountRequest,
  UpdateUserSoundRequest,
  UserSoundsResponse
} from './contract.ts'
import { badRequest, HttpError, unauthorized } from './errors.ts'
import { createCatalog, type Catalog } from './library/catalog.ts'
import type { Freesound } from './library/freesound.ts'
import { createUserSounds } from './sounds/user-sounds.ts'
import type { ObjectStorage, StoredObject } from './storage/storage.ts'

export interface AppDeps {
  pool: pg.Pool
  storage: ObjectStorage
  freesound: Freesound
  /** Otra fuente para la Biblioteca (la local, cuando no hay clave de Freesound). */
  library?: Catalog
  maxUploadBytes?: number
  logger?: boolean
}

declare module 'fastify' {
  interface FastifyRequest {
    account: Account | null
    token: string | null
  }
}

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(header)
  return match ? match[1] : null
}

/** La cuenta del pedido, o 401 si no hay sesión. */
function requireAccount(request: FastifyRequest): Account {
  if (!request.account) throw unauthorized()
  return request.account
}

function sendAudio(reply: FastifyReply, audio: StoredObject, fileName?: string): FastifyReply {
  reply.header('Content-Type', audio.contentType)
  reply.header('Content-Length', String(audio.size))
  reply.header('Cache-Control', 'private, max-age=86400')
  if (fileName)
    reply.header(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`
    )
  return reply.send(audio.stream)
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const maxUploadBytes = deps.maxUploadBytes ?? 100 * 1024 * 1024
  const app = Fastify({ logger: deps.logger ?? false, bodyLimit: 1024 * 1024 })
  const accounts: Accounts = createAccounts(deps.pool)
  const catalog =
    deps.library ?? createCatalog({ freesound: deps.freesound, storage: deps.storage })
  const sounds = createUserSounds(deps.pool, deps.storage)

  await app.register(multipart, { limits: { fileSize: maxUploadBytes, files: 1, fields: 5 } })

  app.decorateRequest('account', null)
  app.decorateRequest('token', null)

  // Si llega un token, se resuelve la cuenta; las rutas privadas piden que exista.
  app.addHook('onRequest', async (request) => {
    const token = bearerToken(request)
    if (!token) return
    const account = await accounts.fromToken(token)
    if (!account)
      throw unauthorized('Tu sesión venció. Vuelve a iniciar sesión.', 'SESSION_EXPIRED')
    request.account = account
    request.token = token
  })

  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, request, reply) => {
    let status = 500
    let body: ApiError = { code: 'INTERNAL', message: 'Algo salió mal en el servidor.' }
    if (error instanceof HttpError) {
      status = error.statusCode
      body = { code: error.code, message: error.message }
    } else if (error.code === 'FST_REQ_FILE_TOO_LARGE') {
      status = 413
      body = {
        code: 'FILE_TOO_LARGE',
        message: `El archivo pesa más de ${Math.round(maxUploadBytes / 1024 / 1024)} MB.`
      }
    } else if (error.statusCode && error.statusCode < 500) {
      status = error.statusCode
      body = { code: error.code ?? 'BAD_REQUEST', message: 'El pedido no es válido.' }
    }
    if (status === 500) request.log.error(error)
    return reply.status(status).send(body)
  })

  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ code: 'NOT_FOUND', message: 'Esa ruta no existe.' } satisfies ApiError)
  )

  // ── Salud ──
  app.get('/health', async () => {
    await deps.pool.query('SELECT 1')
    return { status: 'ok' }
  })

  // ── Cuentas ──
  app.post<{ Body: Partial<RegisterRequest> }>('/auth/register', async (request, reply) => {
    reply.status(201)
    return accounts.register(request.body ?? {})
  })

  app.post<{ Body: Partial<LoginRequest> }>('/auth/login', async (request) =>
    accounts.login(request.body ?? {})
  )

  app.post('/auth/logout', async (request, reply) => {
    requireAccount(request)
    await accounts.logout(request.token!)
    return reply.status(204).send()
  })

  app.get('/me', async (request) => requireAccount(request))

  app.patch<{ Body: Partial<UpdateAccountRequest> }>('/me', async (request) =>
    accounts.rename(requireAccount(request).id, request.body?.name)
  )

  // ── Biblioteca (pública: no hace falta cuenta para escuchar) ──
  app.get('/library', async () => catalog.categories())

  app.get<{ Querystring: { q?: string; page?: string } }>('/library/search', async (request) =>
    catalog.search(request.query.q, request.query.page)
  )

  app.get<{ Params: { id: string } }>('/library/sounds/:id/audio', async (request, reply) =>
    sendAudio(reply, await catalog.audio(request.params.id))
  )

  // ── Tus audios ──
  app.get('/me/sounds', async (request): Promise<UserSoundsResponse> => ({
    sounds: await sounds.list(requireAccount(request).id)
  }))

  app.post('/me/sounds', async (request, reply) => {
    const account = requireAccount(request)
    if (!request.isMultipart()) throw badRequest('Manda el audio como multipart/form-data.')
    let file: { fileName: string; data: Buffer } | null = null
    let title: string | undefined
    for await (const part of request.parts()) {
      if (part.type === 'file' && part.fieldname === 'file') {
        file = { fileName: part.filename, data: await part.toBuffer() }
      } else if (part.type === 'field' && part.fieldname === 'title') {
        title = String(part.value)
      } else if (part.type === 'file') {
        await part.toBuffer()
      }
    }
    if (!file) throw badRequest('Falta el archivo de audio.', 'MISSING_FILE')
    reply.status(201)
    return sounds.upload(account.id, file, title)
  })

  app.patch<{ Params: { id: string }; Body: UpdateUserSoundRequest }>(
    '/me/sounds/:id',
    async (request) =>
      sounds.update(requireAccount(request).id, request.params.id, request.body ?? {})
  )

  app.delete<{ Params: { id: string } }>('/me/sounds/:id', async (request, reply) => {
    await sounds.remove(requireAccount(request).id, request.params.id)
    return reply.status(204).send()
  })

  app.get<{ Params: { id: string } }>('/me/sounds/:id/audio', async (request, reply) => {
    const audio = await sounds.audio(requireAccount(request).id, request.params.id)
    return sendAudio(reply, audio, audio.fileName)
  })

  return app
}
