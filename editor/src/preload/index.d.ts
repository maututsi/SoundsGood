import { ElectronAPI } from '@electron-toolkit/preload'

import type { EngineBridge } from '../shared/engine'

declare global {
  interface Window {
    electron: ElectronAPI
    engine: EngineBridge
  }
}
