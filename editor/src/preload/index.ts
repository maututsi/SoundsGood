import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

import {
  ACCOUNT_CHANNELS,
  SOUNDS_CHANNELS,
  type AccountBridge,
  type AccountState,
  type SoundsBridge
} from '../shared/account'
import {
  ENGINE_CHANNELS,
  type EngineBridge,
  type PreviewState,
  type RecordingState,
  type TransportState
} from '../shared/engine'
import type { ExportProgress } from '../shared/export'
import {
  PROJECTS_CHANNELS,
  SETTINGS_CHANNELS,
  type ProjectsBridge,
  type SettingsBridge
} from '../shared/projects'

/** Suscribe `listener` a un canal de eventos; regresa la función para dejar de escuchar. */
function subscribe<T>(channel: string, listener: (state: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, state: T): void => listener(state)
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const engine: EngineBridge = {
  execute: (id, command) => ipcRenderer.invoke(ENGINE_CHANNELS.execute, id, command),
  undo: (id) => ipcRenderer.invoke(ENGINE_CHANNELS.undo, id),
  redo: (id) => ipcRenderer.invoke(ENGINE_CHANNELS.redo, id),
  getStatus: () => ipcRenderer.invoke(ENGINE_CHANNELS.status),
  listDevices: () => ipcRenderer.invoke(ENGINE_CHANNELS.listDevices),
  setOutputDevice: (name) => ipcRenderer.invoke(ENGINE_CHANNELS.setOutputDevice, name),
  setInputDevice: (name) => ipcRenderer.invoke(ENGINE_CHANNELS.setInputDevice, name),
  openProject: (projectId) => ipcRenderer.invoke(ENGINE_CHANNELS.openProject, projectId),
  saveProject: (projectId, options) =>
    ipcRenderer.invoke(ENGINE_CHANNELS.saveProject, projectId, options),
  closeProject: (projectId) => ipcRenderer.invoke(ENGINE_CHANNELS.closeProject, projectId),
  importFile: (projectId, path) => ipcRenderer.invoke(ENGINE_CHANNELS.importFile, projectId, path),
  chooseAndImport: (projectId) => ipcRenderer.invoke(ENGINE_CHANNELS.chooseAndImport, projectId),
  getPeaks: (projectId, sourceId, samplesPerPeak) =>
    ipcRenderer.invoke(ENGINE_CHANNELS.getPeaks, projectId, sourceId, samplesPerPeak),
  setActiveProject: (projectId) => ipcRenderer.invoke(ENGINE_CHANNELS.setActiveProject, projectId),
  play: () => ipcRenderer.invoke(ENGINE_CHANNELS.play),
  pause: () => ipcRenderer.invoke(ENGINE_CHANNELS.pause),
  seek: (seconds) => ipcRenderer.invoke(ENGINE_CHANNELS.seek, seconds),
  onTransport: (listener) => subscribe<TransportState>(ENGINE_CHANNELS.transport, listener),
  startRecording: () => ipcRenderer.invoke(ENGINE_CHANNELS.startRecording),
  stopRecording: () => ipcRenderer.invoke(ENGINE_CHANNELS.stopRecording),
  discardTake: (takeId) => ipcRenderer.invoke(ENGINE_CHANNELS.discardTake, takeId),
  commitTake: (projectId, takeId) =>
    ipcRenderer.invoke(ENGINE_CHANNELS.commitTake, projectId, takeId),
  onRecording: (listener) => subscribe<RecordingState>(ENGINE_CHANNELS.recording, listener),
  previewFile: (path) => ipcRenderer.invoke(ENGINE_CHANNELS.previewFile, path),
  previewTake: (takeId) => ipcRenderer.invoke(ENGINE_CHANNELS.previewTake, takeId),
  previewPlay: () => ipcRenderer.invoke(ENGINE_CHANNELS.previewPlay),
  previewPause: () => ipcRenderer.invoke(ENGINE_CHANNELS.previewPause),
  previewSeek: (seconds) => ipcRenderer.invoke(ENGINE_CHANNELS.previewSeek, seconds),
  previewStop: () => ipcRenderer.invoke(ENGINE_CHANNELS.previewStop),
  onPreview: (listener) => subscribe<PreviewState>(ENGINE_CHANNELS.preview, listener),
  estimateExport: (projectId, format) =>
    ipcRenderer.invoke(ENGINE_CHANNELS.estimateExport, projectId, format),
  exportProject: (request) => ipcRenderer.invoke(ENGINE_CHANNELS.exportProject, request),
  cancelExport: () => ipcRenderer.invoke(ENGINE_CHANNELS.cancelExport),
  onExportProgress: (listener) =>
    subscribe<ExportProgress>(ENGINE_CHANNELS.exportProgress, listener),
  defaultExportFolder: () => ipcRenderer.invoke(ENGINE_CHANNELS.defaultExportFolder),
  chooseExportFolder: (current) => ipcRenderer.invoke(ENGINE_CHANNELS.chooseExportFolder, current),
  showExportedFile: (path) => ipcRenderer.invoke(ENGINE_CHANNELS.showExportedFile, path),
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

const account: AccountBridge = {
  get: () => ipcRenderer.invoke(ACCOUNT_CHANNELS.get),
  register: (input) => ipcRenderer.invoke(ACCOUNT_CHANNELS.register, input),
  login: (input) => ipcRenderer.invoke(ACCOUNT_CHANNELS.login, input),
  logout: () => ipcRenderer.invoke(ACCOUNT_CHANNELS.logout),
  rename: (name) => ipcRenderer.invoke(ACCOUNT_CHANNELS.rename, name),
  onChange: (listener) => subscribe<AccountState>(ACCOUNT_CHANNELS.changed, listener)
}

const sounds: SoundsBridge = {
  library: () => ipcRenderer.invoke(SOUNDS_CHANNELS.library),
  search: (query, page) => ipcRenderer.invoke(SOUNDS_CHANNELS.search, query, page),
  mine: () => ipcRenderer.invoke(SOUNDS_CHANNELS.mine),
  upload: (path) => ipcRenderer.invoke(SOUNDS_CHANNELS.upload, path),
  chooseAndUpload: () => ipcRenderer.invoke(SOUNDS_CHANNELS.chooseAndUpload),
  setPublished: (id, published) => ipcRenderer.invoke(SOUNDS_CHANNELS.setPublished, id, published),
  rename: (id, title) => ipcRenderer.invoke(SOUNDS_CHANNELS.rename, id, title),
  remove: (id) => ipcRenderer.invoke(SOUNDS_CHANNELS.remove, id),
  localFile: (source, id, title) => ipcRenderer.invoke(SOUNDS_CHANNELS.localFile, source, id, title)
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
    contextBridge.exposeInMainWorld('account', account)
    contextBridge.exposeInMainWorld('sounds', sounds)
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
  // @ts-ignore (define in dts)
  window.account = account
  // @ts-ignore (define in dts)
  window.sounds = sounds
}
