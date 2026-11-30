// Modelos que muestra la interfaz. Proyectos, papelera y configuración vienen
// del disco (etapa 2). La cuenta y los sonidos vienen del backend (etapa 9,
// shared/account.ts y data/sounds.ts).

import type { Settings } from '../../../shared/projects'

export type { Appearance, Settings } from '../../../shared/projects'

export interface ProjectSummary {
  id: string
  name: string
  durationSeconds: number
  modifiedAt: Date
  favorite: boolean
  /** Compartido con otras personas; llega con el backend (etapa 9). */
  shared: boolean
  /** Picos de la mezcla (0 – 1) para la miniatura; existen desde que se guardó una vez. */
  peaks?: number[]
}

export type TrashKind = 'project' | 'sound'

export interface TrashItem {
  id: string
  name: string
  kind: TrashKind
  durationSeconds: number
  deletedAt: Date
}

export interface AppData {
  projects: ProjectSummary[]
  trash: TrashItem[]
  trashRetentionDays: number
  settings: Settings
  /** Carpeta de guardado para mostrar, p. ej. "Documentos > SoundsGood". */
  saveFolderLabel: string
}
