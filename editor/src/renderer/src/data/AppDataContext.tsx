import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { TRASH_RETENTION_DAYS, type SettingsUpdate } from '../../../shared/projects'
import { AppDataContext, type AppDataValue } from './app-data'
import { errorMessage, type DataBackend } from './backend'
import { createExampleContent } from './mock-data'
import type { AppData, ProjectSummary } from './types'

const byNewest = (a: ProjectSummary, b: ProjectSummary): number =>
  b.modifiedAt.getTime() - a.modifiedAt.getTime()

/**
 * Datos de la app. Proyectos, papelera y configuración vienen del backend
 * (disco); usuario y sonidos son datos de ejemplo hasta la etapa 9.
 *
 * Los cambios se aplican primero en pantalla y luego se guardan. Si guardar
 * falla, se muestra el error y se vuelve a leer el estado real del disco.
 */
export function AppDataProvider({
  backend,
  initialData,
  children
}: {
  backend: DataBackend
  /** Estado inicial ya cargado (pruebas). Sin él se lee del backend al montar. */
  initialData?: AppData
  children: ReactNode
}): React.JSX.Element | null {
  const [data, setData] = useState<AppData | null>(initialData ?? null)
  const [error, setError] = useState<string | null>(null)

  /** Vuelve a leer proyectos y papelera del backend. */
  const reload = useCallback(async () => {
    try {
      const [projects, trash] = await Promise.all([backend.listProjects(), backend.listTrash()])
      setData((current) => (current ? { ...current, projects, trash } : current))
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }, [backend])

  const fail = useCallback(
    (cause: unknown) => {
      setError(errorMessage(cause))
      void reload()
    },
    [reload]
  )

  useEffect(() => {
    if (initialData) return
    let cancelled = false
    Promise.all([backend.listProjects(), backend.listTrash(), backend.getSettings()])
      .then(([projects, trash, settingsState]) => {
        if (cancelled) return
        setData({
          ...createExampleContent(),
          projects,
          trash,
          trashRetentionDays: TRASH_RETENTION_DAYS,
          settings: settingsState.settings,
          saveFolderLabel: settingsState.saveFolderLabel
        })
      })
      .catch((cause) => {
        if (!cancelled) setError(errorMessage(cause))
      })
    return () => {
      cancelled = true
    }
  }, [backend, initialData])

  const replaceProject = useCallback((project: ProjectSummary) => {
    setData((current) =>
      current
        ? {
            ...current,
            projects: current.projects.map((item) => (item.id === project.id ? project : item))
          }
        : current
    )
  }, [])

  const toggleFavorite = useCallback(
    (projectId: string) => {
      const project = data?.projects.find((item) => item.id === projectId)
      if (!project) return
      replaceProject({ ...project, favorite: !project.favorite })
      backend.setFavorite(projectId, !project.favorite).then(replaceProject, fail)
    },
    [backend, data, fail, replaceProject]
  )

  const createProject = useCallback(async (): Promise<string | null> => {
    try {
      const project = await backend.createProject()
      setData((current) =>
        current ? { ...current, projects: [project, ...current.projects].sort(byNewest) } : current
      )
      return project.id
    } catch (cause) {
      setError(errorMessage(cause))
      return null
    }
  }, [backend])

  const renameProject = useCallback(
    async (projectId: string, name: string) => {
      const project = await backend.renameProject(projectId, name)
      setData((current) =>
        current
          ? {
              ...current,
              projects: current.projects
                .map((item) => (item.id === project.id ? project : item))
                .sort(byNewest)
            }
          : current
      )
    },
    [backend]
  )

  const moveToTrash = useCallback(
    (projectId: string) => {
      setData((current) => {
        if (!current) return current
        const project = current.projects.find((item) => item.id === projectId)
        if (!project) return current
        return {
          ...current,
          projects: current.projects.filter((item) => item.id !== projectId),
          trash: [
            {
              id: project.id,
              name: project.name,
              kind: 'project',
              durationSeconds: project.durationSeconds,
              deletedAt: new Date()
            },
            ...current.trash
          ]
        }
      })
      backend.moveToTrash(projectId).then(reload, fail)
    },
    [backend, fail, reload]
  )

  const restoreFromTrash = useCallback(
    (itemId: string) => {
      setData((current) =>
        current
          ? { ...current, trash: current.trash.filter((item) => item.id !== itemId) }
          : current
      )
      backend.restoreFromTrash(itemId).then((project) => {
        setData((current) =>
          current
            ? { ...current, projects: [project, ...current.projects].sort(byNewest) }
            : current
        )
      }, fail)
    },
    [backend, fail]
  )

  const deleteForever = useCallback(
    (itemId: string) => {
      setData((current) =>
        current
          ? { ...current, trash: current.trash.filter((item) => item.id !== itemId) }
          : current
      )
      backend.deleteForever(itemId).catch(fail)
    },
    [backend, fail]
  )

  const emptyTrash = useCallback(() => {
    setData((current) => (current ? { ...current, trash: [] } : current))
    backend.emptyTrash().catch(fail)
  }, [backend, fail])

  const updateSettings = useCallback(
    (changes: SettingsUpdate) => {
      setData((current) =>
        current ? { ...current, settings: { ...current.settings, ...changes } } : current
      )
      backend.updateSettings(changes).then(
        (state) =>
          setData((current) =>
            current
              ? { ...current, settings: state.settings, saveFolderLabel: state.saveFolderLabel }
              : current
          ),
        (cause) => setError(errorMessage(cause))
      )
    },
    [backend]
  )

  const chooseSaveFolder = useCallback(async () => {
    try {
      const state = await backend.chooseSaveFolder()
      if (!state) return
      setData((current) =>
        current
          ? { ...current, settings: state.settings, saveFolderLabel: state.saveFolderLabel }
          : current
      )
      // Otra carpeta, otros proyectos.
      await reload()
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }, [backend, reload])

  const dismissError = useCallback(() => setError(null), [])

  const value = useMemo<AppDataValue | null>(
    () =>
      data && {
        ...data,
        toggleFavorite,
        createProject,
        renameProject,
        moveToTrash,
        restoreFromTrash,
        deleteForever,
        emptyTrash,
        updateSettings,
        chooseSaveFolder,
        refreshProjects: reload,
        error,
        dismissError
      },
    [
      data,
      toggleFavorite,
      createProject,
      renameProject,
      moveToTrash,
      restoreFromTrash,
      deleteForever,
      emptyTrash,
      updateSettings,
      chooseSaveFolder,
      reload,
      error,
      dismissError
    ]
  )

  if (!value) {
    // Mientras se lee el disco (unos milisegundos) solo se ve el fondo.
    return error ? (
      <p role="alert" style={{ padding: 48, color: 'var(--color-danger)' }}>
        No se pudieron cargar tus proyectos: {error}
      </p>
    ) : null
  }

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
}
