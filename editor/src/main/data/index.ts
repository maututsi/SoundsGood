import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import { join } from 'node:path'

import { PROJECTS_CHANNELS, SETTINGS_CHANNELS, type SettingsUpdate } from '../../shared/projects'
import { createProjectsService, type ProjectsService } from '../projects/projects-service'
import { createSettingsService, type SettingsService } from '../settings/settings-service'
import { dialogTexts } from '../dialog-texts'
import { themeSource } from '../window/appearance'

/**
 * Carpeta "Documentos". SOUNDSGOOD_DOCUMENTS permite cambiarla en las pruebas
 * para no tocar los proyectos reales del usuario.
 */
function documentsDir(): string {
  return process.env.SOUNDSGOOD_DOCUMENTS ?? app.getPath('documents')
}

/** Registra los servicios de configuración, proyectos y papelera, y sus canales de IPC. */
export async function registerData(): Promise<{
  projects: ProjectsService
  settings: SettingsService
  documentsDir: string
}> {
  const settings = createSettingsService({
    file: join(app.getPath('userData'), 'settings.json'),
    documentsDir: documentsDir()
  })
  // Carga la configuración antes de atender cualquier pedido de proyectos.
  const { settings: initial } = await settings.get()
  nativeTheme.themeSource = themeSource(initial.appearance)

  const projects = createProjectsService({ root: () => settings.saveFolder() })

  try {
    const purged = await projects.purgeExpired()
    if (purged > 0) console.log(`Papelera: se borraron ${purged} proyectos con más de 30 días`)
  } catch (error) {
    console.error('No se pudo limpiar la papelera:', error)
  }

  ipcMain.handle(PROJECTS_CHANNELS.list, () => projects.list())
  ipcMain.handle(PROJECTS_CHANNELS.create, () => projects.create())
  ipcMain.handle(PROJECTS_CHANNELS.rename, (_event, id: string, name: string) =>
    projects.rename(id, name)
  )
  ipcMain.handle(PROJECTS_CHANNELS.setFavorite, (_event, id: string, favorite: boolean) =>
    projects.setFavorite(id, favorite)
  )
  ipcMain.handle(PROJECTS_CHANNELS.moveToTrash, (_event, id: string) => projects.moveToTrash(id))
  ipcMain.handle(PROJECTS_CHANNELS.listTrash, () => projects.listTrash())
  ipcMain.handle(PROJECTS_CHANNELS.restore, (_event, id: string) => projects.restore(id))
  ipcMain.handle(PROJECTS_CHANNELS.deleteForever, (_event, id: string) =>
    projects.deleteForever(id)
  )
  ipcMain.handle(PROJECTS_CHANNELS.emptyTrash, () => projects.emptyTrash())

  ipcMain.handle(SETTINGS_CHANNELS.get, () => settings.get())
  ipcMain.handle(SETTINGS_CHANNELS.update, async (_event, changes: SettingsUpdate) => {
    const state = await settings.update(changes)
    nativeTheme.themeSource = themeSource(state.settings.appearance)
    return state
  })
  ipcMain.handle(SETTINGS_CHANNELS.chooseSaveFolder, async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: dialogTexts(settings.language()).chooseSaveFolder,
      defaultPath: settings.saveFolder(),
      properties: ['openDirectory', 'createDirectory']
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    return settings.setSaveFolder(result.filePaths[0])
  })

  return { projects, settings, documentsDir: documentsDir() }
}
