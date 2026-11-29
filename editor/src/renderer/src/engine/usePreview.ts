import { useCallback, useEffect, useState } from 'react'

import type { PreviewState } from '../../../shared/engine'
import { errorMessage } from '../data/backend'

export interface Preview {
  /** Lo que está cargado en la vista previa (un id elegido por quien la usa), o null. */
  current: string | null
  /** Estado del motor de lo que está cargado (null si nada). */
  state: PreviewState | null
  error: string | null
  /** true si `key` es lo que está sonando. */
  isPlaying: (key: string) => boolean
  /**
   * Si `key` ya está cargado, alterna entre reproducir y pausar; si no, lo
   * carga con `load` (que también empieza a reproducirlo).
   */
  toggle: (key: string, load: () => Promise<PreviewState>) => void
  /** Carga `key` y lo reproduce desde el inicio. */
  load: (key: string, load: () => Promise<PreviewState>) => Promise<void>
  seek: (seconds: number) => void
  stop: () => void
}

/**
 * La vista previa del motor (una sola para toda la app). Al desmontar el
 * componente que la usa, se detiene.
 */
export function usePreview(): Preview {
  const [current, setCurrent] = useState<string | null>(null)
  const [state, setState] = useState<PreviewState | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const stopListening = window.engine.onPreview((next) => setState(next))
    return () => {
      stopListening()
      void window.engine.previewStop().catch(() => undefined)
    }
  }, [])

  const apply = useCallback((promise: Promise<PreviewState>) => {
    promise.then(setState, (cause) => setError(errorMessage(cause)))
  }, [])

  const load = useCallback(async (key: string, loader: () => Promise<PreviewState>) => {
    setCurrent(key)
    setError(null)
    try {
      setState(await loader())
    } catch (cause) {
      setCurrent(null)
      setState(null)
      setError(errorMessage(cause))
    }
  }, [])

  const toggle = useCallback(
    (key: string, loader: () => Promise<PreviewState>) => {
      if (current === key && state && state.length > 0) {
        apply(state.playing ? window.engine.previewPause() : window.engine.previewPlay())
      } else {
        void load(key, loader)
      }
    },
    [apply, current, load, state]
  )

  const seek = useCallback((seconds: number) => apply(window.engine.previewSeek(seconds)), [apply])

  const stop = useCallback(() => {
    setCurrent(null)
    apply(window.engine.previewStop())
  }, [apply])

  return {
    current,
    state: current === null ? null : state,
    error,
    isPlaying: (key) => current === key && state?.playing === true,
    toggle,
    load,
    seek,
    stop
  }
}
