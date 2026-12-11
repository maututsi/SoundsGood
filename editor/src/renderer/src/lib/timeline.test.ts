import { describe, expect, it } from 'vitest'

import {
  barsFromPeaks,
  pixelsPerSecond,
  rulerTicks,
  secondsAt,
  stepZoom,
  ZOOM_LEVELS
} from './timeline'

describe('stepZoom', () => {
  it('acerca y aleja en saltos pequeños, de 1× a 8×, y se queda en los extremos', () => {
    expect(stepZoom(1, 1)).toBe(1.25)
    expect(stepZoom(2, 1)).toBe(2.5)
    expect(stepZoom(2, -1)).toBe(1.5)
    expect(stepZoom(1, -1)).toBe(1)
    expect(stepZoom(8, 1)).toBe(8)
    // Un valor entre niveles pasa al nivel más cercano en esa dirección.
    expect(stepZoom(2.2, 1)).toBe(2.5)
    expect(stepZoom(2.2, -1)).toBe(2)
    expect(ZOOM_LEVELS).toHaveLength(10)
  })
})

describe('pixelsPerSecond', () => {
  it('muestra al menos 30 segundos aunque el proyecto sea más corto', () => {
    expect(pixelsPerSecond(600, 5)).toBe(20)
  })

  it('deja un poco de espacio después del final en proyectos largos', () => {
    expect(pixelsPerSecond(1080, 100)).toBeCloseTo(10)
  })

  it('no da valores negativos', () => {
    expect(pixelsPerSecond(-10, 60)).toBe(0)
  })
})

describe('rulerTicks', () => {
  it('elige el paso más chico que deja espacio entre marcas', () => {
    // 10 px/s: 5 s = 50 px (poco), 10 s = 100 px (sirve)
    expect(rulerTicks(40, 10)).toEqual([0, 10, 20, 30, 40])
    // 1 px/s: hasta 120 s entre marcas
    expect(rulerTicks(300, 1)).toEqual([0, 120, 240])
  })

  it('con escala cero solo marca el inicio', () => {
    expect(rulerTicks(30, 0)).toEqual([0])
  })
})

describe('barsFromPeaks', () => {
  // 4 picos (mín, máx) de 100 samples cada uno
  const peaks = [-0.1, 0.2, -0.5, 0.4, 0, 0, -0.9, 0.3]

  it('toma la amplitud máxima de cada tramo', () => {
    expect(barsFromPeaks(peaks, 100, 0, 400, 4)).toEqual([0.2, 0.5, 0, 0.9])
    expect(barsFromPeaks(peaks, 100, 0, 400, 2)).toEqual([0.5, 0.9])
  })

  it('respeta el recorte del clip (sourceStart y length)', () => {
    expect(barsFromPeaks(peaks, 100, 200, 200, 2)).toEqual([0, 0.9])
  })

  it('con más barras que picos repite el pico que corresponde', () => {
    expect(barsFromPeaks(peaks, 100, 0, 100, 3)).toEqual([0.2, 0.2, 0.2])
  })

  it('sin picos o sin barras regresa vacío', () => {
    expect(barsFromPeaks([], 100, 0, 400, 4)).toEqual([])
    expect(barsFromPeaks(peaks, 100, 0, 400, 0)).toEqual([])
  })
})

describe('secondsAt', () => {
  it('convierte píxeles a segundos dentro de los límites', () => {
    expect(secondsAt(150, 10, 60)).toBe(15)
    expect(secondsAt(-5, 10, 60)).toBe(0)
    expect(secondsAt(9999, 10, 60)).toBe(60)
  })
})
