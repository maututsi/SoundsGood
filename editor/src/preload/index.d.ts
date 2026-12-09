import { ElectronAPI } from '@electron-toolkit/preload'

import type { AccountBridge, SoundsBridge } from '../shared/account'
import type { EngineBridge } from '../shared/engine'
import type { ProjectsBridge, SettingsBridge } from '../shared/projects'

declare global {
  interface Window {
    electron: ElectronAPI
    engine: EngineBridge
    projects: ProjectsBridge
    settings: SettingsBridge
    account: AccountBridge
    sounds: SoundsBridge
  }
}
