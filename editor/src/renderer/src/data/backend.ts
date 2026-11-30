// De dónde salen los proyectos, la papelera y la configuración. La app usa el
// backend de IPC (disco, a través del proceso principal); las pruebas usan uno
// en memoria con el mismo comportamiento.

import type {
  ProjectMeta,
  SettingsState,
  SettingsUpdate,
  TrashEntry
} from '../../../shared/projects'
import type { ProjectSummary, TrashItem } from './types'

export interface DataBackend {
  listProjects(): Promise<ProjectSummary[]>
  createProject(): Promise<ProjectSummary>
  renameProject(id: string, name: string): Promise<ProjectSummary>
  setFavorite(id: string, favorite: boolean): Promise<ProjectSummary>
  moveToTrash(id: string): Promise<void>
  listTrash(): Promise<TrashItem[]>
  restoreFromTrash(id: string): Promise<ProjectSummary>
  deleteForever(id: string): Promise<void>
  emptyTrash(): Promise<void>
  getSettings(): Promise<SettingsState>
  updateSettings(changes: SettingsUpdate): Promise<SettingsState>
  /** Regresa null si el usuario canceló el diálogo. */
  chooseSaveFolder(): Promise<SettingsState | null>
}

export function toProjectSummary(meta: ProjectMeta): ProjectSummary {
  return {
    id: meta.id,
    name: meta.name,
    durationSeconds: meta.durationSeconds,
    modifiedAt: new Date(meta.modifiedAt),
    favorite: meta.favorite,
    shared: false,
    ...(meta.peaks ? { peaks: meta.peaks } : {})
  }
}

export function toTrashItem(entry: TrashEntry): TrashItem {
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    durationSeconds: entry.durationSeconds,
    deletedAt: new Date(entry.deletedAt)
  }
}

/**
 * Quita el prefijo que agrega Electron a los errores del proceso principal:
 * "Error invoking remote method 'x': Error: mensaje" → "mensaje".
 */
export function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '')
}

/** Ejecuta la llamada y, si falla, lanza un Error con el mensaje limpio. */
async function call<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (error) {
    throw new Error(errorMessage(error))
  }
}

export function createIpcBackend(): DataBackend {
  return {
    listProjects: async () => (await call(window.projects.list())).map(toProjectSummary),
    createProject: async () => toProjectSummary(await call(window.projects.create())),
    renameProject: async (id, name) =>
      toProjectSummary(await call(window.projects.rename(id, name))),
    setFavorite: async (id, favorite) =>
      toProjectSummary(await call(window.projects.setFavorite(id, favorite))),
    moveToTrash: (id) => call(window.projects.moveToTrash(id)),
    listTrash: async () => (await call(window.projects.listTrash())).map(toTrashItem),
    restoreFromTrash: async (id) => toProjectSummary(await call(window.projects.restore(id))),
    deleteForever: (id) => call(window.projects.deleteForever(id)),
    emptyTrash: () => call(window.projects.emptyTrash()),
    getSettings: () => call(window.settings.get()),
    updateSettings: (changes) => call(window.settings.update(changes)),
    chooseSaveFolder: () => call(window.settings.chooseSaveFolder())
  }
}
