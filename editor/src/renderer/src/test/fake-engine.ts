// Motor de audio falso para las pruebas del renderer: mismo contrato que
// window.engine, en memoria. Importar agrega una pista de `secondsPerImport`
// segundos y el transporte, la vista previa y la grabación avisan a los que
// escuchan, como el real.

import { vi } from 'vitest'

import type {
  EngineClip,
  EngineCommand,
  EngineBridge,
  EngineSource,
  EngineProjectState,
  EngineStatus,
  PreviewState,
  RecordingState,
  Take,
  TransportState
} from '../../../shared/engine'
import type { ExportFormat, ExportProgress, ExportSizes } from '../../../shared/export'

const SAMPLE_RATE = 48000

export interface FakeEngineOptions {
  status: EngineStatus | Error
  /** Rutas que "elige" el usuario en el diálogo de "Elige un sonido" (vacío = cancela). */
  chosenFiles?: string[]
  secondsPerImport?: number
  /** Duración de cada toma grabada. */
  secondsPerTake?: number
  /** Si se define, startRecording falla con este mensaje (p. ej. sin micrófono). */
  recordingError?: string
  /** Duración (segundos) de lo que se carga en la vista previa. */
  previewSeconds?: number
  /** Carpeta que "elige" el usuario en el diálogo de exportar (null = cancela). */
  nextExportFolder?: string | null
}

/** Carpeta de exportación por defecto del motor falso. */
export const FAKE_EXPORT_FOLDER = {
  path: 'C:\\Users\\Prueba\\Documents\\SoundsGood',
  label: 'Documentos > SoundsGood'
}

export interface FakeEngine extends EngineBridge {
  /** Simula un aviso del hilo del motor (p. ej. la posición avanzando). */
  emit(state: Partial<TransportState>): void
  /** Simula un aviso de la grabación (nivel y tiempo). */
  emitRecording(state: Partial<RecordingState>): void
  /** Simula un aviso de la vista previa. */
  emitPreview(state: Partial<PreviewState>): void
  projects: Map<string, EngineProjectState>
  /** Tomas pendientes (ni usadas ni descartadas). */
  takes: Map<string, Take>
  /** Proyectos abiertos en el motor (los cerrados conservan su estado, como si se hubieran guardado). */
  open: Set<string>
  /** Cuántas veces se escribió el project.json de cada proyecto. */
  saves: Map<string, number>
  /** Simula que al abrir faltan estos archivos de audio. */
  setMissingFiles(projectId: string, files: string[]): void
  /** Simula un aviso de avance de la exportación. */
  emitExportProgress(progress: ExportProgress): void
  /** Lo que se copió con copyClip (null si nada). */
  readonly copied: { projectId: string; clip: EngineClip; source: EngineSource } | null
}

