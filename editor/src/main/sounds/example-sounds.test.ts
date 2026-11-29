import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  EXAMPLE_SAMPLE_RATE,
  EXAMPLE_SOUNDS,
  encodeWav,
  ensureExampleSounds,
  renderExample
} from './example-sounds'

let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'soundsgood-sounds-'))
})

afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
})

describe('sonidos de ejemplo', () => {
  it('genera un WAV válido por cada sonido, con la duración declarada', () => {
    const sounds = ensureExampleSounds(folder)

    expect(sounds.map((sound) => sound.id)).toEqual(EXAMPLE_SOUNDS.map((sound) => sound.id))
    expect(new Set(sounds.map((sound) => sound.category))).toEqual(new Set(['Efectos', 'Tonos']))
    for (const sound of sounds) {
      const wav = readFileSync(sound.path)
      expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
      expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ')
      expect(wav.readUInt16LE(22)).toBe(1) // mono
      expect(wav.readUInt32LE(24)).toBe(EXAMPLE_SAMPLE_RATE)
      const frames = wav.readUInt32LE(40) / 2
      expect(frames / EXAMPLE_SAMPLE_RATE).toBeCloseTo(sound.durationSeconds, 3)
      expect(sound.author).toBe('Sounds Good')
    }
  })

  it('las muestras quedan entre −1 y 1, no son silencio y no truenan al inicio', () => {
    for (const definition of EXAMPLE_SOUNDS) {
      const samples = renderExample(definition)
      const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
      expect(peak, definition.id).toBeGreaterThan(0.05)
      expect(peak, definition.id).toBeLessThanOrEqual(1)
      expect(Math.abs(samples[0]), definition.id).toBeLessThan(0.05)
    }
  })

  it('genera lo mismo en cada corrida (también el ruido)', () => {
    for (const definition of EXAMPLE_SOUNDS) {
      expect(renderExample(definition)).toEqual(renderExample(definition))
    }
  })

  it('no vuelve a escribir los que ya están y repara los dañados', () => {
    const [first, second] = ensureExampleSounds(folder)
    const before = statSync(first.path).mtimeMs
    writeFileSync(second.path, 'dañado')

    ensureExampleSounds(folder)

    expect(statSync(first.path).mtimeMs).toBe(before)
    expect(readFileSync(second.path).toString('ascii', 0, 4)).toBe('RIFF')
  })

  it('encodeWav escribe muestras de 16 bits y recorta lo que se pasa de rango', () => {
    const wav = encodeWav(new Float32Array([0, 0.5, -1, 2]), 8000)
    expect(wav.length).toBe(44 + 8)
    expect(wav.readInt16LE(44 + 2)).toBe(Math.round(0.5 * 32767))
    expect(wav.readInt16LE(44 + 4)).toBe(-32767)
    expect(wav.readInt16LE(44 + 6)).toBe(32767)
  })
})
