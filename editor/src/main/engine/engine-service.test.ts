import { describe, expect, it, vi } from 'vitest'

import { createEngineService } from './engine-service'

const ADDON_PATH = 'C:/app/resources/engine/soundsgood-addon.node'
const VERSION = { engine: '0.1.0', juce: 'JUCE v9.0.3' }
const OUTPUT = { deviceName: 'Bocinas (Windows Audio)', virtualDevice: false }

function fakeAddon(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { getVersion: () => VERSION, startOutput: vi.fn(() => OUTPUT), ...overrides }
}

describe('createEngineService', () => {
  it('carga el addon, inicia la salida y reporta versión y dispositivo', () => {
    const addon = fakeAddon()
    const loadAddon = vi.fn(() => addon)
    const service = createEngineService(ADDON_PATH, { fileExists: () => true, loadAddon })

    expect(loadAddon).toHaveBeenCalledWith(ADDON_PATH)
    expect(addon.startOutput).toHaveBeenCalledWith(false)
    expect(service.status()).toEqual({ available: true, version: VERSION, output: OUTPUT })
    expect(service.addon().getVersion()).toEqual(VERSION)
  })

  it('pide la salida virtual cuando se indica', () => {
    const addon = fakeAddon()
    createEngineService(ADDON_PATH, {
      fileExists: () => true,
      loadAddon: () => addon,
      forceVirtualOutput: true
    })
    expect(addon.startOutput).toHaveBeenCalledWith(true)
  })

  it('si la salida de audio falla, el motor sigue disponible sin salida', () => {
    const log = vi.fn()
    const service = createEngineService(ADDON_PATH, {
      fileExists: () => true,
      loadAddon: () =>
        fakeAddon({
          startOutput: () => {
            throw new Error('Dispositivo ocupado')
          }
        }),
      log
    })

    expect(service.status()).toEqual({ available: true, version: VERSION, output: null })
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Dispositivo ocupado'))
  })

  it('explica cómo compilar el motor si falta el .node', () => {
    const loadAddon = vi.fn()
    const service = createEngineService(ADDON_PATH, { fileExists: () => false, loadAddon })
    const status = service.status()

    expect(loadAddon).not.toHaveBeenCalled()
    expect(status.available).toBe(false)
    if (!status.available) {
      expect(status.error).toContain(ADDON_PATH)
      expect(status.error).toContain('npm run build:engine')
    }
  })

  it('incluye el error original si el addon no se puede cargar', () => {
    const service = createEngineService(ADDON_PATH, {
      fileExists: () => true,
      loadAddon: () => {
        throw new Error('The specified module could not be found.')
      }
    })
    const status = service.status()

    expect(status.available).toBe(false)
    if (!status.available) {
      expect(status.error).toContain('The specified module could not be found.')
    }
  })

  it('addon() lanza el mismo error cuando el motor no está disponible', () => {
    const service = createEngineService(ADDON_PATH, { fileExists: () => false, loadAddon: vi.fn() })

    expect(() => service.addon()).toThrow('npm run build:engine')
  })
})
