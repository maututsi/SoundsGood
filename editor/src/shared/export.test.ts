import { describe, expect, it } from 'vitest'

import { EXPORT_FORMATS, EXPORT_QUALITIES, formatSize, qualityDetail } from './export'

describe('qualityDetail', () => {
  it('OGG muestra el bitrate de cada nivel', () => {
    expect(EXPORT_QUALITIES.map((q) => qualityDetail('ogg', q))).toEqual([
      '128 kbps',
      '192 kbps',
      '256 kbps'
    ])
  })

  it('WAV y FLAC muestran la profundidad de bits (FLAC no pasa de 24)', () => {
    expect(EXPORT_QUALITIES.map((q) => qualityDetail('wav', q))).toEqual([
      '16 bits',
      '24 bits',
      '32 bits flotante'
    ])
    expect(EXPORT_QUALITIES.map((q) => qualityDetail('flac', q))).toEqual([
      '16 bits',
      '24 bits',
      '24 bits · compresión máxima'
    ])
  })

  it('cada formato tiene un texto para cada nivel', () => {
    for (const format of EXPORT_FORMATS)
      for (const quality of EXPORT_QUALITIES) expect(qualityDetail(format, quality)).not.toBe('')
  })
})

describe('formatSize', () => {
  it.each([
    [2_000_000, '2.0 MB'],
    [3_049_000, '3.0 MB'],
    [12_345_678, '12.3 MB'],
    [850_000, '850 KB'],
    [100, '1 KB']
  ])('%d bytes → %s', (bytes, expected) => {
    expect(formatSize(bytes)).toBe(expected)
  })

  it('128 kbps durante 2:05 se ve como en el mockup (≈ 2.0 MB)', () => {
    expect(formatSize((125 * 128000) / 8)).toBe('2.0 MB')
  })
})
