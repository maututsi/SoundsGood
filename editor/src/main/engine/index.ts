import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import { AUDIO_EXTENSIONS, ENGINE_CHANNELS } from '../../shared/engine'
import type { ProjectsService } from '../projects/projects-service'
import { createEngineController } from './engine-controller'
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

export function registerEngine(projects: ProjectsService): EngineService {
  const nodeRequire = createRequire(__filename)

  const service = createEngineService(addonPath(), {
    fileExists: existsSync,
    loadAddon: (path) => nodeRequire(path),
    // SOUNDSGOOD_AUDIO_DEVICE=virtual: el transporte avanza sin tarjeta de sonido (pruebas y CI).
    forceVirtualOutput: process.env.SOUNDSGOOD_AUDIO_DEVICE === 'virtual',
    log: (message) => console.error(message)
  })

  const status = service.status()
  if (status.available) {
    console.log(
      `Motor de audio ${status.version.engine} (${status.version.juce}), salida: ${status.output?.deviceName ?? 'ninguna'}`
    )
    // Reenvía la posición del transporte a todas las ventanas.
    service.addon().onTransport((state) => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.send(ENGINE_CHANNELS.transport, state)
      }
    })
    app.on('will-quit', () => service.addon().shutdown())
  } else {
    console.error(status.error)
  }

  const controller = createEngineController({
    addon: () => service.addon(),
    projects,
    chooseAudioFiles: async () => {
      const window = BrowserWindow.getFocusedWindow()
      const options: Electron.OpenDialogOptions = {
        title: 'Elige uno o más audios',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Audio', extensions: AUDIO_EXTENSIONS }]
      }
      const result = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options)
      return result.canceled ? [] : result.filePaths
    }
  })

  ipcMain.handle(ENGINE_CHANNELS.execute, (_event, id, command) => controller.execute(id, command))
  ipcMain.handle(ENGINE_CHANNELS.undo, (_event, id) => controller.undo(id))
  ipcMain.handle(ENGINE_CHANNELS.redo, (_event, id) => controller.redo(id))
  ipcMain.handle(ENGINE_CHANNELS.status, () => service.status())
  ipcMain.handle(ENGINE_CHANNELS.openProject, (_event, projectId: string) =>
    controller.openProject(projectId)
  )
  ipcMain.handle(ENGINE_CHANNELS.importFile, (_event, projectId: string, path: string) =>
    controller.importFile(projectId, path)
  )
  ipcMain.handle(ENGINE_CHANNELS.chooseAndImport, (_event, projectId: string) =>
    controller.chooseAndImport(projectId)
  )
  ipcMain.handle(
    ENGINE_CHANNELS.getPeaks,
    (_event, projectId: string, sourceId: string, samplesPerPeak: number) =>
      controller.getPeaks(projectId, sourceId, samplesPerPeak)
  )
  ipcMain.handle(ENGINE_CHANNELS.setActiveProject, (_event, projectId: string) =>
    controller.setActiveProject(projectId)
  )
  ipcMain.handle(ENGINE_CHANNELS.play, () => controller.play())
  ipcMain.handle(ENGINE_CHANNELS.pause, () => controller.pause())
  ipcMain.handle(ENGINE_CHANNELS.seek, (_event, seconds: number) => controller.seek(seconds))

  return service
}
