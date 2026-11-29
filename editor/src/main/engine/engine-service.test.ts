import { describe, expect, it, vi } from 'vitest'

import { createEngineService } from './engine-service'

const ADDON_PATH = 'C:/app/resources/engine/soundsgood-addon.node'
const VERSION = { engine: '0.1.0', juce: 'JUCE v9.0.3' }

describe('createEngineService', () => {
  it('reporta la versión cuando el addon carga bien', () => {
    const loadAddon = vi.fn(() => ({ getVersion: () => VERSION }))
    const service = createEngineService(ADDON_PATH, { fileExists: () => true, loadAddon })

    expect(loadAddon).toHaveBeenCalledWith(ADDON_PATH)
    expect(service.status()).toEqual({ available: true, version: VERSION })
    expect(service.addon().getVersion()).toEqual(VERSION)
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
