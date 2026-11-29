// Motor de audio falso para las pruebas del renderer: mismo contrato que
// window.engine, en memoria. Importar agrega una pista de `secondsPerImport`
// segundos y el transporte avisa a los que escuchan, como el real.

import { vi } from 'vitest'

import type {
  EngineCommand,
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
      state = {
        canUndo: false,
        canRedo: false,
        id: projectId,
        sampleRate: SAMPLE_RATE,
        length: 0,
        sources: [],
        tracks: []
      }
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
    histories.delete(projectId)
    const current = project(projectId)
    const length = secondsPerImport * SAMPLE_RATE
    const sourceId = `src-${++ids}`
    const next: EngineProjectState = {
      ...current,
      canUndo: false,
      canRedo: false,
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

  const histories = new Map<string, { past: EngineProjectState[]; future: EngineProjectState[] }>()
  function history(id: string): { past: EngineProjectState[]; future: EngineProjectState[] } {
    if (!histories.has(id)) histories.set(id, { past: [], future: [] })
    return histories.get(id)!
  }
  function publish(id: string, next: EngineProjectState): EngineProjectState {
    next.length = Math.max(
      0,
      ...next.tracks.flatMap((t) => t.clips.map((c) => c.timelineStart + c.length))
    )
    next.canUndo = history(id).past.length > 0
    next.canRedo = history(id).future.length > 0
    projects.set(id, next)
    if (transport.projectId === id)
      update({ length: next.length, position: Math.min(transport.position, next.length) })
    return next
  }
  const engine: FakeEngine = {
    execute: vi.fn(async (id: string, command: EngineCommand) => {
      const current = project(id)
      const next = structuredClone(current)
      const track =
        'trackId' in command ? next.tracks.find((t) => t.id === command.trackId) : undefined
      const owner =
        'clipId' in command
          ? next.tracks.find((t) => t.clips.some((c) => c.id === command.clipId))
          : undefined
      const clip =
        'clipId' in command ? owner?.clips.find((c) => c.id === command.clipId) : undefined
      switch (command.type) {
        case 'add_track':
          next.tracks.push({ id: 'trk-' + ++ids, name: command.name, muted: false, clips: [] })
          break
        case 'remove_track':
          next.tracks = next.tracks.filter((t) => t.id !== command.trackId)
          break
        case 'set_track_mute':
          if (track) track.muted = command.muted
          break
        case 'remove_clip':
          if (owner) owner.clips = owner.clips.filter((c) => c.id !== command.clipId)
          break
        case 'move_clip':
          if (clip && owner && track) {
            owner.clips = owner.clips.filter((c) => c.id !== clip.id)
            clip.timelineStart = command.timelineStart
            track.clips.push(clip)
          }
          break
        case 'split_clip':
          if (
            !clip ||
            !owner ||
            command.at <= clip.timelineStart ||
            command.at >= clip.timelineStart + clip.length
          )
            throw Error('Corte inválido')
          {
            const left = command.at - clip.timelineStart
            owner.clips.push({
              ...clip,
              id: 'clp-' + ++ids,
              timelineStart: command.at,
              sourceStart: clip.sourceStart + left,
              length: clip.length - left
            })
            clip.length = left
          }
          break
        case 'add_clip':
          if (track)
            track.clips.push({
              id: 'clp-' + ++ids,
              sourceId: command.sourceId,
              timelineStart: command.timelineStart,
              sourceStart: command.sourceStart,
              length: command.sourceEnd - command.sourceStart
            })
          break
      }
      history(id).past.push(structuredClone(current))
      history(id).future = []
      return publish(id, next)
    }),
    undo: vi.fn(async (id: string) => {
      const h = history(id),
        previous = h.past.pop()
      if (!previous) return project(id)
      h.future.push(structuredClone(project(id)))
      return publish(id, previous)
    }),
    redo: vi.fn(async (id: string) => {
      const h = history(id),
        next = h.future.pop()
      if (!next) return project(id)
      h.past.push(structuredClone(project(id)))
      return publish(id, next)
    }),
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
