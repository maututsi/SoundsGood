import { useEffect, useState } from 'react'

/** Resolución de los picos que se piden al motor: 100 por segundo a 48 kHz. */
export const PEAK_SAMPLES = 480

// Los picos de una fuente nunca cambian: se piden una vez y se reutilizan.
const cache = new Map<string, Promise<Float32Array>>()

export function clearPeaksCache(): void {
  cache.clear()
}

/** Picos de una fuente del proyecto, o null mientras llegan (o si fallan). */
export function usePeaks(projectId: string, sourceId: string): Float32Array | null {
  const key = `${projectId}:${sourceId}`
  const [loaded, setLoaded] = useState<{ key: string; peaks: Float32Array } | null>(null)

  useEffect(() => {
    let cancelled = false
    let request = cache.get(key)
    if (!request) {
      request = window.engine.getPeaks(projectId, sourceId, PEAK_SAMPLES)
      cache.set(key, request)
      request.catch(() => cache.delete(key))
    }
    request.then(
      (peaks) => {
        if (!cancelled) setLoaded({ key, peaks })
      },
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [key, projectId, sourceId])

  return loaded?.key === key ? loaded.peaks : null
}
