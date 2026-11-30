// Proyectos y papelera en disco. No depende de Electron para poder probarse
// con carpetas temporales.
//
// <carpeta de guardado>/
// ├── Episodio 1.sgproj/
// │   ├── meta.json      ← lo escribe este servicio (ProjectMeta)
// │   ├── project.json   ← la edición; la escribe el motor desde la etapa 6
// │   └── audio/
// └── .trash/
//     └── Prueba.sgproj/ ← mismo formato, con meta.trashedAt

import { randomUUID } from 'node:crypto'
import { mkdir, readdir, rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'

import {
  daysUntilPurge,
  TRASH_RETENTION_DAYS,
  type ProjectMeta,
  type TrashEntry
} from '../../shared/projects'
import { readJson, writeJsonAtomic } from '../storage/json-file'
import {
  nextDefaultName,
  normalizeProjectName,
  PROJECT_EXTENSION,
  toFolderName,
  uniqueName
} from './names'

const TRASH_FOLDER = '.trash'
const META_FILE = 'meta.json'
const MAX_PEAKS = 400

export interface ProjectsServiceOptions {
  /** Carpeta de guardado actual; es una función porque cambia desde la configuración. */
  root: () => string
  now?: () => Date
  retentionDays?: number
  createId?: () => string
}

export interface ProjectsService {
  list(): Promise<ProjectMeta[]>
  create(): Promise<ProjectMeta>
  rename(id: string, name: string): Promise<ProjectMeta>
  setFavorite(id: string, favorite: boolean): Promise<ProjectMeta>
  /** Carpeta .sgproj del proyecto (para que el motor guarde ahí su audio). */
  folderOf(id: string): Promise<string>
  /** Guarda la duración de la mezcla y marca el proyecto como modificado. */
  updateDuration(id: string, durationSeconds: number): Promise<ProjectMeta>
  /** Guarda la duración y los picos de la mezcla (al guardar el proyecto); no cambia la fecha. */
  updateSummary(
    id: string,
    summary: { durationSeconds: number; peaks: number[] }
  ): Promise<ProjectMeta>
  moveToTrash(id: string): Promise<void>
  listTrash(): Promise<TrashEntry[]>
  restore(id: string): Promise<ProjectMeta>
  deleteForever(id: string): Promise<void>
  emptyTrash(): Promise<void>
  /** Borra lo que lleva más de `retentionDays` en la papelera. Regresa cuántos borró. */
  purgeExpired(): Promise<number>
}

interface StoredProject {
  folder: string
  meta: ProjectMeta
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

/** Valida meta.json; regresa null si no tiene la forma esperada. */
export function parseMeta(value: unknown): ProjectMeta | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (
    v.formatVersion !== 1 ||
    typeof v.id !== 'string' ||
    typeof v.name !== 'string' ||
    !isIsoDate(v.createdAt) ||
    !isIsoDate(v.modifiedAt) ||
    typeof v.favorite !== 'boolean' ||
    typeof v.durationSeconds !== 'number'
  ) {
    return null
  }
  const meta: ProjectMeta = {
    formatVersion: 1,
    id: v.id,
    name: v.name,
    createdAt: v.createdAt,
    modifiedAt: v.modifiedAt,
    favorite: v.favorite,
    durationSeconds: v.durationSeconds
  }
  const peaks = parsePeaks(v.peaks)
  if (peaks) meta.peaks = peaks
  if (isIsoDate(v.trashedAt)) meta.trashedAt = v.trashedAt
  return meta
}

/** Picos válidos para la miniatura (números entre 0 y 1, no demasiados), o undefined. */
function parsePeaks(value: unknown): number[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_PEAKS) return undefined
  if (!value.every((peak) => typeof peak === 'number' && peak >= 0 && peak <= 1)) return undefined
  return value as number[]
}

function withoutTrash(meta: ProjectMeta): ProjectMeta {
  const copy = { ...meta }
  delete copy.trashedAt
  return copy
}

function byNewest<T>(date: (item: T) => string): (a: T, b: T) => number {
  return (a, b) => Date.parse(date(b)) - Date.parse(date(a))
}

function folderBase(folder: string): string {
  return basename(folder).slice(0, -PROJECT_EXTENSION.length)
}

