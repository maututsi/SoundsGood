import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { mockPeaks } from '../../lib/mock-peaks'
import { Waveform } from './Waveform'

describe('Waveform', () => {
  it('dibuja una barra por pico, con alto mínimo visible', () => {
    const { container } = render(<Waveform peaks={[0, 0.5, 1, 2]} height={40} />)
    const bars = [...container.querySelectorAll('rect')]

    expect(bars).toHaveLength(4)
    expect(bars.map((bar) => Number(bar.getAttribute('height')))).toEqual([2, 20, 40, 40])
  })
})

describe('mockPeaks', () => {
  it('es determinista y queda entre 0 y 1', () => {
    const a = mockPeaks('Episodio 1', 64)

    expect(a).toHaveLength(64)
    expect(mockPeaks('Episodio 1', 64)).toEqual(a)
    expect(mockPeaks('Episodio 2', 64)).not.toEqual(a)
    expect(a.every((peak) => peak > 0 && peak <= 1)).toBe(true)
  })
})
