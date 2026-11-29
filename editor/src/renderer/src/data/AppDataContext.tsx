import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { AppDataContext, type AppDataValue } from './app-data'

import { createMockData } from './mock-data'
import type { AppData, ProjectSummary, Settings } from './types'

function nextUntitledName(projects: ProjectSummary[]): string {
  const base = 'Proyecto sin título'
  const taken = new Set(projects.map((project) => project.name))
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

/**
 * Datos de la app. Por ahora vive en memoria con datos de ejemplo; en la
 * etapa 2 las acciones llamarán al proceso principal (disco) sin cambiar las páginas.
 */
export function AppDataProvider({
  initialData,
  children
}: {
  initialData?: AppData
  children: ReactNode
}): React.JSX.Element {
  const [data, setData] = useState<AppData>(() => initialData ?? createMockData())

  const toggleFavorite = useCallback((projectId: string) => {
    setData((current) => ({
      ...current,
      projects: current.projects.map((project) =>
        project.id === projectId ? { ...project, favorite: !project.favorite } : project
      )
    }))
  }, [])

  const createProject = useCallback((): string => {
    const id = `p-${crypto.randomUUID()}`
    setData((current) => ({
      ...current,
      projects: [
        {
          id,
          name: nextUntitledName(current.projects),
          durationSeconds: 0,
          modifiedAt: new Date(),
          favorite: false,
          shared: false
        },
        ...current.projects
      ]
    }))
    return id
  }, [])

  const restoreFromTrash = useCallback((itemId: string) => {
    setData((current) => {
      const item = current.trash.find((entry) => entry.id === itemId)
      if (!item) return current
      const trash = current.trash.filter((entry) => entry.id !== itemId)
      if (item.kind !== 'project') return { ...current, trash }
      const restored: ProjectSummary = {
        id: item.id,
        name: item.name,
        durationSeconds: item.durationSeconds,
        modifiedAt: new Date(),
        favorite: false,
        shared: false
      }
      return { ...current, trash, projects: [restored, ...current.projects] }
    })
  }, [])

  const deleteForever = useCallback((itemId: string) => {
    setData((current) => ({
      ...current,
      trash: current.trash.filter((entry) => entry.id !== itemId)
    }))
  }, [])

  const emptyTrash = useCallback(() => {
    setData((current) => ({ ...current, trash: [] }))
  }, [])

  const updateSettings = useCallback((changes: Partial<Settings>) => {
    setData((current) => ({ ...current, settings: { ...current.settings, ...changes } }))
  }, [])

  const value = useMemo<AppDataValue>(
    () => ({
      ...data,
      toggleFavorite,
      createProject,
      restoreFromTrash,
      deleteForever,
      emptyTrash,
      updateSettings
    }),
    [
      data,
      toggleFavorite,
      createProject,
      restoreFromTrash,
      deleteForever,
      emptyTrash,
      updateSettings
    ]
  )

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
}
