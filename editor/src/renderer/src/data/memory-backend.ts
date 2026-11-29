// Backend en memoria con el mismo comportamiento que el de disco. Lo usan las
// pruebas del renderer para no depender de Electron.

import type { SettingsState } from '../../../shared/projects'
import type { DataBackend } from './backend'
import type { ProjectSummary, TrashItem } from './types'

export interface MemoryBackendData {
  projects: ProjectSummary[]
  trash: TrashItem[]
  settingsState: SettingsState
  /** Carpeta que "elige" el usuario en chooseSaveFolder (null = cancela). */
  nextSaveFolder?: string | null
  now?: () => Date
}

const DEFAULT_NAME = 'Proyecto sin título'

function notFound(): Error {
  return new Error('No se encontró el proyecto. Puede que se haya movido o borrado.')
}

export function createMemoryBackend(initial: MemoryBackendData): DataBackend {
  let projects = [...initial.projects]
  let trash = [...initial.trash]
  let settingsState = initial.settingsState
  const now = initial.now ?? ((): Date => new Date())
  let ids = 0

  const byNewest = (a: ProjectSummary, b: ProjectSummary): number =>
    b.modifiedAt.getTime() - a.modifiedAt.getTime()

  function update(id: string, changes: Partial<ProjectSummary>): ProjectSummary {
    const project = projects.find((item) => item.id === id)
    if (!project) throw notFound()
    const updated = { ...project, ...changes }
    projects = projects.map((item) => (item.id === id ? updated : item))
    return updated
  }

  return {
    async listProjects() {
      return [...projects].sort(byNewest)
    },

    async createProject() {
      const taken = new Set(projects.map((project) => project.name))
      let name = DEFAULT_NAME
      for (let n = 2; taken.has(name); n++) name = `${DEFAULT_NAME} ${n}`
      const project: ProjectSummary = {
        id: `nuevo-${++ids}`,
        name,
        durationSeconds: 0,
        modifiedAt: now(),
        favorite: false,
        shared: false
      }
      projects = [project, ...projects]
      return project
    },

    async renameProject(id, name) {
      const clean = name.replace(/\s+/g, ' ').trim()
      if (clean === '') throw new Error('El nombre del proyecto no puede quedar vacío.')
      return update(id, { name: clean, modifiedAt: now() })
    },

    async setFavorite(id, favorite) {
      return update(id, { favorite })
    },

    async moveToTrash(id) {
      const project = projects.find((item) => item.id === id)
      if (!project) throw notFound()
      projects = projects.filter((item) => item.id !== id)
      trash = [
        {
          id: project.id,
          name: project.name,
          kind: 'project',
          durationSeconds: project.durationSeconds,
          deletedAt: now()
        },
        ...trash
      ]
    },

    async listTrash() {
      return [...trash]
    },

    async restoreFromTrash(id) {
      const item = trash.find((entry) => entry.id === id)
      if (!item) throw notFound()
      trash = trash.filter((entry) => entry.id !== id)
      const project: ProjectSummary = {
        id: item.id,
        name: item.name,
        durationSeconds: item.durationSeconds,
        modifiedAt: now(),
        favorite: false,
        shared: false
      }
      projects = [project, ...projects]
      return project
    },

    async deleteForever(id) {
      if (!trash.some((entry) => entry.id === id)) throw notFound()
      trash = trash.filter((entry) => entry.id !== id)
    },

    async emptyTrash() {
      trash = []
    },

    async getSettings() {
      return settingsState
    },

    async updateSettings(changes) {
      settingsState = { ...settingsState, settings: { ...settingsState.settings, ...changes } }
      return settingsState
    },

    async chooseSaveFolder() {
      if (!initial.nextSaveFolder) return null
      settingsState = {
        settings: { ...settingsState.settings, saveFolder: initial.nextSaveFolder },
        saveFolderLabel: initial.nextSaveFolder
      }
      projects = []
      trash = []
      return settingsState
    }
  }
}
