import { useCallback, useEffect, useRef, useState } from 'react'

import {
  AUTOSAVE_INTERVAL_MS,
  type EngineCommand,
  type EngineProjectState,
  type SaveOptions,
  type TransportState
} from '../../../shared/engine'
import { useAppData } from '../data/app-data'
import { errorMessage } from '../data/backend'

export interface ProjectEngine {
  execute: (command: EngineCommand) => void
  undo: () => void
  redo: () => void
  /** Estado del proyecto en el motor (null mientras se abre). */
  project: EngineProjectState | null
  transport: TransportState | null
  processing: boolean
  importing: boolean
  error: string | null
  dismissError: () => void
  importFiles: (paths: string[]) => Promise<void>
  chooseAndImport: () => Promise<void>
  /** "Usar" una toma grabada: se agrega como pista nueva. */
  commitTake: (takeId: string) => Promise<void>
  /** Guarda project.json ahora (Ctrl+S). */
  save: () => void
  saving: boolean
  togglePlay: () => void
  seek: (seconds: number) => void
  /** Mueve el cursor `delta` segundos desde donde está. */
  skip: (delta: number) => void
}

/** Mismo contenido (pistas y fuentes), sin importar el resto del estado. */
function sameContent(a: EngineProjectState, b: EngineProjectState): boolean {
  return (
    JSON.stringify(a.tracks) === JSON.stringify(b.tracks) &&
    JSON.stringify(a.sources) === JSON.stringify(b.sources)
  )
}

/**
 * Abre el proyecto en el motor, lo vuelve el proyecto activo y escucha el
 * transporte. Con el autoguardado activado, guarda cada pocos segundos si hay
 * cambios y al salir de la página. Al salir también pausa la reproducción.
 */
