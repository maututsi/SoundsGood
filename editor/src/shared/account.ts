// Cuenta y sonidos del backend (etapa 9), expuestos en `window.account` y
// `window.sounds`. El proceso principal habla con la API (backend/), guarda la
// sesión y baja los audios a una carpeta local para que el motor los lea.
//
// Los tipos de la API vienen del contrato del backend: si cambia, el typecheck
// del editor lo nota.

import type {
  Account,
  LibraryCategory,
  LibraryLicense,
  LibraryResponse,
  LibrarySearchResponse,
  LibrarySound,
  LoginRequest,
  RegisterRequest,
  Session,
  UserSound
} from '../../../backend/src/contract'

export type {
  Account,
  LibraryCategory,
  LibraryLicense,
  LibraryResponse,
  LibrarySearchResponse,
  LibrarySound,
  LoginRequest,
  RegisterRequest,
  Session,
  UserSound
}
export { PASSWORD_MIN_LENGTH, UPLOAD_EXTENSIONS } from '../../../backend/src/contract'

/** Dirección de la API si no se define SOUNDSGOOD_API_URL (la de docker-compose). */
export const DEFAULT_API_URL = 'http://localhost:3000'

export interface AccountState {
  /** null si no hay sesión iniciada. */
  account: Account | null
}

export const ACCOUNT_CHANNELS = {
  get: 'account:get',
  register: 'account:register',
  login: 'account:login',
  logout: 'account:logout',
  rename: 'account:rename',
  changed: 'account:changed'
} as const

export interface AccountBridge {
  get(): Promise<AccountState>
  register(input: RegisterRequest): Promise<AccountState>
  login(input: LoginRequest): Promise<AccountState>
  /** Cierra la sesión (aunque el servidor no conteste). */
  logout(): Promise<AccountState>
  rename(name: string): Promise<AccountState>
  /** Avisa cuando la sesión cambia sola (p. ej. venció). Regresa la función para dejar de escuchar. */
  onChange(listener: (state: AccountState) => void): () => void
}

/** De dónde sale un sonido: la Biblioteca (Freesound) o Tus audios. */
export type SoundSource = 'library' | 'mine'

export const SOUNDS_CHANNELS = {
  library: 'sounds:library',
  search: 'sounds:search',
  mine: 'sounds:mine',
  upload: 'sounds:upload',
  chooseAndUpload: 'sounds:choose-and-upload',
  setPublished: 'sounds:set-published',
  rename: 'sounds:rename',
  remove: 'sounds:remove',
  localFile: 'sounds:local-file'
} as const

export interface SoundsBridge {
  /** Las categorías de la Biblioteca. */
  library(): Promise<LibraryResponse>
  search(query: string, page?: number): Promise<LibrarySearchResponse>
  /** Tus audios (pide sesión), los más nuevos primero. */
  mine(): Promise<UserSound[]>
  /** Sube un audio de la computadora a Tus audios. */
  upload(path: string): Promise<UserSound>
  /** Abre el diálogo para elegir audios y los sube. null si se canceló. */
  chooseAndUpload(): Promise<UserSound[] | null>
  setPublished(id: string, published: boolean): Promise<UserSound>
  rename(id: string, title: string): Promise<UserSound>
  remove(id: string): Promise<void>
  /**
   * Ruta local del audio (lo baja la primera vez), para escucharlo o importarlo.
   * `title` da el nombre del archivo (y de la pista al importarlo).
   */
  localFile(source: SoundSource, id: string, title?: string): Promise<string>
}

/** "cc0" → "CC0", "cc-by" → "CC BY" (para dar crédito). */
export function licenseLabel(license: LibraryLicense): string {
  return license === 'cc0' ? 'CC0' : 'CC BY'
}
