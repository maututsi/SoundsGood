import { createContext, useContext } from 'react'

import type { SettingsUpdate } from '../../../shared/projects'
import type { AppData } from './types'

export interface AppDataActions {
  toggleFavorite: (projectId: string) => void
  /** Crea un proyecto vacío en disco y regresa su id (null si falló). */
  createProject: () => Promise<string | null>
  /** Lanza un Error con un mensaje para mostrar si el nombre no sirve. */
  renameProject: (projectId: string, name: string) => Promise<void>
  moveToTrash: (projectId: string) => void
  restoreFromTrash: (itemId: string) => void
  deleteForever: (itemId: string) => void
  emptyTrash: () => void
  updateSettings: (changes: SettingsUpdate) => void
  chooseSaveFolder: () => Promise<void>
  /** Vuelve a leer proyectos y papelera del disco (p. ej. después de importar audio). */
  refreshProjects: () => Promise<void>
  /** Último error al guardar en disco, para mostrarlo en la app. */
  error: string | null
  dismissError: () => void
}

export type AppDataValue = AppData & AppDataActions

export const AppDataContext = createContext<AppDataValue | null>(null)

export function useAppData(): AppDataValue {
  const value = useContext(AppDataContext)
  if (!value) throw new Error('useAppData debe usarse dentro de <AppDataProvider>')
  return value
}
