import { createContext, useContext } from 'react'

import type { AppData, Settings } from './types'

export interface AppDataActions {
  toggleFavorite: (projectId: string) => void
  /** Crea un proyecto vacío y regresa su id. */
  createProject: () => string
  restoreFromTrash: (itemId: string) => void
  deleteForever: (itemId: string) => void
  emptyTrash: () => void
  updateSettings: (changes: Partial<Settings>) => void
}

export type AppDataValue = AppData & AppDataActions

export const AppDataContext = createContext<AppDataValue | null>(null)

export function useAppData(): AppDataValue {
  const value = useContext(AppDataContext)
  if (!value) throw new Error('useAppData debe usarse dentro de <AppDataProvider>')
  return value
}
