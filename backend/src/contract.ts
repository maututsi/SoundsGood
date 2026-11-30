// Contrato de la API: lo que manda y recibe cada ruta. El editor importa estos
// tipos (solo tipos) para hablar con el backend, así que un cambio aquí se nota
// en los dos lados al correr el typecheck.
//
// Todas las rutas regresan JSON, salvo las de audio (regresan el archivo).
// Los errores tienen la forma ApiError y un mensaje en español para mostrar.

export interface ApiError {
  /** Código para el programa, p. ej. "INVALID_CREDENTIALS". */
  code: string
  /** Mensaje para mostrarle al usuario. */
  message: string
}

// ── Cuentas ──────────────────────────────────────────────────────────────────

export interface Account {
  id: string
  name: string
  email: string
  /** ISO 8601. */
  createdAt: string
}

/** POST /auth/register */
export interface RegisterRequest {
  name: string
  email: string
  password: string
}

/** POST /auth/login */
export interface LoginRequest {
  email: string
  password: string
}

/** Respuesta de registro e inicio de sesión. El token va en `Authorization: Bearer <token>`. */
export interface Session {
  token: string
  account: Account
}

/** PATCH /me */
export interface UpdateAccountRequest {
  name: string
}

export const PASSWORD_MIN_LENGTH = 8

// ── Biblioteca (Freesound) ───────────────────────────────────────────────────

/** Licencias que se aceptan: solo las que dejan usar el audio libremente. */
export type LibraryLicense = 'cc0' | 'cc-by'

export interface LibrarySound {
  /** Id de Freesound (como texto). */
  id: string
  title: string
  /** Usuario de Freesound que lo subió (CC-BY pide darle crédito). */
  author: string
  durationSeconds: number
  license: LibraryLicense
  /** Página del sonido en Freesound. */
  sourceUrl: string
}

export interface LibraryCategory {
  id: string
  title: string
  sounds: LibrarySound[]
}

/** GET /library */
export interface LibraryResponse {
  categories: LibraryCategory[]
}

/** GET /library/search?q=…&page=… */
export interface LibrarySearchResponse {
  query: string
  page: number
  sounds: LibrarySound[]
  hasMore: boolean
}

// GET /library/sounds/:id/audio → la vista previa OGG (~192 kbps) del sonido.

// ── Tus audios ───────────────────────────────────────────────────────────────

export interface UserSound {
  id: string
  title: string
  durationSeconds: number
  /** Nombre del archivo que se subió. */
  fileName: string
  sizeBytes: number
  published: boolean
  /** ISO 8601. */
  createdAt: string
  /** ISO 8601, o null si no está publicado. */
  publishedAt: string | null
  /** Nombre de quien lo subió. */
  author: string
}

/** GET /me/sounds (los más nuevos primero). */
export interface UserSoundsResponse {
  sounds: UserSound[]
}

// POST /me/sounds (multipart): campo "file" con el audio y "title" opcional.
// Regresa el UserSound creado.

/** PATCH /me/sounds/:id */
export interface UpdateUserSoundRequest {
  title?: string
  published?: boolean
}

// DELETE /me/sounds/:id → 204.
// GET /me/sounds/:id/audio → el archivo tal como se subió.

/** Extensiones de audio que se pueden subir (las que el motor sabe leer). */
export const UPLOAD_EXTENSIONS = ['wav', 'flac', 'ogg', 'mp3', 'aif', 'aiff']
