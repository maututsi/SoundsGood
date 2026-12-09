import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

import { AUDIO_EXTENSIONS, ENGINE_CHANNELS } from '../../shared/engine'
import type { ExportFolder, ExportFormat, ExportRequest } from '../../shared/export'
import type { Language } from '../../shared/projects'
import { dialogTexts } from '../dialog-texts'
import { prepareExportPath } from '../export/export-files'
import type { ProjectsService } from '../projects/projects-service'
import { saveFolderLabel } from '../settings/settings-service'
import { applySavedDevices, type SavedDevices } from './devices'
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

export interface ExportPlaces {
  /** Carpeta de guardado de los proyectos (la de exportar por defecto). */
  saveFolder: () => string
  /** "Documentos", para mostrar la carpeta como "Documentos > SoundsGood". */
  documentsDir: string
  /** Salida y micrófono guardados en la configuración. */
  savedDevices: () => Promise<SavedDevices>
  /** Idioma de Configuración, para los títulos de los diálogos. */
  language: () => Language
}

export function registerEngine(projects: ProjectsService, places: ExportPlaces): EngineService {
  const folderInfo = (path: string): ExportFolder => ({
    path,
    label: saveFolderLabel(path, places.documentsDir)
  })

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
    // Reenvía el transporte, la vista previa y la grabación a todas las ventanas.
    const broadcast = (channel: string, state: unknown): void => {
      for (const window of BrowserWindow.getAllWindows()) window.webContents.send(channel, state)
    }
    service.addon().onTransport((state) => broadcast(ENGINE_CHANNELS.transport, state))
    service.addon().onPreview((state) => broadcast(ENGINE_CHANNELS.preview, state))
    service.addon().onRecording((state) => broadcast(ENGINE_CHANNELS.recording, state))
    void places
      .savedDevices()
      .then((saved) =>
        applySavedDevices(service.addon(), saved, (message) => console.error(message))
      )
    // Antes de salir se guardan los proyectos con cambios (una sola vez).
    let savedBeforeQuit = false
    app.on('before-quit', (event) => {
      if (savedBeforeQuit) return
      event.preventDefault()
      void controller.saveAll().finally(() => {
        savedBeforeQuit = true
        app.quit()
      })
    })
    app.on('will-quit', () => service.addon().shutdown())
  } else {
    console.error(status.error)
  }

  const controller = createEngineController({
    addon: () => service.addon(),
    projects,
    log: (message) => console.error(message),
    // SOUNDSGOOD_AUDIO_INPUT=simulated: grabar un tono en vez del micrófono (pruebas E2E y CI).
    simulatedInput: process.env.SOUNDSGOOD_AUDIO_INPUT === 'simulated',
    chooseAudioFiles: async () => {
      const window = BrowserWindow.getFocusedWindow()
      const options: Electron.OpenDialogOptions = {
        title: dialogTexts(places.language()).chooseAudio,
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Audio', extensions: AUDIO_EXTENSIONS }]
      }
      const result = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options)
      return result.canceled ? [] : result.filePaths
    },
    exportPath: prepareExportPath
  })

  ipcMain.handle(ENGINE_CHANNELS.execute, (_event, id, command) => controller.execute(id, command))
  ipcMain.handle(ENGINE_CHANNELS.undo, (_event, id) => controller.undo(id))
  ipcMain.handle(ENGINE_CHANNELS.redo, (_event, id) => controller.redo(id))
  ipcMain.handle(ENGINE_CHANNELS.status, () => service.status())
  ipcMain.handle(ENGINE_CHANNELS.listDevices, () => service.addon().listDevices())
  ipcMain.handle(ENGINE_CHANNELS.setOutputDevice, (_event, name: string) =>
    service.addon().setOutputDevice(name)
  )
  ipcMain.handle(ENGINE_CHANNELS.setInputDevice, (_event, name: string) =>
    service.addon().setInputDevice(name)
  )
  ipcMain.handle(ENGINE_CHANNELS.openProject, (_event, projectId: string) =>
    controller.openProject(projectId)
  )
  ipcMain.handle(
    ENGINE_CHANNELS.saveProject,
    (_event, projectId: string, options?: { onlyIfDirty?: boolean }) =>
      controller.saveProject(projectId, options)
  )
  ipcMain.handle(ENGINE_CHANNELS.closeProject, (_event, projectId: string) =>
    controller.closeProject(projectId)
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
  ipcMain.handle(ENGINE_CHANNELS.startRecording, () => controller.startRecording())
  ipcMain.handle(ENGINE_CHANNELS.stopRecording, () => controller.stopRecording())
  ipcMain.handle(ENGINE_CHANNELS.discardTake, (_event, takeId: string) =>
    controller.discardTake(takeId)
  )
  ipcMain.handle(ENGINE_CHANNELS.commitTake, (_event, projectId: string, takeId: string) =>
    controller.commitTake(projectId, takeId)
  )
  ipcMain.handle(ENGINE_CHANNELS.previewFile, (_event, path: string) =>
    controller.previewFile(path)
  )
  ipcMain.handle(ENGINE_CHANNELS.previewTake, (_event, takeId: string) =>
    controller.previewTake(takeId)
  )
  ipcMain.handle(ENGINE_CHANNELS.previewPlay, () => controller.previewPlay())
  ipcMain.handle(ENGINE_CHANNELS.previewPause, () => controller.previewPause())
  ipcMain.handle(ENGINE_CHANNELS.previewSeek, (_event, seconds: number) =>
    controller.previewSeek(seconds)
  )
  ipcMain.handle(ENGINE_CHANNELS.previewStop, () => controller.previewStop())

  // "Compartir tu audio" (etapa 8). El avance va solo a la ventana que pidió exportar.
  ipcMain.handle(
    ENGINE_CHANNELS.estimateExport,
    (_event, projectId: string, format: ExportFormat) =>
      controller.estimateExport(projectId, format)
  )
  ipcMain.handle(ENGINE_CHANNELS.exportProject, (event, request: ExportRequest) =>
    controller.exportProject(request, (fraction) => {
      if (!event.sender.isDestroyed())
        event.sender.send(ENGINE_CHANNELS.exportProgress, {
          projectId: request.projectId,
          fraction
        })
    })
  )
  ipcMain.handle(ENGINE_CHANNELS.cancelExport, () => controller.cancelExport())
  ipcMain.handle(ENGINE_CHANNELS.defaultExportFolder, () => folderInfo(places.saveFolder()))
  ipcMain.handle(ENGINE_CHANNELS.chooseExportFolder, async (event, current: string) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: dialogTexts(places.language()).chooseExportFolder,
      defaultPath: current || places.saveFolder(),
      properties: ['openDirectory', 'createDirectory']
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    return folderInfo(result.filePaths[0])
  })
  ipcMain.handle(ENGINE_CHANNELS.showExportedFile, (_event, path: string) => {
    shell.showItemInFolder(path)
  })

  return service
}
