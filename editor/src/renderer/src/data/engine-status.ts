import { createContext, useContext } from 'react'

import type { EngineStatus } from '../../../shared/engine'

/** null mientras se consulta al proceso principal. */
export const EngineStatusContext = createContext<EngineStatus | null>(null)

export function useEngineStatus(): EngineStatus | null {
  return useContext(EngineStatusContext)
}
