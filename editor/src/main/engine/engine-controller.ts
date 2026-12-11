// Lo que el proceso principal hace con el motor cuando el renderer lo pide:
// abrir proyectos en su carpeta, importar audios (y guardar la nueva duración
// en meta.json), picos y transporte. No depende de Electron.

import {
  THUMBNAIL_PEAKS,
  type EngineCommand,
  type EngineProjectState,
  type PasteTarget,
  type PreviewState,
  type RecordingInput,
  type SaveOptions,
  type Take,
  type TransportState
} from '../../shared/engine'
import type { ExportFormat, ExportRequest, ExportResult, ExportSizes } from '../../shared/export'
import type { EngineAddon } from './engine-service'

export interface EngineControllerDeps {
  addon: () => EngineAddon
  projects: {
    folderOf(id: string): Promise<string>
    updateDuration(id: string, durationSeconds: number): Promise<unknown>
    updateSummary(
      id: string,
      summary: { durationSeconds: number; peaks: number[] }
    ): Promise<unknown>
  }
  log?: (message: string) => void
  /** Muestra el diálogo para elegir audios; regresa las rutas (vacío si se canceló). */
  chooseAudioFiles: () => Promise<string[]>
  /** Grabar de la entrada simulada (un tono) en vez del micrófono: solo en pruebas. */
  simulatedInput?: boolean
  /** Crea la carpeta si falta y regresa una ruta libre para el archivo exportado. */
  exportPath: (folder: string, fileName: string, format: ExportFormat) => Promise<string>
}

export interface EngineController {
  execute(projectId: string, command: EngineCommand): Promise<EngineProjectState>
  undo(projectId: string): Promise<EngineProjectState>
  redo(projectId: string): Promise<EngineProjectState>
  openProject(projectId: string): Promise<EngineProjectState>
  saveProject(projectId: string, options?: SaveOptions): Promise<EngineProjectState | null>
  closeProject(projectId: string): Promise<void>
  /** Guarda todos los proyectos abiertos con cambios (al cerrar la app). */
  saveAll(): Promise<void>
  importFile(projectId: string, path: string): Promise<EngineProjectState>
  chooseAndImport(projectId: string): Promise<EngineProjectState | null>
  copyClip(projectId: string, clipId: string): Promise<void>
  pasteClip(projectId: string, target: PasteTarget): Promise<EngineProjectState>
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
  /** Tamaño aproximado de cada nivel del formato, con las ediciones pendientes ya aplicadas. */
  estimateExport(projectId: string, format: ExportFormat): Promise<ExportSizes>
  /** Exporta la mezcla. `onProgress` recibe el avance (0 – 1). Cancelar no es un error. */
  exportProject(
    request: ExportRequest,
    onProgress?: (fraction: number) => void
  ): Promise<ExportResult>
  cancelExport(): boolean
}

