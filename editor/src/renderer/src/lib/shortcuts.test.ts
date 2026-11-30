import { describe, expect, it } from 'vitest'

import { matchShortcut } from './shortcuts'

const key = (init: KeyboardEventInit): KeyboardEvent => new KeyboardEvent('keydown', init)

describe('matchShortcut', () => {
  it.each([
    [{ code: 'Space', key: ' ' }, 'playPause'],
    [{ key: 'z', ctrlKey: true }, 'undo'],
    [{ key: 'Z', ctrlKey: true }, 'undo'],
    [{ key: 'y', ctrlKey: true }, 'redo'],
    [{ key: 'Z', ctrlKey: true, shiftKey: true }, 'redo'],
    [{ key: 's', ctrlKey: true }, 'save'],
    [{ key: 's', metaKey: true }, 'save'],
    [{ key: 'Escape' }, 'close']
  ])('%o → %s', (init, expected) => {
    expect(matchShortcut(key(init))).toBe(expected)
  })

  it.each([
    [{ key: 'z' }],
    [{ key: 's' }],
    [{ key: 's', ctrlKey: true, altKey: true }],
    [{ code: 'Space', key: ' ', ctrlKey: true }],
    [{ key: 'y', ctrlKey: true, shiftKey: true }]
  ])('%o no es un atajo', (init) => {
    expect(matchShortcut(key(init))).toBeNull()
  })
})
