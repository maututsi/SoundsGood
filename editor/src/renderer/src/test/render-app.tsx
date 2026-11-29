import { render, type RenderResult } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'

import type { EngineStatus } from '../../../shared/engine'
import { AppProviders, AppRoutes } from '../App'
import type { DataBackend } from '../data/backend'
import { createMemoryBackend } from '../data/memory-backend'
import { createMockData } from '../data/mock-data'
import type { AppData } from '../data/types'

/** Fecha fija de las pruebas: miércoles 9 de septiembre de 2026, 12:00. */
export const TEST_NOW = new Date(2026, 8, 9, 12, 0, 0)

export const ENGINE_OK: EngineStatus = {
  available: true,
  version: { engine: '0.1.0', juce: 'JUCE v9.0.3' }
}

export interface RenderAppOptions {
  route?: string
  data?: Partial<AppData>
  openProjectIds?: string[]
  engine?: EngineStatus | Error
  /** Reemplaza métodos del backend en memoria (p. ej. para simular fallos). */
  backend?: Partial<DataBackend>
  /** Carpeta que "elige" el usuario en el diálogo de la carpeta de guardado. */
  nextSaveFolder?: string | null
}

export interface RenderAppResult extends RenderResult {
  backend: DataBackend
}

/**
 * Monta la app completa (layout, rutas y estado) con un backend en memoria
 * que empieza con los mismos datos que la pantalla. Fija la fecha en TEST_NOW
 * para que los textos relativos ("hace 2 horas") sean estables.
 */
export function renderApp({
  route = '/',
  data,
  openProjectIds = ['p1', 'p2'],
  engine = ENGINE_OK,
  backend: overrides,
  nextSaveFolder
}: RenderAppOptions = {}): RenderAppResult {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(TEST_NOW)

  vi.stubGlobal('engine', {
    getStatus: () => (engine instanceof Error ? Promise.reject(engine) : Promise.resolve(engine))
  })

  const initialData: AppData = { ...createMockData(TEST_NOW), ...data }
  const backend: DataBackend = {
    ...createMemoryBackend({
      projects: initialData.projects,
      trash: initialData.trash,
      settingsState: {
        settings: initialData.settings,
        saveFolderLabel: initialData.saveFolderLabel
      },
      nextSaveFolder,
      now: () => new Date()
    }),
    ...overrides
  }

  const result = render(
    <MemoryRouter initialEntries={[route]}>
      <AppProviders
        backend={backend}
        initialData={initialData}
        initialOpenProjectIds={openProjectIds}
      >
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>
  )
  return { ...result, backend }
}
