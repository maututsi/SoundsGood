// Sonidos del backend para las pantallas: la Biblioteca (Freesound), la
// búsqueda y Tus audios. Hablan con `window.sounds` (proceso principal).

import { useCallback, useEffect, useState } from 'react'

import type { LibraryLicense, LibrarySound, SoundSource, UserSound } from '../../../shared/account'
import { errorMessage } from './backend'

/** Un sonido en una lista, venga de donde venga. */
export interface SoundItem {
  /** Único entre fuentes: "library:1234" o "mine:<uuid>". */
  key: string
  source: SoundSource
  id: string
  title: string
  author?: string
  durationSeconds: number
  /** Solo los de la Biblioteca. */
  license?: LibraryLicense
  sourceUrl?: string
  /** Solo Tus audios. */
  published?: boolean
}

export interface SoundGroup {
  id: string
  title: string
  sounds: SoundItem[]
}

export function fromLibrary(sound: LibrarySound): SoundItem {
  return {
    key: `library:${sound.id}`,
    source: 'library',
    id: sound.id,
    title: sound.title,
    author: sound.author,
    durationSeconds: sound.durationSeconds,
    license: sound.license,
    sourceUrl: sound.sourceUrl
  }
}

export function fromUserSound(sound: UserSound): SoundItem {
  return {
    key: `mine:${sound.id}`,
    source: 'mine',
    id: sound.id,
    title: sound.title,
    author: sound.author,
    durationSeconds: sound.durationSeconds,
    published: sound.published
  }
}

/** Espera tras la última tecla antes de buscar en Freesound. */
export const SEARCH_DELAY_MS = 350

interface Loaded<T> {
  data: T | null
  error: string | null
}

/** Las categorías de la Biblioteca. */
export function useLibrary(): Loaded<SoundGroup[]> & { reload: () => void } {
  const [state, setState] = useState<Loaded<SoundGroup[]>>({ data: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    window.sounds.library().then(
      (response) => {
        if (cancelled) return
        setState({
          data: response.categories.map((category) => ({
            id: category.id,
            title: category.title,
            sounds: category.sounds.map(fromLibrary)
          })),
          error: null
        })
      },
      (cause) => !cancelled && setState({ data: null, error: errorMessage(cause) })
    )
    return () => {
      cancelled = true
    }
  }, [attempt])

  const reload = useCallback(() => {
    setState({ data: null, error: null })
    setAttempt((value) => value + 1)
  }, [])

  return { ...state, reload }
}

/** Búsqueda en la Biblioteca; null mientras no hay texto o no llega la respuesta. */
export function useLibrarySearch(query: string): Loaded<SoundItem[]> & { pending: boolean } {
  const text = query.trim()
  const [result, setResult] = useState<Loaded<SoundItem[]> & { query: string }>({
    data: null,
    error: null,
    query: ''
  })

  useEffect(() => {
    if (!text) return
    let cancelled = false
    const timer = setTimeout(() => {
      window.sounds.search(text).then(
        (response) =>
          !cancelled &&
          setResult({ data: response.sounds.map(fromLibrary), error: null, query: text }),
        (cause) => !cancelled && setResult({ data: null, error: errorMessage(cause), query: text })
      )
    }, SEARCH_DELAY_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [text])

  if (!text || result.query !== text) return { data: null, error: null, pending: text !== '' }
  return { data: result.data, error: result.error, pending: false }
}

export interface MySounds extends Loaded<UserSound[]> {
  /** Mensaje del último cambio que falló (subir, publicar, borrar). */
  actionError: string | null
  uploading: boolean
  reload: () => void
  /** Sube archivos (rutas en disco). */
  upload: (paths: string[]) => Promise<void>
  /** Abre el diálogo del sistema y sube lo que se elija. */
  chooseAndUpload: () => Promise<void>
  setPublished: (id: string, published: boolean) => Promise<void>
  remove: (id: string) => Promise<void>
}

/** Tus audios de la cuenta `accountId`. Sin sesión (null) no pide nada. */
export function useMySounds(accountId: string | null): MySounds {
  // `owner`: de qué cuenta son los datos (al cambiar de cuenta no se muestran los de la anterior).
  const [state, setState] = useState<Loaded<UserSound[]> & { owner: string | null }>({
    data: null,
    error: null,
    owner: null
  })
  const [actionError, setActionError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!accountId) return
    let cancelled = false
    window.sounds.mine().then(
      (sounds) => !cancelled && setState({ data: sounds, error: null, owner: accountId }),
      (cause) =>
        !cancelled && setState({ data: null, error: errorMessage(cause), owner: accountId })
    )
    return () => {
      cancelled = true
    }
  }, [accountId, attempt])

  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  const replace = useCallback((sound: UserSound) => {
    setState((current) => ({
      ...current,
      data: current.data?.map((item) => (item.id === sound.id ? sound : item)) ?? null
    }))
  }, [])

  const addNew = useCallback((sounds: UserSound[]) => {
    setState((current) => ({
      ...current,
      data: [...[...sounds].reverse(), ...(current.data ?? [])]
    }))
  }, [])

  const upload = useCallback(
    async (paths: string[]) => {
      setActionError(null)
      setUploading(true)
      try {
        for (const path of paths) addNew([await window.sounds.upload(path)])
      } catch (cause) {
        setActionError(errorMessage(cause))
      } finally {
        setUploading(false)
      }
    },
    [addNew]
  )

  const chooseAndUpload = useCallback(async () => {
    setActionError(null)
    setUploading(true)
    try {
      const sounds = await window.sounds.chooseAndUpload()
      if (sounds) addNew(sounds)
    } catch (cause) {
      setActionError(errorMessage(cause))
    } finally {
      setUploading(false)
    }
  }, [addNew])

  const setPublished = useCallback(
    async (id: string, published: boolean) => {
      setActionError(null)
      try {
        replace(await window.sounds.setPublished(id, published))
      } catch (cause) {
        setActionError(errorMessage(cause))
      }
    },
    [replace]
  )

  const remove = useCallback(async (id: string) => {
    setActionError(null)
    try {
      await window.sounds.remove(id)
      setState((current) => ({
        ...current,
        data: current.data?.filter((item) => item.id !== id) ?? null
      }))
    } catch (cause) {
      setActionError(errorMessage(cause))
    }
  }, [])

  return {
    ...(accountId && state.owner === accountId
      ? { data: state.data, error: state.error }
      : { data: null, error: null }),
    actionError,
    uploading,
    reload,
    upload,
    chooseAndUpload,
    setPublished,
    remove
  }
}
