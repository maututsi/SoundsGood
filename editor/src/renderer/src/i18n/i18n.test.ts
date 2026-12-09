import { describe, expect, it } from 'vitest'

import { formatDeletedDate, formatLongDate, formatTimeAgo } from '../lib/format'
import { en } from './en'
import { es } from './es'
import { createTranslate, LANGUAGE_NAMES } from './index'

const NOW = new Date(2026, 8, 9, 12, 0, 0)

describe('traducción', () => {
  it('inglés tiene exactamente las mismas claves que español y ninguna vacía', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort())
    for (const text of [...Object.values(es), ...Object.values(en)])
      expect(text.trim()).not.toBe('')
  })

  it('las variables {…} existen en los dos idiomas', () => {
    const vars = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort()
    for (const key of Object.keys(es) as (keyof typeof es)[])
      expect({ key, vars: vars(en[key]) }).toEqual({ key, vars: vars(es[key]) })
  })

  it('reemplaza variables y elige el plural', () => {
    const t = createTranslate('es-MX')
    expect(t('tabs.close', { name: 'Podcast' })).toBe('Cerrar Podcast')
    expect(t('trash.days', { count: 1 })).toBe('1 día')
    expect(t('trash.days', { count: 3 })).toBe('3 días')

    const tEn = createTranslate('en')
    expect(tEn('trash.days', { count: 1 })).toBe('1 day')
    expect(tEn('trash.days', { count: 0 })).toBe('0 days')
    expect(tEn.language).toBe('en')
  })

  it('cada idioma se muestra con su propio nombre', () => {
    expect(LANGUAGE_NAMES).toEqual({ 'es-MX': 'Español (México)', en: 'English' })
  })
})

describe('formatos en inglés', () => {
  const t = createTranslate('en')
  const ago = (seconds: number): Date => new Date(NOW.getTime() - seconds * 1000)

  it('tiempos relativos', () => {
    expect(formatTimeAgo(ago(10), NOW, t)).toBe('just now')
    expect(formatTimeAgo(ago(60), NOW, t)).toBe('1 minute ago')
    expect(formatTimeAgo(ago(2 * 3600), NOW, t)).toBe('2 hours ago')
  })

  it('fechas', () => {
    expect(formatLongDate(NOW, 'en')).toBe('Wednesday, September 9')
    expect(formatDeletedDate(NOW, NOW, t)).toBe('Today')
    expect(formatDeletedDate(new Date(2026, 8, 8), NOW, t)).toBe('Yesterday')
    expect(formatDeletedDate(new Date(2026, 7, 1), NOW, t)).toBe('August 1')
  })
})
