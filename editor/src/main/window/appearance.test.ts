import { describe, expect, it } from 'vitest'

import { themeSource, windowColors } from './appearance'

describe('apariencia de la ventana', () => {
  it('Automático sigue al sistema; Claro y Oscuro lo fijan', () => {
    expect(themeSource('auto')).toBe('system')
    expect(themeSource('light')).toBe('light')
    expect(themeSource('dark')).toBe('dark')
  })

  it('los botones de Windows contrastan con el fondo', () => {
    expect(windowColors(false)).toEqual({ backgroundColor: '#f5f4f8', symbolColor: '#17151f' })
    expect(windowColors(true)).toEqual({ backgroundColor: '#121017', symbolColor: '#f3f1f7' })
  })
})
