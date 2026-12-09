// Tipos y canales de IPC del motor de audio, compartidos entre el proceso
// principal, el preload y el renderer. Las posiciones y duraciones van en
// samples, a `sampleRate` (48 000 en todos los proyectos).

import type {
  ExportFolder,
  ExportFormat,
  ExportProgress,
  ExportRequest,
  ExportResult,
  ExportSizes
} from './export'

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

/** Salidas y micrófonos de la computadora (Configuración → Audio y micrófono). */
export interface AudioDevices {
  outputs: string[]
  inputs: string[]
  /** El que usa Windows por defecto ('' si no hay). */
  defaultOutput: string
  defaultInput: string
  /** Los elegidos ('' = el predeterminado de Windows). */
  output: string
  input: string
}

export interface EngineSource {
  id: string
  fileName: string
  length: number
  channels: number
}

export interface EngineClip {
  speed: number
  echo: number
  reverb: number
  gainDb: number
  fadeIn: number
  fadeOut: number
  smoothFades: boolean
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
  | { type: 'set_clip_speed'; clipId: string; speed: number }
  | { type: 'set_clip_effects'; clipId: string; echo: number; reverb: number }
  | { type: 'set_clip_gain'; clipId: string; gainDb: number }
  | { type: 'set_clip_fades'; clipId: string; fadeIn: number; fadeOut: number; smooth: boolean }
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
  /** Hay cambios que todavía no se guardan en project.json. */
  dirty: boolean
  /** Archivos de audio/ que no se encontraron al abrir (sus clips suenan en silencio). */
  missingFiles: string[]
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

/** Micrófono abierto al empezar a grabar. */
export interface RecordingInput {
  deviceName: string
  /** true si es la entrada simulada (un tono de 440 Hz, solo en pruebas). */
  simulated: boolean
  sampleRate: number
  channels: number
}

/** Nivel y tiempo de la grabación en curso (~30 avisos por segundo). */
export interface RecordingState {
  recording: boolean
  /** RMS del último bloque, 0 – 1. */
  level: number
  /** Samples grabados, a `sampleRate` (la del micrófono). */
  position: number
  sampleRate: number
}

/** Una grabación terminada que todavía no se usa ni se descarta. */
export interface Take {
  id: string
  /** Samples, a `sampleRate` (la del micrófono). */
  length: number
  sampleRate: number
  channels: number
}

/** Vista previa ("¿Suena bien?" y "Elegir sonidos"). Posiciones a 48 kHz. */
export interface PreviewState {
  playing: boolean
  position: number
  length: number
  sampleRate: number
}

export interface SaveOptions {
  onlyIfDirty?: boolean
}

/** Barras de la miniatura de cada proyecto (meta.json → peaks). */
export const THUMBNAIL_PEAKS = 60

/** Cada cuánto se guarda solo un proyecto con cambios (si el autoguardado está activado). */
export const AUTOSAVE_INTERVAL_MS = 5000

/** Formatos que el motor sabe leer (para el diálogo de abrir). */
export const AUDIO_EXTENSIONS = ['wav', 'flac', 'ogg', 'mp3', 'aif', 'aiff']

export const ENGINE_CHANNELS = {
  status: 'engine:status',
  listDevices: 'engine:list-devices',
  setOutputDevice: 'engine:set-output-device',
  setInputDevice: 'engine:set-input-device',
  execute: 'engine:execute',
  undo: 'engine:undo',
  redo: 'engine:redo',
  openProject: 'engine:open-project',
  saveProject: 'engine:save-project',
  closeProject: 'engine:close-project',
  importFile: 'engine:import-file',
  chooseAndImport: 'engine:choose-and-import',
  getPeaks: 'engine:get-peaks',
  setActiveProject: 'engine:set-active-project',
  play: 'engine:play',
  pause: 'engine:pause',
  seek: 'engine:seek',
  transport: 'engine:transport',
  startRecording: 'engine:start-recording',
  stopRecording: 'engine:stop-recording',
  discardTake: 'engine:discard-take',
  commitTake: 'engine:commit-take',
  recording: 'engine:recording',
  previewFile: 'engine:preview-file',
  previewTake: 'engine:preview-take',
  previewPlay: 'engine:preview-play',
  previewPause: 'engine:preview-pause',
  previewSeek: 'engine:preview-seek',
  previewStop: 'engine:preview-stop',
  preview: 'engine:preview',
  estimateExport: 'engine:estimate-export',
  exportProject: 'engine:export-project',
  cancelExport: 'engine:cancel-export',
  exportProgress: 'engine:export-progress',
  defaultExportFolder: 'engine:default-export-folder',
  chooseExportFolder: 'engine:choose-export-folder',
  showExportedFile: 'engine:show-exported-file'
} as const

/** API del motor que el preload expone en `window.engine`. */
export interface EngineBridge {
  execute(projectId: string, command: EngineCommand): Promise<EngineProjectState>
  undo(projectId: string): Promise<EngineProjectState>
  redo(projectId: string): Promise<EngineProjectState>
  getStatus(): Promise<EngineStatus>
  /** Busca las salidas y micrófonos de la computadora. */
  listDevices(): Promise<AudioDevices>
  /** Cambia la salida ('' = predeterminada). Rechaza con un error claro si no existe. */
  setOutputDevice(name: string): Promise<EngineOutput>
  /** Elige el micrófono para las siguientes grabaciones ('' = predeterminado). */
  setInputDevice(name: string): Promise<void>
  /** Abre el proyecto en el motor, leyendo su project.json (si ya estaba abierto, regresa su estado). */
  openProject(projectId: string): Promise<EngineProjectState>
  /**
   * Guarda project.json y actualiza la duración y la miniatura en meta.json.
   * Con `onlyIfDirty` no hace nada si no hay cambios. Regresa null si no guardó
   * (sin cambios o el proyecto no está abierto).
   */
  saveProject(projectId: string, options?: SaveOptions): Promise<EngineProjectState | null>
  /** Guarda (si hay cambios) y quita el proyecto del motor. */
  closeProject(projectId: string): Promise<void>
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
  /** Abre el micrófono y empieza a grabar una toma. */
  startRecording(): Promise<RecordingInput>
  /** Termina la toma; queda pendiente hasta usarla o descartarla. */
  stopRecording(): Promise<Take>
  /** Borra la toma ("descartar y regrabar"). */
  discardTake(takeId: string): Promise<void>
  /** "Usar": mueve la toma a audio/ del proyecto y la agrega como pista nueva. */
  commitTake(projectId: string, takeId: string): Promise<EngineProjectState>
  /** Escucha el nivel y el tiempo de la grabación. Regresa la función para dejar de escuchar. */
  onRecording(listener: (state: RecordingState) => void): () => void
  /** Carga un archivo en la vista previa y lo reproduce. */
  previewFile(path: string): Promise<PreviewState>
  /** Carga una toma en la vista previa y la reproduce. */
  previewTake(takeId: string): Promise<PreviewState>
  previewPlay(): Promise<PreviewState>
  previewPause(): Promise<PreviewState>
  previewSeek(seconds: number): Promise<PreviewState>
  /** Quita el audio de la vista previa. */
  previewStop(): Promise<PreviewState>
  /** Escucha la vista previa (~30 avisos por segundo mientras suena). */
  onPreview(listener: (state: PreviewState) => void): () => void
  /** Tamaño aproximado (bytes) de cada nivel de un formato. */
  estimateExport(projectId: string, format: ExportFormat): Promise<ExportSizes>
  /** Exporta la mezcla ("Exportar ahora"). El avance llega por onExportProgress. */
  exportProject(request: ExportRequest): Promise<ExportResult>
  /** Pide cancelar la exportación en curso. */
  cancelExport(): Promise<boolean>
  onExportProgress(listener: (progress: ExportProgress) => void): () => void
  /** Carpeta de exportación por defecto: la carpeta de guardado de los proyectos. */
  defaultExportFolder(): Promise<ExportFolder>
  /** Diálogo para elegir otra carpeta. null si se canceló. */
  chooseExportFolder(current: string): Promise<ExportFolder | null>
  /** Abre el Explorador de archivos con el archivo exportado seleccionado. */
  showExportedFile(path: string): Promise<void>
  /** Ruta en disco de un archivo arrastrado a la ventana ('' si no viene del disco). */
  pathForFile(file: File): string
}
