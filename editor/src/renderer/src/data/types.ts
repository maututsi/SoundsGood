// Modelos que muestra la interfaz. En la etapa 1 vienen de datos de ejemplo;
// en la etapa 2 los proyectos y la papelera vendrán del disco, y en la etapa 9
// los sonidos y la cuenta del backend.

export interface User {
  name: string
}

export interface ProjectSummary {
  id: string
  name: string
  durationSeconds: number
  modifiedAt: Date
  favorite: boolean
  shared: boolean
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

export type Appearance = 'light' | 'dark' | 'auto'

export interface Settings {
  language: 'es-MX'
  appearance: Appearance
  saveFolder: string
  autosave: boolean
  tooltips: boolean
}

export interface AppData {
  user: User
  projects: ProjectSummary[]
  trash: TrashItem[]
  trashRetentionDays: number
  library: SoundCategory[]
  userSounds: UserSounds
  settings: Settings
}
