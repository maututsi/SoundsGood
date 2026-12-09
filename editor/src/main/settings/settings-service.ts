// Configuración de la app en settings.json (dentro de la carpeta de datos de la app).
// No depende de Electron para poder probarse con carpetas temporales.

import { relative, isAbsolute, sep } from 'node:path'

import {
  LANGUAGES,
  type Appearance,
  type Language,
  type Settings,
  type SettingsState,
  type SettingsUpdate
} from '../../shared/projects'
import { readJson, writeJsonAtomic } from '../storage/json-file'

export interface SettingsServiceOptions {
  /** Ruta de settings.json. */
  file: string
  /** Carpeta "Documentos" del usuario, para la carpeta de guardado por defecto. */
  documentsDir: string
}

export interface SettingsService {
  get(): Promise<SettingsState>
  update(changes: SettingsUpdate): Promise<SettingsState>
  setSaveFolder(folder: string): Promise<SettingsState>
  /** Carpeta de guardado actual, sin leer el disco (se carga en la primera lectura). */
  saveFolder(): string
  /** Idioma actual, sin leer el disco. */
  language(): Language
}

const APPEARANCES: Appearance[] = ['light', 'dark', 'auto']

export function defaultSettings(documentsDir: string): Settings {
  return {
    language: 'es-MX',
    appearance: 'auto',
    saveFolder: `${documentsDir}${sep}SoundsGood`,
    autosave: true,
    tooltips: true,
    outputDevice: '',
    inputDevice: ''
  }
}

/** Toma de un JSON solo los campos válidos; lo demás queda con su valor por defecto. */
export function parseSettings(value: unknown, defaults: Settings): Settings {
  const settings = { ...defaults }
  if (typeof value !== 'object' || value === null) return settings
  const v = value as Record<string, unknown>

  if (LANGUAGES.includes(v.language as Language)) settings.language = v.language as Language
  if (APPEARANCES.includes(v.appearance as Appearance))
    settings.appearance = v.appearance as Appearance
  if (typeof v.saveFolder === 'string' && isAbsolute(v.saveFolder))
    settings.saveFolder = v.saveFolder
  if (typeof v.autosave === 'boolean') settings.autosave = v.autosave
  if (typeof v.tooltips === 'boolean') settings.tooltips = v.tooltips
  if (typeof v.outputDevice === 'string') settings.outputDevice = v.outputDevice
  if (typeof v.inputDevice === 'string') settings.inputDevice = v.inputDevice
  return settings
}

/** "C:\Users\ana\Documents\SoundsGood" → "Documentos > SoundsGood". */
export function saveFolderLabel(folder: string, documentsDir: string): string {
  const inside = relative(documentsDir, folder)
  if (inside === '') return 'Documentos'
  if (inside.startsWith('..') || isAbsolute(inside)) return folder
  return ['Documentos', ...inside.split(sep)].join(' > ')
}

export function createSettingsService(options: SettingsServiceOptions): SettingsService {
  const defaults = defaultSettings(options.documentsDir)
  let current: Settings | null = null

  async function load(): Promise<Settings> {
    if (current) return current
    let raw: unknown
    try {
      raw = await readJson(options.file)
    } catch {
      raw = undefined // settings.json dañado: se usan los valores por defecto
    }
    current = parseSettings(raw, defaults)
    return current
  }

  function state(settings: Settings): SettingsState {
    return { settings, saveFolderLabel: saveFolderLabel(settings.saveFolder, options.documentsDir) }
  }

  async function save(settings: Settings): Promise<SettingsState> {
    await writeJsonAtomic(options.file, settings)
    current = settings
    return state(settings)
  }

  return {
    async get() {
      return state(await load())
    },

    async update(changes) {
      // Solo se aceptan campos conocidos y con el tipo correcto.
      const merged = parseSettings({ ...(await load()), ...changes }, defaults)
      return save({ ...merged, saveFolder: (await load()).saveFolder })
    },

    async setSaveFolder(folder) {
      if (!isAbsolute(folder)) throw new Error('La carpeta de guardado debe ser una ruta completa.')
      return save({ ...(await load()), saveFolder: folder })
    },

    saveFolder() {
      return (current ?? defaults).saveFolder
    },

    language() {
      return (current ?? defaults).language
    }
  }
}
