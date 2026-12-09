// Cuenta y sonidos del backend para el proceso principal: guarda la sesión,
// pide a la API lo que necesita la pantalla y baja los audios a disco.
//
// Si el servidor dice que la sesión ya no sirve (401), se cierra aquí mismo y se
// avisa a la ventana con onChange.

import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'

import type {
  AccountState,
  LibraryResponse,
  LibrarySearchResponse,
  LoginRequest,
  RegisterRequest,
  SoundSource,
  UserSound
} from '../../shared/account'
import { ApiRequestError, type ApiClient } from './api-client'
import type { SessionStore, StoredSession } from './session-store'
import type { SoundFiles } from './sound-files'

export const LOGIN_REQUIRED = 'Inicia sesión en Mi cuenta para usar Tus audios.'
export const SESSION_EXPIRED = 'Tu sesión venció. Vuelve a iniciar sesión en Mi cuenta.'

export interface AccountService {
  /**
   * Lee la sesión guardada. En segundo plano le pregunta al servidor si sigue
   * sirviendo (y avisa con onChange si cambió).
   */
  init(): Promise<void>
  state(): AccountState
  register(input: RegisterRequest): Promise<AccountState>
  login(input: LoginRequest): Promise<AccountState>
  logout(): Promise<AccountState>
  rename(name: string): Promise<AccountState>
  library(): Promise<LibraryResponse>
  search(query: string, page?: number): Promise<LibrarySearchResponse>
  mine(): Promise<UserSound[]>
  upload(path: string): Promise<UserSound>
  setPublished(id: string, published: boolean): Promise<UserSound>
  renameSound(id: string, title: string): Promise<UserSound>
  remove(id: string): Promise<void>
  localFile(source: SoundSource, id: string, title?: string): Promise<string>
  /** Descarga desde la API (lo usa SoundFiles). */
  download: (source: SoundSource, id: string) => ReturnType<ApiClient['libraryAudio']>
}

export function createAccountService(options: {
  client: ApiClient
  store: SessionStore
  /** Se crea con `download` de este servicio. */
  files: (download: AccountService['download']) => SoundFiles
  /** La sesión cambió sin que la ventana lo pidiera (venció). */
  onChange?: (state: AccountState) => void
  readAudio?: (path: string) => Promise<Buffer>
}): AccountService {
  const { client, store } = options
  const readAudio = options.readAudio ?? ((path: string) => readFile(path))
  let session: StoredSession | null = null

  const state = (): AccountState => ({ account: session?.account ?? null })

  async function setSession(next: StoredSession | null): Promise<AccountState> {
    session = next
    if (next) await store.save(next)
    else await store.clear()
    return state()
  }

  function requireToken(): string {
    if (!session) throw new Error(LOGIN_REQUIRED)
    return session.token
  }

  /** Corre una llamada con sesión; si el servidor ya no la reconoce, la cierra. */
  async function authed<T>(call: (token: string) => Promise<T>): Promise<T> {
    const token = requireToken()
    try {
      return await call(token)
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401 && session?.token === token) {
        await setSession(null)
        options.onChange?.(state())
        throw new Error(SESSION_EXPIRED)
      }
      throw error
    }
  }

  const download: AccountService['download'] = (source, id) =>
    source === 'library'
      ? client.libraryAudio(id)
      : authed((token) => client.mySoundAudio(token, id))

  const files = options.files(download)

  return {
    download,

    async init() {
      session = await store.load()
      if (!session) return
      // La revisión con el servidor no detiene el arranque de la app.
      const token = session.token
      void client.me(token).then(
        async (account) => {
          if (session?.token !== token) return
          await setSession({ token, account })
          options.onChange?.(state())
        },
        async (error) => {
          // Sin servidor se queda la sesión guardada; con 401 ya no sirve.
          if (
            error instanceof ApiRequestError &&
            error.status === 401 &&
            session?.token === token
          ) {
            await setSession(null)
            options.onChange?.(state())
          }
        }
      )
    },

    state,

    async register(input) {
      return setSession(await client.register(input))
    },

    async login(input) {
      return setSession(await client.login(input))
    },

    async logout() {
      const token = session?.token
      const result = await setSession(null)
      // El token se borra en el servidor si contesta; si no, vence solo.
      if (token) await client.logout(token).catch(() => undefined)
      return result
    },

    async rename(name) {
      const account = await authed((token) => client.rename(token, name))
      return session ? setSession({ token: session.token, account }) : state()
    },

    library: () => client.library(),
    search: (query, page) => client.search(query, page),

    mine: () => authed((token) => client.mySounds(token)),

    async upload(path) {
      requireToken()
      const data = await readAudio(path)
      return authed((token) => client.upload(token, basename(path), data))
    },

    setPublished: (id, published) =>
      authed((token) => client.updateSound(token, id, { published })),

    renameSound: (id, title) => authed((token) => client.updateSound(token, id, { title })),

    async remove(id) {
      await authed((token) => client.deleteSound(token, id))
      await files.forget('mine', id).catch(() => undefined)
    },

    localFile: (source, id, title) => files.localFile(source, id, title)
  }
}