export function createEngineController(deps: EngineControllerDeps): EngineController {
  const edits = new Map<string, Promise<unknown>>()
  function queueEdit<T>(projectId: string, work: () => Promise<T>): Promise<T> {
    const previous = edits.get(projectId) ?? Promise.resolve()
    const job = previous.catch(() => undefined).then(work)
    edits.set(projectId, job)
    const remove = (): void => {
      if (edits.get(projectId) === job) edits.delete(projectId)
    }
    void job.then(remove, remove)
    return job
  }
  async function waitForEdits(projectId: string): Promise<void> {
    while (edits.has(projectId)) await edits.get(projectId)?.catch(() => undefined)
  }

  async function open(projectId: string): Promise<EngineProjectState> {
    // Si el proyecto ya está abierto el motor ignora la carpeta y regresa su estado.
    return deps.addon().openProject(projectId, await deps.projects.folderOf(projectId))
  }

  async function importOne(projectId: string, path: string): Promise<EngineProjectState> {
    await waitForEdits(projectId)
    await open(projectId)
    const state = await deps.addon().importFile(projectId, path)
    await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
    return state
  }

  const isOpen = (projectId: string): boolean => deps.addon().listOpenProjects().includes(projectId)

  async function save(
    projectId: string,
    options: SaveOptions = {}
  ): Promise<EngineProjectState | null> {
    await waitForEdits(projectId)
    // No se abre si no lo está: guardar después de cerrar la pestaña no debe revivirlo.
    if (!isOpen(projectId)) return null
    if (options.onlyIfDirty && !deps.addon().getProject(projectId).dirty) return null
    // La carpeta se pide cada vez: si se renombró, el proyecto la sigue.
    const folder = await deps.projects.folderOf(projectId)
    const state = deps.addon().saveProject(projectId, folder)
    const peaks = Array.from(await deps.addon().getMixPeaks(projectId, THUMBNAIL_PEAKS))
    await deps.projects.updateSummary(projectId, {
      durationSeconds: state.length / state.sampleRate,
      peaks
    })
    return state
  }

  return {
    openProject: open,
    saveProject: save,

    async closeProject(projectId) {
      await waitForEdits(projectId)
      if (!isOpen(projectId)) return
      let exists = true
      try {
        await deps.projects.folderOf(projectId)
      } catch {
        // Se mandó a la papelera o se borró: no hay dónde guardar.
        exists = false
      }
      // Si guardar falla, el proyecto se queda abierto para no perder los cambios.
      if (exists) await save(projectId, { onlyIfDirty: true })
      deps.addon().closeProject(projectId)
    },

    async saveAll() {
      for (const id of [...edits.keys()]) await waitForEdits(id)
      for (const projectId of deps.addon().listOpenProjects()) {
        try {
          await save(projectId, { onlyIfDirty: true })
        } catch (error) {
          deps.log?.(
            `No se pudo guardar el proyecto ${projectId}: ${error instanceof Error ? error.message : String(error)}`
          )
        }
      }
    },

    execute(projectId, command) {
      return queueEdit(projectId, async () => {
        await open(projectId)
        const addon = deps.addon()
        const state = await (addon.executeAsync
          ? addon.executeAsync(projectId, command)
          : addon.execute(projectId, command))
        await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
        return state
      })
    },
    undo(projectId) {
      return queueEdit(projectId, async () => {
        await open(projectId)
        const addon = deps.addon()
        const state = await (addon.undoAsync ? addon.undoAsync(projectId) : addon.undo(projectId))
        await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
        return state
      })
    },
    redo(projectId) {
      return queueEdit(projectId, async () => {
        await open(projectId)
        const addon = deps.addon()
        const state = await (addon.redoAsync ? addon.redoAsync(projectId) : addon.redo(projectId))
        await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
        return state
      })
    },

    importFile: importOne,

    async copyClip(projectId, clipId) {
      // Se copia el clip como queda después de las ediciones pendientes.
      await waitForEdits(projectId)
      await open(projectId)
      deps.addon().copyClip(projectId, clipId)
    },
    pasteClip(projectId, target) {
      return queueEdit(projectId, async () => {
        await open(projectId)
        const state = await deps
          .addon()
          .pasteClip(projectId, target.trackId ?? '', target.trackName, target.timelineStart)
        await deps.projects.updateDuration(projectId, state.length / state.sampleRate)
        return state
      })
    },

    async chooseAndImport(projectId) {
      const paths = await deps.chooseAudioFiles()
      let state: EngineProjectState | null = null
      // Uno por uno: cada archivo es una pista nueva, en el orden elegido.
      for (const path of paths) state = await importOne(projectId, path)
      return state
    },

    async estimateExport(projectId, format) {
      await waitForEdits(projectId)
      await open(projectId)
      return deps.addon().estimateExport(projectId, format)
    },

    async exportProject(request, onProgress) {
      const name = request.fileName.trim()
      if (name === '') throw new Error('Escribe un nombre para el archivo.')
      // Se exporta lo que se oye ahora: primero terminan las ediciones pendientes.
      await waitForEdits(request.projectId)
      const state = await open(request.projectId)
      if (state.length === 0) throw new Error('El proyecto está vacío: no hay nada que exportar.')
      const path = await deps.exportPath(request.folder, name, request.format)
      try {
        const { bytes } = await deps
          .addon()
          .exportProject(
            request.projectId,
            path,
            { format: request.format, quality: request.quality },
            onProgress
          )
        return { status: 'done', path, bytes }
      } catch (error) {
        if ((error as { code?: string } | null)?.code === 'EXPORT_CANCELLED')
          return { status: 'canceled' }
        throw error
      }
    },

    cancelExport: () => deps.addon().cancelExport(),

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
      await waitForEdits(projectId)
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
