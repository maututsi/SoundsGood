import { useCallback, useEffect, useRef, useState } from 'react'

import type { EngineCommand, EngineProjectState, TransportState } from '../../../shared/engine'
import { useAppData } from '../data/app-data'
import { errorMessage } from '../data/backend'

export interface ProjectEngine {
  execute: (command: EngineCommand) => void
  undo: () => void
  redo: () => void
  /** Estado del proyecto en el motor (null mientras se abre). */
  project: EngineProjectState | null
  transport: TransportState | null
  importing: boolean
  error: string | null
  dismissError: () => void
  importFiles: (paths: string[]) => Promise<void>
  chooseAndImport: () => Promise<void>
  /** "Usar" una toma grabada: se agrega como pista nueva. */
  commitTake: (takeId: string) => Promise<void>
  togglePlay: () => void
  seek: (seconds: number) => void
  /** Mueve el cursor `delta` segundos desde donde está. */
  skip: (delta: number) => void
}

/**
 * Abre el proyecto en el motor, lo vuelve el proyecto activo y escucha el
 * transporte. Al salir de la página (o cambiar de proyecto) pausa la reproducción.
 */
export function useProjectEngine(projectId: string, enabled: boolean): ProjectEngine {
  const { refreshProjects } = useAppData()
  const editing = useRef(false)
  // Cada estado guarda de qué proyecto es: al cambiar de proyecto, el anterior
  // simplemente deja de coincidir (sin reiniciarlo dentro del efecto).
  const [projectState, setProjectState] = useState<EngineProjectState | null>(null)
  const [transportState, setTransportState] = useState<TransportState | null>(null)
  const project = projectState?.id === projectId ? projectState : null
  const transport = transportState?.projectId === projectId ? transportState : null
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
    }
  }, [projectId, enabled])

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
      setError(null)
      try {
        setProjectState(await work())
        // La siguiente edición (p. ej. Ctrl+Y justo después de Ctrl+Z) ya puede
        // empezar: no tiene que esperar a que se vuelva a leer la lista de proyectos.
        editing.current = false
        await refreshProjects()
      } catch (cause) {
        setError(errorMessage(cause))
        // La edición puede haberse aplicado aunque guardar meta.json falle.
        try {
          setProjectState(await window.engine.openProject(projectId))
        } catch {
          /* conservar error */
        }
      } finally {
        editing.current = false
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
    importing,
    error,
    dismissError: () => setError(null),
    importFiles,
    chooseAndImport,
    commitTake,
    togglePlay,
    seek,
    skip
  }
}
