import { createContext, useContext } from 'react'

/** Colores de los puntos de las pestañas, en el orden de los mockups. */
export const TAB_COLORS = ['pink', 'lilac', 'sky', 'mint', 'butter'] as const
export type TabColor = (typeof TAB_COLORS)[number]

export interface OpenTab {
  projectId: string
  color: TabColor
}

export interface OpenProjectsValue {
  tabs: OpenTab[]
  /** Abre el proyecto en una pestaña (si ya está abierto no hace nada). */
  openProject: (projectId: string) => void
  /**
   * Cierra la pestaña y regresa el id del proyecto vecino que debería quedar
   * activo (el de la derecha o, si no hay, el de la izquierda), o null si no quedan.
   */
  closeProject: (projectId: string) => string | null
}

export const OpenProjectsContext = createContext<OpenProjectsValue | null>(null)

export function useOpenProjects(): OpenProjectsValue {
  const value = useContext(OpenProjectsContext)
  if (!value) throw new Error('useOpenProjects debe usarse dentro de <OpenProjectsProvider>')
  return value
}
