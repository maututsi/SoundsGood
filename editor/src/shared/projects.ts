// Tipos y canales de IPC de proyectos, papelera y configuración, compartidos
// entre el proceso principal, el preload y el renderer. Las fechas viajan como
// texto ISO 8601 para que el contrato sea JSON puro.

/** Contenido de meta.json dentro de cada carpeta Nombre.sgproj/. */
export interface ProjectMeta {
  formatVersion: 1
  id: string
  name: string
  createdAt: string
  modifiedAt: string
  favorite: boolean
  /** Duración de la mezcla; la actualiza el editor desde la etapa 6. */
  durationSeconds: number
  /** Picos de la mezcla (0 – 1) para la miniatura; se calculan al guardar. */
  peaks?: number[]
  /** Fecha en que se mandó a la papelera. Solo existe en proyectos dentro de .trash/. */
  trashedAt?: string
}

export interface TrashEntry {
  id: string
  name: string
  kind: 'project'
  durationSeconds: number
  deletedAt: string
}

/** Días que se conservan los elementos de la papelera. */
export const TRASH_RETENTION_DAYS = 30

export type Appearance = 'light' | 'dark' | 'auto'

/** Idiomas de la interfaz (D6: español e inglés). */
export const LANGUAGES = ['es-MX', 'en'] as const
export type Language = (typeof LANGUAGES)[number]

export interface Settings {
  language: Language
  appearance: Appearance
  /** Ruta absoluta de la carpeta donde se guardan los proyectos. */
  saveFolder: string
  autosave: boolean
  tooltips: boolean
  /** Salida de audio elegida ('' = la predeterminada de Windows). */
  outputDevice: string
  /** Micrófono elegido ('' = el predeterminado de Windows). */
  inputDevice: string
}

export interface SettingsState {
  settings: Settings
  /** Ruta para mostrar, p. ej. "Documentos > SoundsGood". */
  saveFolderLabel: string
}

export type SettingsUpdate = Partial<Omit<Settings, 'saveFolder'>>

export const PROJECTS_CHANNELS = {
  list: 'projects:list',
  create: 'projects:create',
  rename: 'projects:rename',
  setFavorite: 'projects:set-favorite',
  moveToTrash: 'projects:move-to-trash',
  listTrash: 'trash:list',
  restore: 'trash:restore',
  deleteForever: 'trash:delete-forever',
  emptyTrash: 'trash:empty'
} as const

export const SETTINGS_CHANNELS = {
  get: 'settings:get',
  update: 'settings:update',
  chooseSaveFolder: 'settings:choose-save-folder'
} as const

/** API que el preload expone en `window.projects`. */
export interface ProjectsBridge {
  list(): Promise<ProjectMeta[]>
  create(): Promise<ProjectMeta>
  rename(id: string, name: string): Promise<ProjectMeta>
  setFavorite(id: string, favorite: boolean): Promise<ProjectMeta>
  moveToTrash(id: string): Promise<void>
  listTrash(): Promise<TrashEntry[]>
  restore(id: string): Promise<ProjectMeta>
  deleteForever(id: string): Promise<void>
  emptyTrash(): Promise<void>
}

/** API que el preload expone en `window.settings`. */
export interface SettingsBridge {
  get(): Promise<SettingsState>
  update(changes: SettingsUpdate): Promise<SettingsState>
  /** Abre el diálogo para elegir carpeta. Regresa null si se canceló. */
  chooseSaveFolder(): Promise<SettingsState | null>
}

const DAY_MS = 24 * 60 * 60 * 1000

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/**
 * Días que le quedan a un elemento en la papelera, contados por días de
 * calendario (mínimo 0). Lo usan la pantalla y la purga automática, así que
 * lo que se ve siempre coincide con lo que se borra.
 */
export function daysUntilPurge(
  deletedAt: Date,
  retentionDays: number = TRASH_RETENTION_DAYS,
  now: Date = new Date()
): number {
  const elapsedDays = Math.round((startOfDay(now) - startOfDay(deletedAt)) / DAY_MS)
  return Math.max(0, retentionDays - elapsedDays)
}
