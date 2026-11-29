import { useEffect, useState, type ReactNode } from 'react'

import type { EngineStatus } from '../../../shared/engine'
import { EngineStatusContext } from './engine-status'

/** Consulta una vez si el motor de audio cargó y comparte el resultado con la app. */
export function EngineStatusProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [status, setStatus] = useState<EngineStatus | null>(null)

  useEffect(() => {
    let cancelled = false
    window.engine
      .getStatus()
      .then((result) => {
        if (!cancelled) setStatus(result)
      })
      .catch((error: unknown) => {
        if (!cancelled) setStatus({ available: false, error: String(error) })
      })
    return () => {
      cancelled = true
    }
  }, [])

  return <EngineStatusContext.Provider value={status}>{children}</EngineStatusContext.Provider>
}
