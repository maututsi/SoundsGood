// Traducción de la interfaz. Los textos viven en es.ts (el idioma original) y
// en.ts; TypeScript revisa que en.ts tenga exactamente las mismas claves.
//
//   t('settings.title')                       → "Cuenta y configuración"
//   t('trash.subtitle', { days: 30 })         → "… durante 30 días …"
//   t('time.minutesAgo', { count: 2 })        → usa "time.minutesAgo.one" u ".other"

import type { Language } from '../../../shared/projects'
import { en } from './en'
import { es, type MessageKey } from './es'

export type { Language } from '../../../shared/projects'
export type { MessageKey } from './es'

const MESSAGES: Record<Language, Record<MessageKey, string>> = { 'es-MX': es, en }

/** Para el menú de Idioma: cada uno con su nombre en su propio idioma. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  'es-MX': 'Español (México)',
  en: 'English'
}

type Vars = Record<string, string | number>

/** Claves con formas de plural: "x.one" + "x.other" → "x". */
type PluralKey = {
  [K in MessageKey]: K extends `${infer Base}.one`
    ? `${Base}.other` extends MessageKey
      ? Base
      : never
    : never
}[MessageKey]

export interface Translate {
  (key: MessageKey | PluralKey, vars?: Vars): string
  language: Language
}

function interpolate(text: string, vars: Vars | undefined): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match
  )
}

export function createTranslate(language: Language): Translate {
  const messages = MESSAGES[language]
  const plurals = new Intl.PluralRules(language)
  const t = ((key: MessageKey | PluralKey, vars?: Vars): string => {
    let text = messages[key as MessageKey]
    if (text === undefined && typeof vars?.count === 'number') {
      const form = plurals.select(vars.count) === 'one' ? 'one' : 'other'
      text = messages[`${key}.${form}` as MessageKey]
    }
    return interpolate(text ?? key, vars)
  }) as Translate
  t.language = language
  return t
}
