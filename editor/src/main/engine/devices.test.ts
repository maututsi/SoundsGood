import { describe, expect, it, vi, type Mock } from 'vitest'

import { applySavedDevices } from './devices'

interface FakeAddon {
  setOutputDevice: Mock<(name: string) => { deviceName: string; virtualDevice: boolean }>
  setInputDevice: Mock<(name: string) => void>
}

function fakeAddon(available: { outputs: string[]; inputs: string[] }): FakeAddon {
  return {
    setOutputDevice: vi.fn((name: string) => {
      if (!available.outputs.includes(name))
        throw new Error(`No se encontró la salida de audio "${name}".`)
      return { deviceName: name, virtualDevice: false }
    }),
    setInputDevice: vi.fn((name: string) => {
      if (!available.inputs.includes(name))
        throw new Error(`No se encontró el micrófono "${name}".`)
    })
  }
}

describe('applySavedDevices', () => {
  it('pide al motor la salida y el micrófono guardados', () => {
    const addon = fakeAddon({ outputs: ['Audífonos'], inputs: ['USB'] })
    applySavedDevices(addon, { outputDevice: 'Audífonos', inputDevice: 'USB' })

    expect(addon.setOutputDevice).toHaveBeenCalledWith('Audífonos')
    expect(addon.setInputDevice).toHaveBeenCalledWith('USB')
  })

  it('con los predeterminados no le pide nada al motor', () => {
    const addon = fakeAddon({ outputs: [], inputs: [] })
    applySavedDevices(addon, { outputDevice: '', inputDevice: '' })

    expect(addon.setOutputDevice).not.toHaveBeenCalled()
    expect(addon.setInputDevice).not.toHaveBeenCalled()
  })

  it('si uno ya no está conectado lo anota y sigue con el otro', () => {
    const addon = fakeAddon({ outputs: [], inputs: ['USB'] })
    const log = vi.fn()
    applySavedDevices(addon, { outputDevice: 'Bocina vieja', inputDevice: 'USB' }, log)

    expect(log).toHaveBeenCalledWith('No se encontró la salida de audio "Bocina vieja".')
    expect(addon.setInputDevice).toHaveBeenCalledWith('USB')
  })
})
