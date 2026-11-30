// Modelos que muestra la interfaz. Proyectos, papelera y configuración vienen
// del disco (etapa 2); usuario y sonidos siguen siendo datos de ejemplo hasta
// que exista el backend (etapa 9).

import type { Settings } from '../../../shared/projects'

export type { Appearance, Settings } from '../../../shared/projects'

export interface User {
  name: string
}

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

export interface Sound {
  id: string
  title: string
  author?: string
  durationSeconds: number
}

export interface SoundCategory {
  id: string
  title: string
  sounds: Sound[]
}

export interface UserSounds {
  unpublished: Sound[]
  published: Sound[]
}

export interface AppData {
  user: User
  projects: ProjectSummary[]
  trash: TrashItem[]
  trashRetentionDays: number
  library: SoundCategory[]
  userSounds: UserSounds
  settings: Settings
  /** Carpeta de guardado para mostrar, p. ej. "Documentos > SoundsGood". */
  saveFolderLabel: string
}
