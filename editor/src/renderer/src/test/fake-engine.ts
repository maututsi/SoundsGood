// Motor de audio falso para las pruebas del renderer: mismo contrato que
// window.engine, en memoria. Importar agrega una pista de `secondsPerImport`
// segundos y el transporte avisa a los que escuchan, como el real.

import { vi } from 'vitest'

import type {
  EngineBridge,
  EngineProjectState,
  EngineStatus,
  TransportState
} from '../../../shared/engine'

const SAMPLE_RATE = 48000

export interface FakeEngineOptions {
  status: EngineStatus | Error
  /** Rutas que "elige" el usuario en el diálogo de "Elige un sonido" (vacío = cancela). */
  chosenFiles?: string[]
  secondsPerImport?: number
}

export interface FakeEngine extends EngineBridge {
  /** Simula un aviso del hilo del motor (p. ej. la posición avanzando). */
  emit(state: Partial<TransportState>): void
  projects: Map<string, EngineProjectState>
}

export function createFakeEngine(options: FakeEngineOptions): FakeEngine {
  const projects = new Map<string, EngineProjectState>()
  const listeners = new Set<(state: TransportState) => void>()
  const secondsPerImport = options.secondsPerImport ?? 2
  let transport: TransportState = {
    projectId: '',
    playing: false,
    position: 0,
    length: 0,
    sampleRate: SAMPLE_RATE
  }
  let ids = 0

  function project(projectId: string): EngineProjectState {
    let state = projects.get(projectId)
    if (!state) {
      state = { id: projectId, sampleRate: SAMPLE_RATE, length: 0, sources: [], tracks: [] }
      projects.set(projectId, state)
    }
    return state
  }

  function update(changes: Partial<TransportState>): TransportState {
    transport = { ...transport, ...changes }
    listeners.forEach((listener) => listener(transport))
    return transport
  }

  async function importFile(projectId: string, path: string): Promise<EngineProjectState> {
    const fileName = path.split(/[\\/]/).pop() ?? path
    if (!/\.(wav|flac|ogg|mp3|aiff?)$/i.test(fileName)) {
      throw new Error(`No se pudo abrir ${fileName}. Usa un archivo WAV, FLAC, OGG, AIFF o MP3.`)
    }
    const current = project(projectId)
    const length = secondsPerImport * SAMPLE_RATE
    const sourceId = `src-${++ids}`
    const next: EngineProjectState = {
      ...current,
      length: Math.max(current.length, length),
      sources: [...current.sources, { id: sourceId, fileName, length, channels: 2 }],
      tracks: [
        ...current.tracks,
        {
          id: `trk-${++ids}`,
          name: fileName,
          muted: false,
          clips: [{ id: `clp-${++ids}`, sourceId, timelineStart: 0, sourceStart: 0, length }]
        }
      ]
    }
    projects.set(projectId, next)
    if (transport.projectId === projectId) update({ length: next.length })
    return next
  }

  const engine: FakeEngine = {
    projects,
    getStatus: () =>
      options.status instanceof Error
        ? Promise.reject(options.status)
        : Promise.resolve(options.status),
    openProject: vi.fn(async (projectId: string) => project(projectId)),
    importFile: vi.fn(importFile),
    chooseAndImport: vi.fn(async (projectId: string) => {
      let state: EngineProjectState | null = null
      for (const path of options.chosenFiles ?? []) state = await importFile(projectId, path)
      return state
    }),
    getPeaks: vi.fn(async () => new Float32Array([-0.5, 0.5, -0.2, 0.3])),
    setActiveProject: vi.fn(async (projectId: string) =>
      update({ projectId, playing: false, position: 0, length: project(projectId).length })
    ),
    play: vi.fn(async () => update({ playing: transport.length > 0 })),
    pause: vi.fn(async () => update({ playing: false })),
    seek: vi.fn(async (seconds: number) =>
      update({
        position: Math.min(transport.length, Math.max(0, Math.round(seconds * SAMPLE_RATE)))
      })
    ),
    onTransport: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    pathForFile: (file: File) => `C:\\Audio\\${file.name}`,
    emit: (changes) => {
      update(changes)
    }
  }
  return engine
}
