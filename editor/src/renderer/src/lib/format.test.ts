import { describe, expect, it } from 'vitest'

import {
  capitalize,
  daysUntilPurge,
  formatDeletedDate,
  formatDuration,
  formatLongDate,
  formatTimeAgo,
  initials
} from './format'

const NOW = new Date(2026, 8, 9, 12, 0, 0) // miércoles 9 de septiembre de 2026, 12:00
const ago = (seconds: number): Date => new Date(NOW.getTime() - seconds * 1000)

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [7, '0:07'],
    [125, '2:05'],
    [764, '12:44'],
    [3725, '1:02:05'],
    [-3, '0:00'],
    [59.9, '0:59']
  ])('%s s → %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected)
  })
})

describe('formatTimeAgo', () => {
  it.each([
    [10, 'hace un momento'],
    [60, 'hace 1 minuto'],
    [5 * 60, 'hace 5 minutos'],
    [2 * 3600, 'hace 2 horas'],
    [24 * 3600, 'hace 1 día'],
    [7 * 24 * 3600, 'hace 1 semana'],
    [30 * 24 * 3600, 'hace 1 mes'],
    [400 * 24 * 3600, 'hace 1 año']
  ])('hace %s s → %s', (seconds, expected) => {
    expect(formatTimeAgo(ago(seconds), NOW)).toBe(expected)
  })

  it('no regresa tiempos negativos para fechas futuras', () => {
    expect(formatTimeAgo(ago(-60), NOW)).toBe('hace un momento')
  })
})

describe('formatLongDate', () => {
  it('pone en mayúscula solo la primera letra', () => {
    expect(formatLongDate(NOW)).toBe('Miércoles, 9 de septiembre')
  })
})

describe('capitalize', () => {
  it('respeta acentos', () => {
    expect(capitalize('éxito')).toBe('Éxito')
  })
})

describe('formatDeletedDate', () => {
  it('usa Hoy, Ayer o la fecha', () => {
    expect(formatDeletedDate(ago(3600), NOW)).toBe('Hoy')
    expect(formatDeletedDate(ago(24 * 3600), NOW)).toBe('Ayer')
    expect(formatDeletedDate(new Date(2026, 7, 27), NOW)).toBe('27 de agosto')
  })
})

describe('daysUntilPurge', () => {
  it('cuenta los días restantes de 30', () => {
    expect(daysUntilPurge(NOW, 30, NOW)).toBe(30)
    expect(daysUntilPurge(ago(24 * 3600), 30, NOW)).toBe(29)
    expect(daysUntilPurge(ago(25 * 24 * 3600), 30, NOW)).toBe(5)
  })

  it('nunca es negativo', () => {
    expect(daysUntilPurge(ago(40 * 24 * 3600), 30, NOW)).toBe(0)
  })
})

describe('initials', () => {
  it('toma la inicial de las primeras dos palabras', () => {
    expect(initials('Jason Duval')).toBe('JD')
    expect(initials('  maría  josé  pérez ')).toBe('MJ')
    expect(initials('Ana')).toBe('A')
    expect(initials('')).toBe('')
  })
})