export function useProjectEngine(projectId: string, enabled: boolean): ProjectEngine {
  const { refreshProjects, settings } = useAppData()
  const autosave = settings.autosave
  const autosaveRef = useRef(autosave)
  useEffect(() => {
    autosaveRef.current = autosave
  }, [autosave])
  const editing = useRef(false)
  const editTurn = useRef(0)
  const currentProjectId = useRef(projectId)
  useEffect(() => {
    currentProjectId.current = projectId
  }, [projectId])
  // Cada estado guarda de qué proyecto es: al cambiar de proyecto, el anterior
  // simplemente deja de coincidir (sin reiniciarlo dentro del efecto).
  const [projectState, setProjectState] = useState<EngineProjectState | null>(null)
  const [transportState, setTransportState] = useState<TransportState | null>(null)
  const project = projectState?.id === projectId ? projectState : null
  const transport = transportState?.projectId === projectId ? transportState : null
  const [processing, setProcessing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = project?.dirty ?? false
  const dirtyRef = useRef(dirty)
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false

    window.engine
      .openProject(projectId)
      .then((state) => {
        if (cancelled) return null
        setProjectState(state)
        return window.engine.setActiveProject(projectId)
      })
      .then((state) => {
        if (!cancelled && state) setTransportState({ ...state, projectId })
      })
      .catch((cause) => {
        if (!cancelled) setError(errorMessage(cause))
      })

    const stopListening = window.engine.onTransport((state) => {
      if (!cancelled) setTransportState({ ...state, projectId })
    })

    return () => {
      cancelled = true
      stopListening()
      void window.engine.pause().catch(() => undefined)
      // Al salir del proyecto se guardan sus cambios (Inicio y Mis proyectos
      // muestran la duración y la miniatura nuevas).
      if (autosaveRef.current && dirtyRef.current) {
        void window.engine
          .saveProject(projectId, { onlyIfDirty: true })
          .then(() => refreshProjects())
          .catch(() => undefined)
      }
    }
  }, [projectId, enabled, refreshProjects])

  const save = useCallback(
    async (options?: SaveOptions) => {
      if (!enabled) return
      setSaving(true)
      try {
        const saved = await window.engine.saveProject(projectId, options)
        if (saved) {
          // Solo se marca como guardado si nada cambió mientras se guardaba.
          setProjectState((current) =>
            current && current.id === saved.id && sameContent(current, saved)
              ? { ...current, dirty: false }
              : current
          )
          await refreshProjects()
        }
      } catch (cause) {
        setError(errorMessage(cause))
      } finally {
        setSaving(false)
      }
    },
    [enabled, projectId, refreshProjects]
  )

  // Autoguardado: cada pocos segundos, si hay cambios.
  useEffect(() => {
    if (!enabled || !autosave) return
    const timer = setInterval(() => {
      if (dirtyRef.current && !editing.current) void save({ onlyIfDirty: true })
    }, AUTOSAVE_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [enabled, autosave, save])

  const runImport = useCallback(
    async (work: () => Promise<EngineProjectState | null>) => {
      setImporting(true)
      setError(null)
      try {
        const state = await work()
        if (state) {
          setProjectState(state)
          // La duración nueva se guardó en meta.json: Inicio y Mis proyectos la muestran.
          await refreshProjects()
        }
      } catch (cause) {
        setError(errorMessage(cause))
      } finally {
        setImporting(false)
      }
    },
    [refreshProjects]
  )

  const importFiles = useCallback(
    (paths: string[]) =>
      runImport(async () => {
        let state: EngineProjectState | null = null
        for (const path of paths) state = await window.engine.importFile(projectId, path)
        return state
      }),
    [projectId, runImport]
  )

  const chooseAndImport = useCallback(
    () => runImport(() => window.engine.chooseAndImport(projectId)),
    [projectId, runImport]
  )

  const commitTake = useCallback(
    (takeId: string) => runImport(() => window.engine.commitTake(projectId, takeId)),
    [projectId, runImport]
  )

  const apply = useCallback(
    (promise: Promise<TransportState>) => {
      promise.then(
        (state) => setTransportState({ ...state, projectId }),
        (cause) => setError(errorMessage(cause))
      )
    },
    [projectId]
  )

  const togglePlay = useCallback(() => {
    apply(transport?.playing ? window.engine.pause() : window.engine.play())
  }, [apply, transport?.playing])

  const seek = useCallback((seconds: number) => apply(window.engine.seek(seconds)), [apply])

  const skip = useCallback(
    (delta: number) => {
      const current = transport ? transport.position / transport.sampleRate : 0
      apply(window.engine.seek(Math.max(0, current + delta)))
    },
    [apply, transport]
  )

  const editProject = useCallback(
    async (work: () => Promise<EngineProjectState>) => {
      if (!enabled || importing || editing.current) return
      editing.current = true
      const turn = ++editTurn.current
      // Solo suelta el candado si nadie más lo tomó después.
      const release = (): void => {
        if (editTurn.current !== turn) return
        editing.current = false
        setProcessing(false)
      }
      setProcessing(true)
      setError(null)
      try {
        const updated = await work()
        if (currentProjectId.current === projectId) setProjectState(updated)
        else if (autosaveRef.current)
          await window.engine.saveProject(projectId, { onlyIfDirty: true })
        // La siguiente edición (p. ej. Ctrl+Y justo después de Ctrl+Z) ya puede
        // empezar: no tiene que esperar a que se vuelva a leer la lista de proyectos.
        release()
        await refreshProjects()
      } catch (cause) {
        if (currentProjectId.current !== projectId) return
        setError(errorMessage(cause))
        // La edición puede haberse aplicado aunque guardar meta.json falle.
        try {
          setProjectState(await window.engine.openProject(projectId))
        } catch {
          /* conservar error */
        }
      } finally {
        release()
      }
    },
    [enabled, importing, projectId, refreshProjects]
  )
  const execute = useCallback(
    (command: EngineCommand) => {
      void editProject(() => window.engine.execute(projectId, command))
    },
    [editProject, projectId]
  )
  const undo = useCallback(() => {
    void editProject(() => window.engine.undo(projectId))
  }, [editProject, projectId])
  const redo = useCallback(() => {
    void editProject(() => window.engine.redo(projectId))
  }, [editProject, projectId])

  return {
    execute,
    undo,
    redo,
    project,
    transport,
    processing,
    importing,
    error,
    dismissError: () => setError(null),
    importFiles,
    chooseAndImport,
    commitTake,
    save: () => void save(),
    saving,
    togglePlay,
    seek,
    skip
  }
}
