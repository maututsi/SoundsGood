// Formatos de texto que usa la interfaz (duraciones, fechas relativas, fechas largas).

import { createTranslate, type Language, type Translate } from '../i18n'

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** 125 → "2:05"; 3725 → "1:02:05". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(seconds / HOUR)
  const m = Math.floor((seconds % HOUR) / MINUTE)
  const s = seconds % MINUTE
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

const SPANISH = createTranslate('es-MX')

/** "hace un momento", "hace 2 horas", "hace 1 semana"… (en inglés, "2 hours ago"). */
export function formatTimeAgo(date: Date, now: Date = new Date(), t: Translate = SPANISH): string {
  const elapsed = Math.max(0, (now.getTime() - date.getTime()) / 1000)

  if (elapsed < MINUTE) return t('time.justNow')
  if (elapsed < HOUR) return t('time.minutesAgo', { count: Math.floor(elapsed / MINUTE) })
  if (elapsed < DAY) return t('time.hoursAgo', { count: Math.floor(elapsed / HOUR) })
  if (elapsed < 7 * DAY) return t('time.daysAgo', { count: Math.floor(elapsed / DAY) })
  if (elapsed < 30 * DAY) return t('time.weeksAgo', { count: Math.floor(elapsed / (7 * DAY)) })
  if (elapsed < 365 * DAY) return t('time.monthsAgo', { count: Math.floor(elapsed / (30 * DAY)) })
  return t('time.yearsAgo', { count: Math.floor(elapsed / (365 * DAY)) })
}

export function capitalize(text: string, language: Language = 'es-MX'): string {
  return text.charAt(0).toLocaleUpperCase(language) + text.slice(1)
}

/** "Lunes, 9 de septiembre" (en inglés, "Wednesday, September 9"). */
export function formatLongDate(date: Date, language: Language = 'es-MX'): string {
  if (language !== 'es-MX')
    return date.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' })
  const weekday = date.toLocaleDateString('es-MX', { weekday: 'long' })
  const dayMonth = date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })
  return capitalize(`${weekday}, ${dayMonth}`)
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** Para la papelera: "Hoy", "Ayer" o "10 de noviembre". */
export function formatDeletedDate(
  date: Date,
  now: Date = new Date(),
  t: Translate = SPANISH
): string {
  const days = Math.round((startOfDay(now) - startOfDay(date)) / (DAY * 1000))
  if (days <= 0) return t('time.today')
  if (days === 1) return t('time.yesterday')
  return date.toLocaleDateString(t.language, { day: 'numeric', month: 'long' })
}

/** "Jason Duval" → "JD" (para el avatar). */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase('es-MX'))
    .join('')
}
