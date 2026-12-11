// Carga el addon del motor de audio y guarda si está disponible.
// No depende de Electron para poder probarse con Vitest.

import type {
  EngineCommand,
  EngineOutput,
  EngineProjectState,
  EngineStatus,
  EngineVersion,
  PreviewState,
  RecordingInput,
  RecordingState,
  Take,
  TransportState
} from '../../shared/engine'
import type { ExportFormat, ExportQuality, ExportSizes } from '../../shared/export'

/** Funciones que exporta soundsgood-addon.node. */
export interface EngineAddon {
  executeAsync?(projectId: string, command: EngineCommand): Promise<EngineProjectState>
  undoAsync?(projectId: string): Promise<EngineProjectState>
  redoAsync?(projectId: string): Promise<EngineProjectState>
  execute(projectId: string, command: EngineCommand): EngineProjectState
  undo(projectId: string): EngineProjectState
  redo(projectId: string): EngineProjectState
  getVersion(): EngineVersion
  startOutput(forceVirtual: boolean): EngineOutput
  openProject(projectId: string, folder: string): Promise<EngineProjectState>
  getProject(projectId: string): EngineProjectState
  saveProject(projectId: string, folder?: string): EngineProjectState
  closeProject(projectId: string): void
  listOpenProjects(): string[]
  getMixPeaks(projectId: string, count: number): Promise<Float32Array>
  exportProject(
    projectId: string,
    path: string,
    options: { format: ExportFormat; quality: ExportQuality },
    onProgress?: (fraction: number) => void
  ): Promise<{ bytes: number }>
  /** Pide cancelar la exportación en curso; false si no había ninguna. */
  cancelExport(): boolean
  estimateExport(projectId: string, format: ExportFormat): Promise<ExportSizes>
  importFile(projectId: string, path: string): Promise<EngineProjectState>
  copyClip(projectId: string, clipId: string): void
  hasCopiedClip(): boolean
  /** `trackId` vacío: el clip va en una pista nueva llamada `trackName`. */
  pasteClip(
    projectId: string,
    trackId: string,
    trackName: string,
    timelineStart: number
  ): Promise<EngineProjectState>
  getPeaks(projectId: string, sourceId: string, samplesPerPeak: number): Promise<Float32Array>
  setActiveProject(projectId: string): TransportState
  play(): TransportState
  pause(): TransportState
  seek(seconds: number): TransportState
  getTransport(): TransportState
  onTransport(callback: (state: TransportState) => void): void
  startRecording(simulated: boolean): RecordingInput
  stopRecording(): Take
  getRecording(): RecordingState
  onRecording(callback: (state: RecordingState) => void): void
  discardTake(takeId: string): void
  commitTake(projectId: string, takeId: string): Promise<EngineProjectState>
  previewFile(path: string): Promise<PreviewState>
  previewTake(takeId: string): Promise<PreviewState>
  previewPlay(): PreviewState
  previewPause(): PreviewState
  previewSeek(seconds: number): PreviewState
  previewStop(): PreviewState
  getPreview(): PreviewState
  onPreview(callback: (state: PreviewState) => void): void
  shutdown(): void
}

export interface EngineServiceDeps {
  fileExists: (path: string) => boolean
  loadAddon: (path: string) => unknown
  /** Usar la salida virtual aunque haya tarjeta de sonido (pruebas). */
  forceVirtualOutput?: boolean
  log?: (message: string) => void
}

export interface EngineService {
  status(): EngineStatus
  /** El addon cargado. Lanza un error si el motor no está disponible. */
  addon(): EngineAddon
}

function error_message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createEngineService(addonPath: string, deps: EngineServiceDeps): EngineService {
  let addon: EngineAddon | null = null
  let status: EngineStatus

  if (!deps.fileExists(addonPath)) {
    status = {
      available: false,
      error:
        `No se encontró el motor de audio en ${addonPath}. ` +
        'Compílalo con "npm run build:engine" dentro de editor/.'
    }
  } else {
    try {
      addon = deps.loadAddon(addonPath) as EngineAddon
      const version = addon.getVersion()

      // Sin salida de audio el motor igual sirve para importar y dibujar; solo no suena.
      let output: EngineOutput | null = null
      try {
        output = addon.startOutput(deps.forceVirtualOutput ?? false)
      } catch (error) {
        deps.log?.(`No se pudo iniciar la salida de audio: ${error_message(error)}`)
      }
      status = { available: true, version, output }
    } catch (error) {
      addon = null
      status = {
        available: false,
        error: `No se pudo cargar el motor de audio (${addonPath}): ${error_message(error)}`
      }
    }
  }

  return {
    status: () => status,
    addon: () => {
      if (addon === null) {
        throw new Error(status.available ? 'Motor no inicializado' : status.error)
      }
      return addon
    }
  }
}
