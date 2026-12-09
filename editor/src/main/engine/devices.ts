// Salida y micrófono elegidos en Configuración. No depende de Electron.

import type { EngineAddon } from './engine-service'

export interface SavedDevices {
  outputDevice: string
  inputDevice: string
}

/**
 * Al arrancar, pide al motor la salida y el micrófono guardados. Si alguno ya no
 * está conectado se queda el predeterminado de Windows (y la configuración no se
 * toca: si se vuelve a conectar, la siguiente vez se usa).
 */
export function applySavedDevices(
  addon: Pick<EngineAddon, 'setOutputDevice' | 'setInputDevice'>,
  saved: SavedDevices,
  log?: (message: string) => void
): void {
  const apply = (name: string, choose: (name: string) => unknown): void => {
    if (name === '') return
    try {
      choose(name)
    } catch (error) {
      log?.(error instanceof Error ? error.message : String(error))
    }
  }
  apply(saved.outputDevice, (name) => addon.setOutputDevice(name))
  apply(saved.inputDevice, (name) => addon.setInputDevice(name))
}
