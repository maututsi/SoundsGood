import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { OpenProjectsContext, TAB_COLORS, type OpenTab, type TabColor } from './open-projects'

/** Cada pestaña conserva su color mientras esté abierta; se elige el primero libre. */
function pickColor(tabs: OpenTab[]): TabColor {
  const used = new Set(tabs.map((tab) => tab.color))
  return TAB_COLORS.find((color) => !used.has(color)) ?? TAB_COLORS[tabs.length % TAB_COLORS.length]
}

export function OpenProjectsProvider({
  initialProjectIds = [],
  children
}: {
  initialProjectIds?: string[]
  children: ReactNode
}): React.JSX.Element {
  const [tabs, setTabs] = useState<OpenTab[]>(() =>
    initialProjectIds.reduce<OpenTab[]>(
      (acc, projectId) => [...acc, { projectId, color: pickColor(acc) }],
      []
    )
  )

  const openProject = useCallback((projectId: string) => {
    setTabs((current) =>
      current.some((tab) => tab.projectId === projectId)
        ? current
        : [...current, { projectId, color: pickColor(current) }]
    )
  }, [])

  const closeProject = useCallback(
    (projectId: string): string | null => {
      const index = tabs.findIndex((tab) => tab.projectId === projectId)
      if (index === -1) return null
      const remaining = tabs.filter((tab) => tab.projectId !== projectId)
      setTabs(remaining)
      const neighbor = remaining[index] ?? remaining[index - 1]
      return neighbor?.projectId ?? null
    },
    [tabs]
  )

  const value = useMemo(
    () => ({ tabs, openProject, closeProject }),
    [tabs, openProject, closeProject]
  )

  return <OpenProjectsContext.Provider value={value}>{children}</OpenProjectsContext.Provider>
}