/** Tamaños como los del motor: WAV exacto; FLAC ~60 % de WAV; OGG por su bitrate nominal. */
export function fakeExportSizes(format: ExportFormat, lengthSamples: number): ExportSizes {
  const seconds = lengthSamples / SAMPLE_RATE
  const wav = (bits: number): number => 44 + lengthSamples * 2 * (bits / 8)
  if (format === 'wav') return { light: wav(16), recommended: wav(24), maximum: wav(32) }
  if (format === 'flac')
    return {
      light: Math.round(wav(16) * 0.6),
      recommended: Math.round(wav(24) * 0.6),
      maximum: Math.round(wav(24) * 0.55)
    }
  return {
    light: Math.round((seconds * 128000) / 8),
    recommended: Math.round((seconds * 192000) / 8),
    maximum: Math.round((seconds * 256000) / 8)
  }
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
  const recordingListeners = new Set<(state: RecordingState) => void>()
  const previewListeners = new Set<(state: PreviewState) => void>()
  const exportListeners = new Set<(progress: ExportProgress) => void>()
  let recordingState: RecordingState = {
    recording: false,
    level: 0,
    position: 0,
    sampleRate: SAMPLE_RATE
  }
  let previewState: PreviewState = {
    playing: false,
    position: 0,
    length: 0,
    sampleRate: SAMPLE_RATE
  }
  const takes = new Map<string, Take>()
  let takeIds = 0

  function updateRecording(changes: Partial<RecordingState>): RecordingState {
    recordingState = { ...recordingState, ...changes }
    recordingListeners.forEach((listener) => listener(recordingState))
    return recordingState
  }

  function updatePreview(changes: Partial<PreviewState>): PreviewState {
    previewState = { ...previewState, ...changes }
    previewListeners.forEach((listener) => listener(previewState))
    return previewState
  }

  const open = new Set<string>()
  const saves = new Map<string, number>()

  function project(projectId: string): EngineProjectState {
    let state = projects.get(projectId)
    if (!state) {
      state = {
        canUndo: false,
        canRedo: false,
        dirty: false,
        missingFiles: [],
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
    return addTrack(projectId, fileName, fileName, secondsPerImport * SAMPLE_RATE)
  }

  function addTrack(
    projectId: string,
    fileName: string,
    trackName: string,
    length: number
  ): EngineProjectState {
    histories.delete(projectId)
    const current = project(projectId)
    const sourceId = `src-${++ids}`
    const next: EngineProjectState = {
      ...current,
      canUndo: false,
      canRedo: false,
      dirty: true,
      length: Math.max(current.length, length),
      sources: [...current.sources, { id: sourceId, fileName, length, channels: 2 }],
      tracks: [
        ...current.tracks,
        {
          id: `trk-${++ids}`,
          name: trackName,
          muted: false,
          clips: [
            {
              speed: 1,
              echo: 0,
              reverb: 0,
              gainDb: 0,
              fadeIn: 0,
              fadeOut: 0,
              smoothFades: false,
              id: `clp-${++ids}`,
              sourceId,
              timelineStart: 0,
              sourceStart: 0,
              length
            }
          ]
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
    next.dirty = true
    projects.set(id, next)
    if (transport.projectId === id)
      update({ length: next.length, position: Math.min(transport.position, next.length) })
    return next
  }
  let copied: FakeEngine['copied'] = null
  const engine: FakeEngine = {
    get copied() {
      return copied
    },
    copyClip: vi.fn(async (projectId: string, clipId: string) => {
      const current = project(projectId)
      const clip = current.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId)
      const source = current.sources.find((s) => s.id === clip?.sourceId)
      if (!clip || !source) throw new Error(`No se encontró el clip ${clipId}.`)
      copied = { projectId, clip: structuredClone(clip), source: { ...source } }
    }),
    // Como el motor: en otro proyecto el audio se suma como fuente nueva; se puede deshacer.
    pasteClip: vi.fn(async (id: string, target) => {
      if (!copied) throw new Error('No hay ningún clip copiado.')
      const current = project(id)
      const next = structuredClone(current)
      let sourceId = copied.clip.sourceId
      if (copied.projectId !== id) {
        sourceId = `src-${++ids}`
        next.sources.push({ ...copied.source, id: sourceId })
      }
      let track = next.tracks.find((t) => t.id === target.trackId)
      if (!track) {
        if (target.trackId) throw new Error('La pista no existe')
        track = { id: 'trk-' + ++ids, name: target.trackName, muted: false, clips: [] }
        next.tracks.push(track)
      }
      track.clips.push({
        ...copied.clip,
        id: 'clp-' + ++ids,
        sourceId,
        timelineStart: target.timelineStart
      })
      history(id).past.push(structuredClone(current))
      history(id).future = []
      return publish(id, next)
    }),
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
        case 'set_clip_gain':
          if (clip) clip.gainDb = command.gainDb
          break
        case 'set_clip_speed':
          if (clip) {
            clip.length = Math.round((clip.length * clip.speed) / command.speed)
            clip.sourceStart = Math.round((clip.sourceStart * clip.speed) / command.speed)
            clip.speed = command.speed
          }
          break
        case 'set_clip_effects':
          if (clip) {
            clip.echo = command.echo
            clip.reverb = command.reverb
          }
          break
        case 'set_clip_fades':
          if (clip) {
            clip.fadeIn = command.fadeIn
            clip.fadeOut = command.fadeOut
            clip.smoothFades = command.smooth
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
              speed: 1,
              echo: 0,
              reverb: 0,
              gainDb: 0,
              fadeIn: 0,
              fadeOut: 0,
              smoothFades: false,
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
    openProject: vi.fn(async (projectId: string) => {
      open.add(projectId)
      return project(projectId)
    }),
    saveProject: vi.fn(async (projectId: string, options?: { onlyIfDirty?: boolean }) => {
      if (!open.has(projectId)) return null
      const current = project(projectId)
      if (options?.onlyIfDirty && !current.dirty) return null
      saves.set(projectId, (saves.get(projectId) ?? 0) + 1)
      const saved = { ...current, dirty: false }
      projects.set(projectId, saved)
      return saved
    }),
    closeProject: vi.fn(async (projectId: string) => {
      if (!open.has(projectId)) return
      if (project(projectId).dirty) await engine.saveProject(projectId, { onlyIfDirty: true })
      open.delete(projectId)
      histories.delete(projectId)
      if (transport.projectId === projectId)
        update({ projectId: '', playing: false, position: 0, length: 0 })
    }),
    open,
    saves,
    setMissingFiles: (projectId, files) => {
      projects.set(projectId, { ...project(projectId), missingFiles: files })
    },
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
    pathForFile: vi.fn((file: File) => `C:\\Audio\\${file.name}`),
    emit: (changes) => {
      update(changes)
    },

    takes,
    startRecording: vi.fn(async () => {
      if (options.recordingError) throw new Error(options.recordingError)
      if (recordingState.recording) throw new Error('Ya se está grabando.')
      update({ playing: false })
      updatePreview({ playing: false, position: 0, length: 0 })
      updateRecording({ recording: true, level: 0, position: 0 })
      return {
        deviceName: 'Micrófono (prueba)',
        simulated: true,
        sampleRate: SAMPLE_RATE,
        channels: 1
      }
    }),
    stopRecording: vi.fn(async () => {
      if (!recordingState.recording) throw new Error('No se está grabando.')
      updateRecording({ recording: false, level: 0 })
      const take: Take = {
        id: `toma-${++takeIds}`,
        length: (options.secondsPerTake ?? 3) * SAMPLE_RATE,
        sampleRate: SAMPLE_RATE,
        channels: 1
      }
      takes.set(take.id, take)
      return take
    }),
    discardTake: vi.fn(async (takeId: string) => {
      takes.delete(takeId)
    }),
    commitTake: vi.fn(async (projectId: string, takeId: string) => {
      const take = takes.get(takeId)
      if (!take) throw new Error('No se encontró la grabación.')
      takes.delete(takeId)
      updatePreview({ playing: false, position: 0, length: 0 })
      return addTrack(projectId, 'Grabación.wav', 'Grabación', take.length)
    }),
    onRecording: (listener) => {
      recordingListeners.add(listener)
      return () => recordingListeners.delete(listener)
    },
    previewFile: vi.fn(async () =>
      updatePreview({
        playing: true,
        position: 0,
        length: Math.round((options.previewSeconds ?? 2) * SAMPLE_RATE)
      })
    ),
    previewTake: vi.fn(async (takeId: string) => {
      const take = takes.get(takeId)
      if (!take) throw new Error('No se encontró la grabación.')
      return updatePreview({ playing: true, position: 0, length: take.length })
    }),
    previewPlay: vi.fn(async () => updatePreview({ playing: previewState.length > 0 })),
    previewPause: vi.fn(async () => updatePreview({ playing: false })),
    previewSeek: vi.fn(async (seconds: number) =>
      updatePreview({
        position: Math.min(previewState.length, Math.max(0, Math.round(seconds * SAMPLE_RATE)))
      })
    ),
    previewStop: vi.fn(async () => updatePreview({ playing: false, position: 0, length: 0 })),
    onPreview: (listener) => {
      previewListeners.add(listener)
      return () => previewListeners.delete(listener)
    },
    estimateExport: vi.fn(async (id: string, format: ExportFormat) =>
      fakeExportSizes(format, project(id).length)
    ),
    // Avisa la mitad y el final, y regresa la ruta con la extensión del formato.
    exportProject: vi.fn(async (request) => {
      const length = project(request.projectId).length
      if (length === 0) throw new Error('El proyecto está vacío: no hay nada que exportar.')
      for (const fraction of [0.5, 1])
        for (const listener of exportListeners) listener({ projectId: request.projectId, fraction })
      return {
        status: 'done' as const,
        path: `${request.folder}\\${request.fileName}.${request.format}`,
        bytes: fakeExportSizes(request.format, length)[request.quality]
      }
    }),
    cancelExport: vi.fn(async () => false),
    onExportProgress: (listener) => {
      exportListeners.add(listener)
      return () => exportListeners.delete(listener)
    },
    defaultExportFolder: vi.fn(async () => FAKE_EXPORT_FOLDER),
    chooseExportFolder: vi.fn(async () =>
      options.nextExportFolder
        ? { path: options.nextExportFolder, label: options.nextExportFolder }
        : null
    ),
    showExportedFile: vi.fn(async () => undefined),
    emitExportProgress: (progress) => {
      for (const listener of exportListeners) listener(progress)
    },
    emitRecording: (changes) => {
      updateRecording(changes)
    },
    emitPreview: (changes) => {
      updatePreview(changes)
    }
  }
  return engine
}
