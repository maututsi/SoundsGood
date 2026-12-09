// Tema de la ventana según Configuración → Apariencia. nativeTheme.themeSource
// hace que prefers-color-scheme del renderer siga la elección (o al sistema en
// Automático), y los botones de Windows dibujados encima cambian de color.

import type { Appearance } from '../../shared/projects'

export function themeSource(appearance: Appearance): 'system' | 'light' | 'dark' {
  return appearance === 'auto' ? 'system' : appearance
}

/** Fondo de la ventana (antes de que cargue la página) y color de los botones de Windows. */
export function windowColors(dark: boolean): { backgroundColor: string; symbolColor: string } {
  return dark
    ? { backgroundColor: '#121017', symbolColor: '#f3f1f7' }
    : { backgroundColor: '#f5f4f8', symbolColor: '#17151f' }
}
