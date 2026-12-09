import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron'
import { join } from 'node:path'

import {
  ACCOUNT_CHANNELS,
  DEFAULT_API_URL,
  SOUNDS_CHANNELS,
  UPLOAD_EXTENSIONS,
  type AccountState,
  type LoginRequest,
  type RegisterRequest,
  type SoundSource,
  type UserSound
} from '../../shared/account'
import { createAccountService, type AccountService } from './account-service'
import { createApiClient } from './api-client'
import { createSessionStore } from './session-store'
import { createSoundFiles } from './sound-files'

/** SOUNDSGOOD_API_URL cambia el servidor (las pruebas usan uno falso). */
export function apiUrl(): string {
  return process.env.SOUNDSGOOD_API_URL ?? DEFAULT_API_URL
}

function broadcast(state: AccountState): void {
  for (const window of BrowserWindow.getAllWindows())
    if (!window.isDestroyed()) window.webContents.send(ACCOUNT_CHANNELS.changed, state)
}

/** Registra la cuenta, la biblioteca y Tus audios, y sus canales de IPC. */
export async function registerAccount(): Promise<AccountService> {
  const userData = app.getPath('userData')
  const service = createAccountService({
    client: createApiClient({ baseUrl: apiUrl() }),
    store: createSessionStore({
      file: join(userData, 'sesion.json'),
      cipher: safeStorage.isEncryptionAvailable()
        ? {
            encrypt: (text) => safeStorage.encryptString(text),
            decrypt: (data) => safeStorage.decryptString(data)
          }
        : null
    }),
    files: (download) => createSoundFiles({ dir: join(userData, 'sonidos-descargados'), download }),
    onChange: broadcast
  })
  await service.init()

  ipcMain.handle(ACCOUNT_CHANNELS.get, () => service.state())
  ipcMain.handle(ACCOUNT_CHANNELS.register, (_event, input: RegisterRequest) =>
    service.register(input)
  )
  ipcMain.handle(ACCOUNT_CHANNELS.login, (_event, input: LoginRequest) => service.login(input))
  ipcMain.handle(ACCOUNT_CHANNELS.logout, () => service.logout())
  ipcMain.handle(ACCOUNT_CHANNELS.rename, (_event, name: string) => service.rename(name))

  ipcMain.handle(SOUNDS_CHANNELS.library, () => service.library())
  ipcMain.handle(SOUNDS_CHANNELS.search, (_event, query: string, page?: number) =>
    service.search(query, page)
  )
  ipcMain.handle(SOUNDS_CHANNELS.mine, () => service.mine())
  ipcMain.handle(SOUNDS_CHANNELS.upload, (_event, path: string) => service.upload(path))
  ipcMain.handle(SOUNDS_CHANNELS.chooseAndUpload, async (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Elige audios para subir',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: UPLOAD_EXTENSIONS }]
    }
    const result = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return null
    const uploaded: UserSound[] = []
    for (const path of result.filePaths) uploaded.push(await service.upload(path))
    return uploaded
  })
  ipcMain.handle(SOUNDS_CHANNELS.setPublished, (_event, id: string, published: boolean) =>
    service.setPublished(id, published)
  )
  ipcMain.handle(SOUNDS_CHANNELS.rename, (_event, id: string, title: string) =>
    service.renameSound(id, title)
  )
  ipcMain.handle(SOUNDS_CHANNELS.remove, (_event, id: string) => service.remove(id))
  ipcMain.handle(
    SOUNDS_CHANNELS.localFile,
    (_event, source: SoundSource, id: string, title?: string) =>
      service.localFile(source, id, title)
  )

  return service
}
