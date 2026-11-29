import { describe, expect, it } from 'vitest'

import { nextDefaultName, normalizeProjectName, toFolderName, uniqueName } from './names'

describe('toFolderName', () => {
  it.each([
    ['Episodio 1', 'Episodio 1'],
    ['Entrevista: parte 1/2?', 'Entrevista parte 12'],
    ['  muchos    espacios  ', 'muchos espacios'],
    ['termina en punto...', 'termina en punto'],
    ['<>:"/\\|?*', 'Proyecto'],
    ['CON', 'CON_'],
    ['lpt1', 'lpt1_'],
    ['Canción ñandú', 'Canción ñandú']
  ])('%j → %j', (input, expected) => {
    expect(toFolderName(input)).toBe(expected)
  })

  it('limita el largo a 100 caracteres', () => {
    expect(toFolderName('a'.repeat(150))).toHaveLength(100)
  })
})

describe('uniqueName', () => {
  it('agrega (2), (3)… ignorando mayúsculas', () => {
    expect(uniqueName('Demo', [])).toBe('Demo')
    expect(uniqueName('Demo', ['demo'])).toBe('Demo (2)')
    expect(uniqueName('Demo', ['Demo', 'Demo (2)'])).toBe('Demo (3)')
  })
})

describe('nextDefaultName', () => {
  it('numera los proyectos sin título', () => {
    expect(nextDefaultName([])).toBe('Proyecto sin título')
    expect(nextDefaultName(['Proyecto sin título'])).toBe('Proyecto sin título 2')
    expect(nextDefaultName(['Proyecto sin título', 'Proyecto sin título 2'])).toBe(
      'Proyecto sin título 3'
    )
  })
})

describe('normalizeProjectName', () => {
  it('limpia espacios', () => {
    expect(normalizeProjectName('  Mi   podcast ')).toBe('Mi podcast')
  })

  it('rechaza vacíos y nombres muy largos', () => {
    expect(() => normalizeProjectName('   ')).toThrow('vacío')
    expect(() => normalizeProjectName('a'.repeat(121))).toThrow('120')
  })
})
