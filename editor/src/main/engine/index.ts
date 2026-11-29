import { app, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import { ENGINE_CHANNELS } from '../../shared/engine'
import { createEngineService, type EngineService } from './engine-service'

/**
 * Ruta del addon. `npm run build:engine` lo copia a editor/resources/engine/.
 * En la app empaquetada, electron-builder deja resources/ fuera del asar
 * (asarUnpack), porque Windows no puede cargar un .node desde dentro del asar.
 */
export function addonPath(): string {
  return join(app.getAppPath(), 'resources', 'engine', 'soundsgood-addon.node').replace(
    /app\.asar(?=[\\/])/,
    'app.asar.unpacked'
  )
}

export function registerEngine(): EngineService {
  const nodeRequire = createRequire(__filename)

  const service = createEngineService(addonPath(), {
    fileExists: existsSync,
    loadAddon: (path) => nodeRequire(path)
  })

  const status = service.status()
  if (status.available) {
    console.log(`Motor de audio ${status.version.engine} (${status.version.juce})`)
  } else {
    console.error(status.error)
  }

  ipcMain.handle(ENGINE_CHANNELS.status, () => service.status())

  return service
}
