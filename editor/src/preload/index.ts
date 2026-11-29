import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

import { ENGINE_CHANNELS, type EngineBridge, type TransportState } from '../shared/engine'
import {
  PROJECTS_CHANNELS,
  SETTINGS_CHANNELS,
  type ProjectsBridge,
  type SettingsBridge
} from '../shared/projects'

const engine: EngineBridge = {
  execute: (id, command) => ipcRenderer.invoke(ENGINE_CHANNELS.execute, id, command),
  undo: (id) => ipcRenderer.invoke(ENGINE_CHANNELS.undo, id),
  redo: (id) => ipcRenderer.invoke(ENGINE_CHANNELS.redo, id),
  getStatus: () => ipcRenderer.invoke(ENGINE_CHANNELS.status),
  openProject: (projectId) => ipcRenderer.invoke(ENGINE_CHANNELS.openProject, projectId),
  importFile: (projectId, path) => ipcRenderer.invoke(ENGINE_CHANNELS.importFile, projectId, path),
  chooseAndImport: (projectId) => ipcRenderer.invoke(ENGINE_CHANNELS.chooseAndImport, projectId),
  getPeaks: (projectId, sourceId, samplesPerPeak) =>
    ipcRenderer.invoke(ENGINE_CHANNELS.getPeaks, projectId, sourceId, samplesPerPeak),
  setActiveProject: (projectId) => ipcRenderer.invoke(ENGINE_CHANNELS.setActiveProject, projectId),
  play: () => ipcRenderer.invoke(ENGINE_CHANNELS.play),
  pause: () => ipcRenderer.invoke(ENGINE_CHANNELS.pause),
  seek: (seconds) => ipcRenderer.invoke(ENGINE_CHANNELS.seek, seconds),
  onTransport: (listener) => {
    const handler = (_event: IpcRendererEvent, state: TransportState): void => listener(state)
    ipcRenderer.on(ENGINE_CHANNELS.transport, handler)
    return () => {
      ipcRenderer.removeListener(ENGINE_CHANNELS.transport, handler)
    }
  },
  // Con contextIsolation, File.path ya no existe: Electron da la ruta con webUtils.
  pathForFile: (file) => webUtils.getPathForFile(file)
}

const projects: ProjectsBridge = {
  list: () => ipcRenderer.invoke(PROJECTS_CHANNELS.list),
  create: () => ipcRenderer.invoke(PROJECTS_CHANNELS.create),
  rename: (id, name) => ipcRenderer.invoke(PROJECTS_CHANNELS.rename, id, name),
  setFavorite: (id, favorite) => ipcRenderer.invoke(PROJECTS_CHANNELS.setFavorite, id, favorite),
  moveToTrash: (id) => ipcRenderer.invoke(PROJECTS_CHANNELS.moveToTrash, id),
  listTrash: () => ipcRenderer.invoke(PROJECTS_CHANNELS.listTrash),
  restore: (id) => ipcRenderer.invoke(PROJECTS_CHANNELS.restore, id),
  deleteForever: (id) => ipcRenderer.invoke(PROJECTS_CHANNELS.deleteForever, id),
  emptyTrash: () => ipcRenderer.invoke(PROJECTS_CHANNELS.emptyTrash)
}

const settings: SettingsBridge = {
  get: () => ipcRenderer.invoke(SETTINGS_CHANNELS.get),
  update: (changes) => ipcRenderer.invoke(SETTINGS_CHANNELS.update, changes),
  chooseSaveFolder: () => ipcRenderer.invoke(SETTINGS_CHANNELS.chooseSaveFolder)
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('engine', engine)
    contextBridge.exposeInMainWorld('projects', projects)
    contextBridge.exposeInMainWorld('settings', settings)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.engine = engine
  // @ts-ignore (define in dts)
  window.projects = projects
  // @ts-ignore (define in dts)
  window.settings = settings
}
