// Atajos del teclado. La misma tabla la usa el editor para reconocerlos y
// Configuración → Atajos del teclado para mostrarlos.

import type { MessageKey } from '../i18n'

export type ShortcutId = 'playPause' | 'save' | 'undo' | 'redo' | 'close'

/** Teclas de una combinación; 'ctrl', 'shift', 'space' y 'esc' se traducen al mostrarse. */
export type ShortcutKey = 'ctrl' | 'shift' | 'space' | 'esc' | string

export interface Shortcut {
  id: ShortcutId
  /** Cada combinación que hace lo mismo (p. ej. Ctrl+Y y Ctrl+Mayús+Z). */
  combos: ShortcutKey[][]
  /** Qué hace, en Configuración. */
  description: MessageKey
}

export const SHORTCUTS: Shortcut[] = [
  { id: 'playPause', combos: [['space']], description: 'shortcuts.playPause' },
  { id: 'undo', combos: [['ctrl', 'Z']], description: 'shortcuts.undo' },
  {
    id: 'redo',
    combos: [
      ['ctrl', 'Y'],
      ['ctrl', 'shift', 'Z']
    ],
    description: 'shortcuts.redo'
  },
  { id: 'save', combos: [['ctrl', 'S']], description: 'shortcuts.save' },
  { id: 'close', combos: [['esc']], description: 'shortcuts.close' }
]

function matchesCombo(event: KeyboardEvent, combo: ShortcutKey[]): boolean {
  const ctrl = combo.includes('ctrl')
  const shift = combo.includes('shift')
  if ((event.ctrlKey || event.metaKey) !== ctrl || event.shiftKey !== shift || event.altKey)
    return false
  const key = combo.find((part) => part !== 'ctrl' && part !== 'shift')
  if (key === 'space') return event.code === 'Space'
  if (key === 'esc') return event.key === 'Escape'
  return event.key.toLowerCase() === key?.toLowerCase()
}

/** El atajo que corresponde a la tecla, o null. */
export function matchShortcut(event: KeyboardEvent): ShortcutId | null {
  for (const shortcut of SHORTCUTS)
    if (shortcut.combos.some((combo) => matchesCombo(event, combo))) return shortcut.id
  return null
}
