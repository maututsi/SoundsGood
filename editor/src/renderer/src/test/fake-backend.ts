// Cuenta y sonidos falsos para las pruebas del renderer: el mismo contrato que
// window.account y window.sounds, en memoria. Los datos son los textos de los
// mockups (Sonidos y Elegir sonidos).

import { vi } from 'vitest'

import type {
  Account,
  AccountBridge,
  AccountState,
  LibraryResponse,
  LibrarySound,
  SoundsBridge,
  UserSound
} from '../../../shared/account'

export const FAKE_ACCOUNT: Account = {
  id: 'cuenta-jason',
  name: 'Jason Duval',
  email: 'jason@ejemplo.com',
  createdAt: '2026-01-15T10:00:00.000Z'
}

/** Contraseña que acepta el login falso. */
export const FAKE_PASSWORD = 'secreto123'

function seconds(duration: string): number {
  const [minutes, rest] = duration.split(':').map(Number)
  return minutes * 60 + rest
}

let nextLibraryId = 1

function librarySound(title: string, duration: string, author: string): LibrarySound {
  const id = String(1000 + nextLibraryId++)
  return {
    id,
    title,
    author,
    durationSeconds: seconds(duration),
    license: nextLibraryId % 2 ? 'cc0' : 'cc-by',
    sourceUrl: `https://freesound.org/s/${id}/`
  }
}

export const FAKE_LIBRARY: LibraryResponse = {
  categories: [
    {
      id: 'trending',
      title: 'En tendencia',
      sounds: [
        librarySound('Ambientación', '2:05', 'Ernesto León'),
        librarySound('Yara yara phonk', '3:20', 'Emilianosauro'),
        librarySound('Goofy ahh sound', '0:07', 'keit'),
        librarySound('Jumper', '4:08', 'Waterflame'),
        librarySound('Lluvia suave', '5:12', 'Marina Solís'),
        librarySound('Aplausos', '0:09', 'Estudio Norte'),
        librarySound('Campanita', '0:03', 'keit'),
        librarySound('Suspenso', '1:40', 'Ernesto León')
      ]
    },
    {
      id: 'background',
      title: 'Música de fondo',
      sounds: [
        librarySound('Jazz sensual', '9:44', 'Gerardo Urban'),
        librarySound('Elevator Music', '8:36', 'Kevin McLeod'),
        librarySound('Cero supuestos', '0:59', 'Dream Team Software'),
        librarySound('On & on', '4:50', 'Cartoon & Jéja'),
        librarySound('Lo-fi para estudiar', '3:33', 'Marina Solís'),
        librarySound('Piano tranquilo', '2:48', 'Estudio Norte')
      ]
    },
    {
      id: 'effects',
      title: 'Efectos',
      sounds: [
        librarySound('Click', '0:01', 'Estudio Norte'),
        librarySound('Puerta', '0:02', 'Estudio Norte'),
        librarySound('Teléfono', '0:04', 'keit'),
        librarySound('Risas', '0:06', 'Emilianosauro')
      ]
    }
  ]
}

function userSound(id: string, title: string, duration: string, published = false): UserSound {
  return {
    id,
    title,
    durationSeconds: seconds(duration),
    fileName: `${title}.wav`,
    sizeBytes: 1000,
    published,
    createdAt: '2026-09-01T10:00:00.000Z',
    publishedAt: published ? '2026-09-02T10:00:00.000Z' : null,
    author: FAKE_ACCOUNT.name
  }
}

export function fakeMySounds(): UserSound[] {
  return [
    userSound('u1', 'One vs All', '1:23'),
    userSound('u2', 'Intro nueva', '0:21'),
    userSound('u3', 'Proyectadas', '0:17'),
    userSound('u4', 'Click', '0:02'),
    userSound('u5', 'Cierre del episodio', '0:35'),
    userSound('u6', 'Intro del podcast', '0:18', true)
  ]
}

/** Ruta local que "baja" el proceso principal falso. */
export function fakeLocalPath(source: string, id: string, title?: string): string {
  return `C:\\Descargas\\${source}-${id}\\${title ?? id}.ogg`
}

export interface FakeBackendOptions {
  /** Cuenta con sesión iniciada al abrir la app (null = sin sesión). */
  account?: Account | null
  /** Biblioteca o el error que da (p. ej. sin servidor). */
  library?: LibraryResponse | Error
  /** Tus audios iniciales. */
  mySounds?: UserSound[]
  /** Archivos que "elige" el usuario al subir con el diálogo (vacío = cancela). */
  chosenUploads?: string[]
}

