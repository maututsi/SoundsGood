import { render, type RenderResult } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'

import type { EngineStatus } from '../../../shared/engine'
import { AppProviders, AppRoutes } from '../App'
import type { DataBackend } from '../data/backend'
import { createMemoryBackend } from '../data/memory-backend'
import { createMockData } from '../data/mock-data'
import { clearPeaksCache } from '../engine/usePeaks'
import type { AppData } from '../data/types'
import { createFakeBackend, type FakeBackend, type FakeBackendOptions } from './fake-backend'
import { createFakeEngine, type FakeEngine, type FakeEngineOptions } from './fake-engine'

/** Fecha fija de las pruebas: miércoles 9 de septiembre de 2026, 12:00. */
export const TEST_NOW = new Date(2026, 8, 9, 12, 0, 0)

export const ENGINE_OK: EngineStatus = {
  available: true,
  version: { engine: '0.1.0', juce: 'JUCE v9.0.3' },
  output: { deviceName: 'Bocinas (Windows Audio)', virtualDevice: false }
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
  /** Audios que "elige" el usuario en el diálogo del sistema (vacío = cancela). */
  chosenFiles?: string[]
  /** Si se define, empezar a grabar falla con este mensaje. */
  recordingError?: string
  /** Carpeta que "elige" el usuario en el diálogo de exportar (null = cancela). */
  nextExportFolder?: string | null
  /** También simula setInterval (para el autoguardado). */
  fakeIntervals?: boolean
  /** Cuenta, biblioteca y Tus audios del servidor (por defecto, con sesión de Jason Duval). */
  server?: FakeBackendOptions
  /** Salidas y micrófonos del motor falso. */
  devices?: FakeEngineOptions['devices']
}

export interface RenderAppResult extends RenderResult {
  backend: DataBackend
  engine: FakeEngine
  server: FakeBackend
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
  nextSaveFolder,
  chosenFiles,
  recordingError,
  nextExportFolder,
  fakeIntervals = false,
  server: serverOptions,
  devices
}: RenderAppOptions = {}): RenderAppResult {
  vi.useFakeTimers({
    toFake: fakeIntervals ? ['Date', 'setInterval', 'clearInterval'] : ['Date']
  })
  vi.setSystemTime(TEST_NOW)

  clearPeaksCache()
  const fakeEngine = createFakeEngine({
    status: engine,
    chosenFiles,
    recordingError,
    nextExportFolder,
    devices
  })
  vi.stubGlobal('engine', fakeEngine)
  const server = createFakeBackend(serverOptions)
  vi.stubGlobal('account', server.account)
  vi.stubGlobal('sounds', server.sounds)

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
  return { ...result, backend, engine: fakeEngine, server }
}
