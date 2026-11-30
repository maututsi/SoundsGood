import { useEffect, useState } from 'react'

import type { Appearance } from '../data/types'

export type Theme = 'light' | 'dark'

const DARK_QUERY = '(prefers-color-scheme: dark)'

/** El tema que se ve: Claro y Oscuro lo fijan; Automático sigue al sistema. */
export function resolveTheme(appearance: Appearance, systemDark: boolean): Theme {
  if (appearance === 'auto') return systemDark ? 'dark' : 'light'
  return appearance
}

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
}

/** Si el sistema está en modo oscuro, y se actualiza cuando cambia. */
function useSystemDark(): boolean {
  const [dark, setDark] = useState(systemPrefersDark)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(DARK_QUERY)
    const update = (): void => setDark(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return dark
}

/** Aplica el tema a <html data-theme="…"> (los tokens de styles/tokens.css lo usan). */
export function useApplyTheme(appearance: Appearance): Theme {
  const theme = resolveTheme(appearance, useSystemDark())
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return theme
}