export interface FakeBackend {
  account: AccountBridge & { expire: () => void }
  sounds: SoundsBridge & { stored: () => UserSound[] }
}

export function createFakeBackend(options: FakeBackendOptions = {}): FakeBackend {
  let current: Account | null = options.account === undefined ? FAKE_ACCOUNT : options.account
  const listeners = new Set<(state: AccountState) => void>()
  const accounts = new Map<string, Account>([[FAKE_ACCOUNT.email, FAKE_ACCOUNT]])
  let mine = options.mySounds ?? fakeMySounds()
  let uploads = 0

  const state = (): AccountState => ({ account: current })
  const requireAccount = (): void => {
    if (!current) throw new Error('Inicia sesión en Mi cuenta para usar Tus audios.')
  }

  const account: FakeBackend['account'] = {
    get: vi.fn(async () => state()),
    register: vi.fn(async (input) => {
      if (accounts.has(input.email.toLowerCase()))
        throw new Error(
          "Error invoking remote method 'account:register': Error: Ya hay una cuenta con ese correo."
        )
      if (input.password.length < 8)
        throw new Error('La contraseña debe tener al menos 8 caracteres.')
      current = {
        id: `cuenta-${accounts.size + 1}`,
        name: input.name.trim(),
        email: input.email,
        createdAt: '2026-09-09T12:00:00.000Z'
      }
      accounts.set(input.email.toLowerCase(), current)
      return state()
    }),
    login: vi.fn(async (input) => {
      const found = accounts.get(input.email.trim().toLowerCase())
      if (!found || input.password !== FAKE_PASSWORD)
        throw new Error('El correo o la contraseña no son correctos.')
      current = found
      return state()
    }),
    logout: vi.fn(async () => {
      current = null
      return state()
    }),
    rename: vi.fn(async (name) => {
      requireAccount()
      if (!name.trim()) throw new Error('Escribe tu nombre.')
      current = { ...current!, name: name.trim() }
      return state()
    }),
    onChange: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    /** Simula que el servidor dio la sesión por vencida. */
    expire: () => {
      current = null
      for (const listener of listeners) listener(state())
    }
  }

  const upload = (path: string): UserSound => {
    uploads++
    const fileName = path.split(/[\\/]/).at(-1) ?? path
    const sound: UserSound = {
      id: `subido-${uploads}`,
      title: fileName.replace(/\.[^.]+$/, ''),
      durationSeconds: 3,
      fileName,
      sizeBytes: 2000,
      published: false,
      createdAt: '2026-09-09T12:00:00.000Z',
      publishedAt: null,
      author: current?.name ?? ''
    }
    mine = [sound, ...mine]
    return sound
  }

  const sounds: FakeBackend['sounds'] = {
    library: vi.fn(async () => {
      if (options.library instanceof Error) throw options.library
      return options.library ?? FAKE_LIBRARY
    }),
    search: vi.fn(async (query: string) => {
      const text = query.toLocaleLowerCase('es-MX')
      const all = (
        options.library instanceof Error ? FAKE_LIBRARY : (options.library ?? FAKE_LIBRARY)
      ).categories.flatMap((category) => category.sounds)
      return {
        query,
        page: 1,
        hasMore: false,
        sounds: all.filter((sound) => sound.title.toLocaleLowerCase('es-MX').includes(text))
      }
    }),
    mine: vi.fn(async () => {
      requireAccount()
      return mine
    }),
    upload: vi.fn(async (path: string) => {
      requireAccount()
      return upload(path)
    }),
    chooseAndUpload: vi.fn(async () => {
      requireAccount()
      const chosen = options.chosenUploads ?? []
      return chosen.length === 0 ? null : chosen.map(upload)
    }),
    setPublished: vi.fn(async (id: string, published: boolean) => {
      requireAccount()
      mine = mine.map((sound) =>
        sound.id === id
          ? {
              ...sound,
              published,
              publishedAt: published ? '2026-09-09T12:00:00.000Z' : null
            }
          : sound
      )
      return mine.find((sound) => sound.id === id)!
    }),
    rename: vi.fn(async (id: string, title: string) => {
      mine = mine.map((sound) => (sound.id === id ? { ...sound, title } : sound))
      return mine.find((sound) => sound.id === id)!
    }),
    remove: vi.fn(async (id: string) => {
      requireAccount()
      mine = mine.filter((sound) => sound.id !== id)
    }),
    localFile: vi.fn(async (source, id, title) => fakeLocalPath(source, id, title)),
    stored: () => mine
  }

  return { account, sounds }
}
