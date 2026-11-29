import { describe, expect, it } from 'vitest'

import { daysUntilPurge } from './projects'

const NOW = new Date(2026, 8, 9, 12, 0, 0)
const daysAgo = (days: number, hour = 12): Date =>
  new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - days, hour)

describe('daysUntilPurge', () => {
  it('cuenta los días restantes de 30 por días de calendario', () => {
    expect(daysUntilPurge(NOW, 30, NOW)).toBe(30)
    expect(daysUntilPurge(daysAgo(1, 23), 30, NOW)).toBe(29)
    expect(daysUntilPurge(daysAgo(25), 30, NOW)).toBe(5)
    expect(daysUntilPurge(daysAgo(29), 30, NOW)).toBe(1)
    expect(daysUntilPurge(daysAgo(30), 30, NOW)).toBe(0)
  })

  it('nunca es negativo', () => {
    expect(daysUntilPurge(daysAgo(40), 30, NOW)).toBe(0)
  })
})
