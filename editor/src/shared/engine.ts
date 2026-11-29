// Tipos y canales de IPC del motor de audio, compartidos entre el proceso
// principal, el preload y el renderer. Las posiciones y duraciones van en
// samples, a `sampleRate` (48 000 en todos los proyectos).

export interface EngineVersion {
  /** Versión del motor (project() en audio-engine/CMakeLists.txt), p. ej. "0.1.0". */
  engine: string
  /** Versión de JUCE, p. ej. "JUCE v9.0.3". */
  juce: string
}

export type EngineStatus =
  | { available: true; version: EngineVersion; output: EngineOutput | null }
  | { available: false; error: string }

export interface EngineOutput {
  deviceName: string
  /** true si no hay tarjeta de sonido y el motor avanza con un reloj virtual. */
  virtualDevice: boolean
}

export interface EngineSource {
  id: string
  fileName: string
  length: number
  channels: number
}

export interface EngineClip {
  id: string
  sourceId: string
  timelineStart: number
  sourceStart: number
  length: number
}

export interface EngineTrack {
  id: string
  name: string
  muted: boolean
  clips: EngineClip[]
}

export type EngineCommand =
  | { type: 'add_track'; name: string }
  | { type: 'remove_track'; trackId: string }
  | { type: 'set_track_mute'; trackId: string; muted: boolean }
  | {
      type: 'add_clip'
      trackId: string
      sourceId: string
      timelineStart: number
      sourceStart: number
      sourceEnd: number
    }
  | { type: 'remove_clip'; clipId: string }
  | { type: 'move_clip'; clipId: string; trackId: string; timelineStart: number }
  | { type: 'split_clip'; clipId: string; at: number }

export interface EngineProjectState {
  canUndo: boolean
  canRedo: boolean
  id: string
  sampleRate: number
  length: number
  sources: EngineSource[]
  tracks: EngineTrack[]
}

export interface TransportState {
  /** Proyecto que suena (vacío en las notificaciones del hilo del motor). */
  projectId: string
  playing: boolean
  position: number
  length: number
  sampleRate: number
}

/** Formatos que el motor sabe leer (para el diálogo de abrir). */
export const AUDIO_EXTENSIONS = ['wav', 'flac', 'ogg', 'mp3', 'aif', 'aiff']

export const ENGINE_CHANNELS = {
  status: 'engine:status',
  execute: 'engine:execute',
  undo: 'engine:undo',
  redo: 'engine:redo',
  openProject: 'engine:open-project',
  importFile: 'engine:import-file',
  chooseAndImport: 'engine:choose-and-import',
  getPeaks: 'engine:get-peaks',
  setActiveProject: 'engine:set-active-project',
  play: 'engine:play',
  pause: 'engine:pause',
  seek: 'engine:seek',
  transport: 'engine:transport'
} as const

/** API del motor que el preload expone en `window.engine`. */
export interface EngineBridge {
  execute(projectId: string, command: EngineCommand): Promise<EngineProjectState>
  undo(projectId: string): Promise<EngineProjectState>
  redo(projectId: string): Promise<EngineProjectState>
  getStatus(): Promise<EngineStatus>
  /** Abre el proyecto en el motor (si ya estaba abierto, regresa su estado). */
  openProject(projectId: string): Promise<EngineProjectState>
  /** Importa un archivo como pista nueva. */
  importFile(projectId: string, path: string): Promise<EngineProjectState>
  /** Abre el diálogo para elegir audios y los importa. null si se canceló. */
  chooseAndImport(projectId: string): Promise<EngineProjectState | null>
  /** Picos [mín, máx, …] de una fuente, uno por cada `samplesPerPeak` samples. */
  getPeaks(projectId: string, sourceId: string, samplesPerPeak: number): Promise<Float32Array>
  setActiveProject(projectId: string): Promise<TransportState>
  play(): Promise<TransportState>
  pause(): Promise<TransportState>
  seek(seconds: number): Promise<TransportState>
  /** Escucha los cambios del transporte (~30 por segundo mientras suena). Regresa la función para dejar de escuchar. */
  onTransport(listener: (state: TransportState) => void): () => void
  /** Ruta en disco de un archivo arrastrado a la ventana ('' si no viene del disco). */
  pathForFile(file: File): string
}
