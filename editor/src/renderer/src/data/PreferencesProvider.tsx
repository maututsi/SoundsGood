import { useEffect, useMemo, type ReactNode } from 'react'

import { createTranslate } from '../i18n'
import { useApplyTheme } from '../lib/theme'
import { useAppData } from './app-data'
import { PreferencesContext } from './preferences'

/** Aplica la apariencia y el idioma y comparte las preferencias con la interfaz. */
export function PreferencesProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { settings } = useAppData()
  const theme = useApplyTheme(settings.appearance)
  const t = useMemo(() => createTranslate(settings.language), [settings.language])

  useEffect(() => {
    document.documentElement.lang = settings.language === 'en' ? 'en' : 'es'
  }, [settings.language])

  const value = useMemo(
    () => ({ theme, tooltips: settings.tooltips, t }),
    [theme, settings.tooltips, t]
  )
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}
