// Formatos de texto que usa la interfaz (duraciones, fechas relativas, fechas largas).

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

function plural(n: number, singular: string, pluralForm: string): string {
  return `${n} ${n === 1 ? singular : pluralForm}`
}

/** "hace un momento", "hace 2 horas", "hace 1 semana", "hace 3 meses"… */
export function formatTimeAgo(date: Date, now: Date = new Date()): string {
  const elapsed = Math.max(0, (now.getTime() - date.getTime()) / 1000)

  if (elapsed < MINUTE) return 'hace un momento'
  if (elapsed < HOUR) return `hace ${plural(Math.floor(elapsed / MINUTE), 'minuto', 'minutos')}`
  if (elapsed < DAY) return `hace ${plural(Math.floor(elapsed / HOUR), 'hora', 'horas')}`
  if (elapsed < 7 * DAY) return `hace ${plural(Math.floor(elapsed / DAY), 'día', 'días')}`
  if (elapsed < 30 * DAY)
    return `hace ${plural(Math.floor(elapsed / (7 * DAY)), 'semana', 'semanas')}`
  if (elapsed < 365 * DAY) return `hace ${plural(Math.floor(elapsed / (30 * DAY)), 'mes', 'meses')}`
  return `hace ${plural(Math.floor(elapsed / (365 * DAY)), 'año', 'años')}`
}

export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('es-MX') + text.slice(1)
}

/** "Lunes, 9 de septiembre" */
export function formatLongDate(date: Date): string {
  const weekday = date.toLocaleDateString('es-MX', { weekday: 'long' })
  const dayMonth = date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })
  return capitalize(`${weekday}, ${dayMonth}`)
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/** Para la papelera: "Hoy", "Ayer" o "10 de noviembre". */
export function formatDeletedDate(date: Date, now: Date = new Date()): string {
  const days = Math.round((startOfDay(now) - startOfDay(date)) / (DAY * 1000))
  if (days <= 0) return 'Hoy'
  if (days === 1) return 'Ayer'
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })
}

/** Días que le quedan a un elemento en la papelera (mínimo 0). */
export function daysUntilPurge(
  deletedAt: Date,
  retentionDays: number,
  now: Date = new Date()
): number {
  const elapsedDays = Math.round((startOfDay(now) - startOfDay(deletedAt)) / (DAY * 1000))
  return Math.max(0, retentionDays - elapsedDays)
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
