// Carga el addon del motor de audio y guarda si está disponible.
// No depende de Electron para poder probarse con Vitest.

import type { EngineStatus, EngineVersion } from '../../shared/engine'

/** Funciones que exporta soundsgood-addon.node. */
export interface EngineAddon {
  getVersion(): EngineVersion
}

export interface EngineServiceDeps {
  fileExists: (path: string) => boolean
  loadAddon: (path: string) => unknown
}

export interface EngineService {
  status(): EngineStatus
  /** El addon cargado. Lanza un error si el motor no está disponible. */
  addon(): EngineAddon
}

function error_message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createEngineService(addonPath: string, deps: EngineServiceDeps): EngineService {
  let addon: EngineAddon | null = null
  let status: EngineStatus

  if (!deps.fileExists(addonPath)) {
    status = {
      available: false,
      error:
        `No se encontró el motor de audio en ${addonPath}. ` +
        'Compílalo con "npm run build:engine" dentro de editor/.'
    }
  } else {
    try {
      addon = deps.loadAddon(addonPath) as EngineAddon
      status = { available: true, version: addon.getVersion() }
    } catch (error) {
      addon = null
      status = {
        available: false,
        error: `No se pudo cargar el motor de audio (${addonPath}): ${error_message(error)}`
      }
    }
  }

  return {
    status: () => status,
    addon: () => {
      if (addon === null) {
        throw new Error(status.available ? 'Motor no inicializado' : status.error)
      }
      return addon
    }
  }
}
