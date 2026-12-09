// Cliente HTTP de la API de Sounds Good (backend/). Cada método es una ruta del
// contrato; los errores llegan como ApiRequestError con el mensaje del servidor.

import type {
  Account,
  ApiError,
  LibraryResponse,
  LibrarySearchResponse,
  LoginRequest,
  RegisterRequest,
  Session,
  UpdateUserSoundRequest,
  UserSound,
  UserSoundsResponse
} from '../../../../backend/src/contract'

export class ApiRequestError extends Error {
  /** Código HTTP, o 0 si no hubo respuesta. */
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
  }
}

export const OFFLINE_MESSAGE =
  'No se pudo conectar con el servidor de Sounds Good. Revisa que el backend esté corriendo.'

export interface DownloadedFile {
  data: Buffer
  contentType: string
}

interface RequestOptions {
  method?: string
  token?: string | null
  json?: unknown
  body?: FormData
}

export interface ApiClient {
  register(input: RegisterRequest): Promise<Session>
  login(input: LoginRequest): Promise<Session>
  logout(token: string): Promise<void>
  me(token: string): Promise<Account>
  rename(token: string, name: string): Promise<Account>
  library(): Promise<LibraryResponse>
  search(query: string, page?: number): Promise<LibrarySearchResponse>
  libraryAudio(id: string): Promise<DownloadedFile>
  mySounds(token: string): Promise<UserSound[]>
  upload(token: string, fileName: string, data: Buffer): Promise<UserSound>
  updateSound(token: string, id: string, changes: UpdateUserSoundRequest): Promise<UserSound>
  deleteSound(token: string, id: string): Promise<void>
  mySoundAudio(token: string, id: string): Promise<DownloadedFile>
}

export function createApiClient(options: {
  baseUrl: string
  fetch?: typeof globalThis.fetch
}): ApiClient {
  const fetchImpl = options.fetch ?? globalThis.fetch
  const baseUrl = options.baseUrl.replace(/\/+$/, '')

  async function send(path: string, request: RequestOptions = {}): Promise<Response> {
    const headers: Record<string, string> = {}
    if (request.token) headers.authorization = `Bearer ${request.token}`
    let body: string | FormData | undefined = request.body
    if (request.json !== undefined) {
      headers['content-type'] = 'application/json'
      body = JSON.stringify(request.json)
    }
    let response: Response
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method: request.method ?? 'GET',
        headers,
        body
      })
    } catch {
      throw new ApiRequestError(0, 'OFFLINE', OFFLINE_MESSAGE)
    }
    if (response.ok) return response

    let error: ApiError = {
      code: 'HTTP_ERROR',
      message: `El servidor respondió con un error (${response.status}).`
    }
    try {
      const parsed = (await response.json()) as Partial<ApiError>
      if (typeof parsed.message === 'string')
        error = { code: parsed.code ?? error.code, message: parsed.message }
    } catch {
      // Sin cuerpo JSON: se queda el mensaje genérico.
    }
    throw new ApiRequestError(response.status, error.code, error.message)
  }

  async function json<T>(path: string, request?: RequestOptions): Promise<T> {
    return (await (await send(path, request)).json()) as T
  }

  async function download(path: string, token?: string | null): Promise<DownloadedFile> {
    const response = await send(path, { token })
    return {
      data: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get('content-type') ?? 'application/octet-stream'
    }
  }

  return {
    register: (input: RegisterRequest) =>
      json<Session>('/auth/register', { method: 'POST', json: input }),
    login: (input: LoginRequest) => json<Session>('/auth/login', { method: 'POST', json: input }),
    logout: async (token: string) => {
      await send('/auth/logout', { method: 'POST', token })
    },
    me: (token: string) => json<Account>('/me', { token }),
    rename: (token: string, name: string) =>
      json<Account>('/me', { method: 'PATCH', token, json: { name } }),

    library: () => json<LibraryResponse>('/library'),
    search: (query: string, page = 1) =>
      json<LibrarySearchResponse>(
        `/library/search?${new URLSearchParams({ q: query, page: String(page) })}`
      ),
    libraryAudio: (id: string) => download(`/library/sounds/${encodeURIComponent(id)}/audio`),

    mySounds: async (token: string) =>
      (await json<UserSoundsResponse>('/me/sounds', { token })).sounds,
    upload: (token: string, fileName: string, data: Buffer) => {
      const form = new FormData()
      form.append('file', new Blob([new Uint8Array(data)]), fileName)
      return json<UserSound>('/me/sounds', { method: 'POST', token, body: form })
    },
    updateSound: (token: string, id: string, changes: UpdateUserSoundRequest) =>
      json<UserSound>(`/me/sounds/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        token,
        json: changes
      }),
    deleteSound: async (token: string, id: string) => {
      await send(`/me/sounds/${encodeURIComponent(id)}`, { method: 'DELETE', token })
    },
    mySoundAudio: (token: string, id: string) =>
      download(`/me/sounds/${encodeURIComponent(id)}/audio`, token)
  }
}
