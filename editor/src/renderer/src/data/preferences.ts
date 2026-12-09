import { createContext, useContext } from 'react'

import { createTranslate, type Translate } from '../i18n'
import type { Theme } from '../lib/theme'

/** Preferencias de Configuración que cambian cómo se ve la app. */
export interface Preferences {
  /** El tema que se ve (Automático ya resuelto). */
  theme: Theme
  /** Consejos al pasar el cursor. */
  tooltips: boolean
  /** Textos en el idioma elegido. */
  t: Translate
}

export const PreferencesContext = createContext<Preferences>({
  theme: 'light',
  tooltips: true,
  t: createTranslate('es-MX')
})

export function usePreferences(): Preferences {
  return useContext(PreferencesContext)
}

/** Textos de la interfaz en el idioma elegido. */
export function useT(): Translate {
  return useContext(PreferencesContext).t
}
