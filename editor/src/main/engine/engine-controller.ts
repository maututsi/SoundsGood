// Lo que el proceso principal hace con el motor cuando el renderer lo pide:
// abrir proyectos en su carpeta, importar audios (y guardar la nueva duración
// en meta.json), picos y transporte. No depende de Electron.

import type {
  EngineCommand,
  EngineProjectState,
  PreviewState,
  RecordingInput,
  Take,
  TransportState
} from '../../shared/engine'
import type { EngineAddon } from './engine-service'

export interface EngineControllerDeps {
  addon: () => EngineAddon
  projects: {
    folderOf(id: string): Promise<string>
    updateDuration(id: string, durationSeconds: number): Promise<unknown>
  }
  /** Muestra el diálogo para elegir audios; regresa las rutas (vacío si se canceló). */
  chooseAudioFiles: () => Promise<string[]>
  /** Grabar de la entrada simulada (un tono) en vez del micrófono: solo en pruebas. */
  simulatedInput?: boolean
}

export interface EngineController {
  execute(projectId: string, command: EngineCommand): Promise<EngineProjectState>
  undo(projectId: string): Promise<EngineProjectState>
  redo(projectId: string): Promise<EngineProjectState>
  openProject(projectId: string): Promise<EngineProjectState>
  importFile(projectId: string, path: string): Promise<EngineProjectState>
  chooseAndImport(projectId: string): Promise<EngineProjectState | null>
  getPeaks(projectId: string, sourceId: string, samplesPerPeak: number): Promise<Float32Array>
  setActiveProject(projectId: string): Promise<TransportState>
  play(): TransportState
  pause(): TransportState
  seek(seconds: number): TransportState
  startRecording(): RecordingInput
  stopRecording(): Take
  discardTake(takeId: string): void
  commitTake(projectId: string, takeId: string): Promise<EngineProjectState>
  previewFile(path: string): Promise<PreviewState>
  previewTake(takeId: string): Promise<PreviewState>
  previewPlay(): PreviewState
  previewPause(): PreviewState
  previewSeek(seconds: number): PreviewState
  previewStop(): PreviewState
}

export function createEngineController(deps: EngineControllerDeps): EngineController {
  async function open(projectId: string): Promise<EngineProjectState> {
    // Si el proyecto ya está abierto el motor ignora la carpeta y regresa su estado.
    return deps.addon().openProject(projectId, await deps.projects.folderOf(projectId))
  }

  async function importOne(projectId: string, path: string): Promise<EngineProjectState> {
    await open(projectId)
    const state = await deps.addon().importFile(projectId, path)
    await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
    return state
  }

  return {
    openProject: open,
    async execute(projectId, command) {
      await open(projectId)
      const state = deps.addon().execute(projectId, command)
      await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
      return state
    },
    async undo(projectId) {
      await open(projectId)
      const state = deps.addon().undo(projectId)
      await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
      return state
    },
    async redo(projectId) {
      await open(projectId)
      const state = deps.addon().redo(projectId)
      await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
      return state
    },

    importFile: importOne,

    async chooseAndImport(projectId) {
      const paths = await deps.chooseAudioFiles()
      let state: EngineProjectState | null = null
      // Uno por uno: cada archivo es una pista nueva, en el orden elegido.
      for (const path of paths) state = await importOne(projectId, path)
      return state
    },

    getPeaks: (projectId, sourceId, samplesPerPeak) =>
      deps.addon().getPeaks(projectId, sourceId, samplesPerPeak),

    async setActiveProject(projectId) {
      await open(projectId)
      return deps.addon().setActiveProject(projectId)
    },

    play: () => deps.addon().play(),
    pause: () => deps.addon().pause(),
    seek: (seconds) => deps.addon().seek(seconds),

    startRecording() {
      // No se graba encima de lo que suena: se pausan el proyecto y la vista previa.
      deps.addon().pause()
      deps.addon().previewStop()
      return deps.addon().startRecording(deps.simulatedInput ?? false)
    },
    stopRecording: () => deps.addon().stopRecording(),
    discardTake(takeId) {
      deps.addon().previewStop()
      deps.addon().discardTake(takeId)
    },
    async commitTake(projectId, takeId) {
      await open(projectId)
      const state = await deps.addon().commitTake(projectId, takeId)
      await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
      return state
    },
    previewFile(path) {
      deps.addon().pause()
      return deps.addon().previewFile(path)
    },
    previewTake(takeId) {
      deps.addon().pause()
      return deps.addon().previewTake(takeId)
    },
    previewPlay: () => deps.addon().previewPlay(),
    previewPause: () => deps.addon().previewPause(),
    previewSeek: (seconds) => deps.addon().previewSeek(seconds),
    previewStop: () => deps.addon().previewStop()
  }
}