export function createProjectsService(options: ProjectsServiceOptions): ProjectsService {
  const now = options.now ?? ((): Date => new Date())
  const retentionDays = options.retentionDays ?? TRASH_RETENTION_DAYS
  const createId = options.createId ?? randomUUID

  const trashDir = (): string => join(options.root(), TRASH_FOLDER)

  /** Proyectos válidos de una carpeta. Las carpetas con meta.json dañado se ignoran. */
  async function scan(dir: string): Promise<StoredProject[]> {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw error
    }

    const projects: StoredProject[] = []
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.toLowerCase().endsWith(PROJECT_EXTENSION)) continue
      const folder = join(dir, entry.name)
      try {
        const meta = parseMeta(await readJson(join(folder, META_FILE)))
        if (meta) projects.push({ folder, meta })
      } catch {
        // meta.json ilegible: no se muestra, pero tampoco se toca la carpeta.
      }
    }
    return projects
  }

  async function find(dir: string, id: string): Promise<StoredProject> {
    const found = (await scan(dir)).find((project) => project.meta.id === id)
    if (!found) throw new Error('No se encontró el proyecto. Puede que se haya movido o borrado.')
    return found
  }

  /** Ruta libre `dir/base.sgproj`, o `dir/base (2).sgproj`… si ya existe. */
  async function freeFolder(dir: string, base: string, ignore?: string): Promise<string> {
    const entries = await readdir(dir).catch(() => [] as string[])
    const taken = entries
      .filter((name) => name.toLowerCase().endsWith(PROJECT_EXTENSION))
      .filter(
        (name) => ignore === undefined || name.toLowerCase() !== basename(ignore).toLowerCase()
      )
      .map((name) => name.slice(0, -PROJECT_EXTENSION.length))
    return join(dir, uniqueName(base, taken) + PROJECT_EXTENSION)
  }

  async function writeMeta(folder: string, meta: ProjectMeta): Promise<void> {
    await writeJsonAtomic(join(folder, META_FILE), meta)
  }

  return {
    async list() {
      const projects = await scan(options.root())
      return projects
        .map(({ meta }) => withoutTrash(meta))
        .sort(byNewest((meta) => meta.modifiedAt))
    },

    async create() {
      const root = options.root()
      await mkdir(root, { recursive: true })

      const name = nextDefaultName((await scan(root)).map(({ meta }) => meta.name))
      const folder = await freeFolder(root, toFolderName(name))
      await mkdir(join(folder, 'audio'), { recursive: true })

      const timestamp = now().toISOString()
      const meta: ProjectMeta = {
        formatVersion: 1,
        id: createId(),
        name,
        createdAt: timestamp,
        modifiedAt: timestamp,
        favorite: false,
        durationSeconds: 0
      }
      await writeMeta(folder, meta)
      return meta
    },

    async rename(id, name) {
      const clean = normalizeProjectName(name)
      const project = await find(options.root(), id)
      const meta: ProjectMeta = { ...project.meta, name: clean, modifiedAt: now().toISOString() }

      await writeMeta(project.folder, meta)

      // La carpeta sigue al nombre para que sea fácil encontrarla en el explorador.
      const wanted = toFolderName(clean)
      if (wanted.toLowerCase() !== folderBase(project.folder).toLowerCase()) {
        const target = await freeFolder(options.root(), wanted, project.folder)
        await rename(project.folder, target)
      }
      return meta
    },

    async folderOf(id) {
      return (await find(options.root(), id)).folder
    },

    async updateDuration(id, durationSeconds) {
      if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
        throw new Error('La duración del proyecto no es válida.')
      }
      const project = await find(options.root(), id)
      const meta: ProjectMeta = {
        ...project.meta,
        durationSeconds,
        modifiedAt: now().toISOString()
      }
      await writeMeta(project.folder, meta)
      return meta
    },

    async updateSummary(id, { durationSeconds, peaks }) {
      if (!Number.isFinite(durationSeconds) || durationSeconds < 0) {
        throw new Error('La duración del proyecto no es válida.')
      }
      // Se redondean para que meta.json no crezca con decimales de más.
      const clean = parsePeaks(
        peaks.map((peak) => Math.round(Math.min(1, Math.max(0, peak)) * 1000) / 1000)
      )
      if (!clean) throw new Error('Los picos de la miniatura no son válidos.')
      const project = await find(options.root(), id)
      const meta: ProjectMeta = { ...project.meta, durationSeconds, peaks: clean }
      await writeMeta(project.folder, meta)
      return meta
    },

    async setFavorite(id, favorite) {
      const project = await find(options.root(), id)
      const meta: ProjectMeta = { ...project.meta, favorite }
      await writeMeta(project.folder, meta)
      return meta
    },

    async moveToTrash(id) {
      const project = await find(options.root(), id)
      await mkdir(trashDir(), { recursive: true })
      const target = await freeFolder(trashDir(), folderBase(project.folder))

      await writeMeta(project.folder, { ...project.meta, trashedAt: now().toISOString() })
      try {
        await rename(project.folder, target)
      } catch (error) {
        await writeMeta(project.folder, withoutTrash(project.meta))
        throw error
      }
    },

    async listTrash() {
      const projects = await scan(trashDir())
      return projects
        .filter(({ meta }) => meta.trashedAt !== undefined)
        .map(({ meta }): TrashEntry => ({
          id: meta.id,
          name: meta.name,
          kind: 'project',
          durationSeconds: meta.durationSeconds,
          deletedAt: meta.trashedAt!
        }))
        .sort(byNewest((entry) => entry.deletedAt))
    },

    async restore(id) {
      const project = await find(trashDir(), id)
      const root = options.root()
      await mkdir(root, { recursive: true })
      const target = await freeFolder(root, folderBase(project.folder))

      const meta = withoutTrash(project.meta)
      await writeMeta(project.folder, meta)
      await rename(project.folder, target)
      return meta
    },

    async deleteForever(id) {
      const project = await find(trashDir(), id)
      await rm(project.folder, { recursive: true, force: true })
    },

    async emptyTrash() {
      await rm(trashDir(), { recursive: true, force: true })
    },

    async purgeExpired() {
      const today = now()
      const expired = (await scan(trashDir())).filter(
        ({ meta }) =>
          meta.trashedAt !== undefined &&
          daysUntilPurge(new Date(meta.trashedAt), retentionDays, today) === 0
      )
      for (const project of expired) {
        await rm(project.folder, { recursive: true, force: true })
      }
      return expired.length
    }
  }
}
