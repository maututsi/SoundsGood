// Sonidos locales de ejemplo para "Elegir sonidos", hasta que la biblioteca
// venga del backend (etapa 9). Se generan con código (no hay archivos de
// terceros ni binarios en el repo) la primera vez que se piden.

import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import type { ExampleSound } from '../../shared/engine'

export const EXAMPLE_SAMPLE_RATE = 48000

/** Valor de la muestra (−1 a 1) en el segundo `t`; `random` da ruido repetible. */
type Sampler = (t: number, random: () => number) => number

interface Definition {
  id: string
  title: string
  category: string
  seconds: number
  /** Crea el generador (uno nuevo por cada render, para los que guardan estado). */
  sampler: () => Sampler
}

const TWO_PI = 2 * Math.PI
const AUTHOR = 'Sounds Good'

/** Envolvente: sube en `attack` segundos y cae exponencialmente. */
function decay(t: number, attack: number, rate: number): number {
  return t < attack ? t / attack : Math.exp(-(t - attack) * rate)
}

/** Sube y baja al principio y al final para que no truene. */
function fade(t: number, seconds: number, edge = 0.02): number {
  return Math.min(1, t / edge, (seconds - t) / edge)
}

export const EXAMPLE_SOUNDS: Definition[] = [
  {
    id: 'campanita',
    title: 'Campanita',
    category: 'Efectos',
    seconds: 1.6,
    sampler: () => (t) =>
      decay(t, 0.005, 3) *
      0.5 *
      (Math.sin(TWO_PI * 1046.5 * t) +
        0.5 * Math.sin(TWO_PI * 2093 * t) +
        0.25 * Math.sin(TWO_PI * 3140 * t))
  },
  {
    id: 'click',
    title: 'Click',
    category: 'Efectos',
    seconds: 0.25,
    sampler: () => (t, random) =>
      decay(t, 0.001, 60) * (0.6 * Math.sin(TWO_PI * 1800 * t) + 0.3 * (random() * 2 - 1))
  },
  {
    id: 'burbuja',
    title: 'Burbuja',
    category: 'Efectos',
    seconds: 0.5,
    // Seno cuya frecuencia sube de 300 a 1300 Hz.
    sampler: () => (t) => decay(t, 0.01, 8) * 0.6 * Math.sin(TWO_PI * (300 * t + 1000 * t * t))
  },
  {
    id: 'viento',
    title: 'Viento',
    category: 'Efectos',
    seconds: 3,
    sampler: () => {
      let low = 0
      return (t: number, random: () => number): number => {
        // Ruido filtrado (paso bajo de un polo) que sube y baja.
        low += 0.04 * (random() * 2 - 1 - low)
        return fade(t, 3, 0.4) * (0.6 + 0.4 * Math.sin(TWO_PI * 0.5 * t)) * low * 3
      }
    }
  },
  {
    id: 'tono-440',
    title: 'Tono de 440 Hz',
    category: 'Tonos',
    seconds: 2,
    sampler: () => (t) => fade(t, 2) * 0.4 * Math.sin(TWO_PI * 440 * t)
  },
  {
    id: 'acorde',
    title: 'Acorde mayor',
    category: 'Tonos',
    seconds: 3,
    sampler: () => (t) =>
      fade(t, 3, 0.05) *
      decay(t, 0.02, 0.6) *
      0.25 *
      (Math.sin(TWO_PI * 261.63 * t) + Math.sin(TWO_PI * 329.63 * t) + Math.sin(TWO_PI * 392 * t))
  },
  {
    id: 'pulso',
    title: 'Pulso a 120',
    category: 'Tonos',
    seconds: 4,
    // Un golpe grave cada medio segundo.
    sampler: () => (t) => {
      const beat = t % 0.5
      return (
        fade(t, 4) *
        decay(beat, 0.002, 18) *
        0.8 *
        Math.sin(TWO_PI * (110 * beat - 60 * beat * beat))
      )
    }
  },
  {
    id: 'barrido',
    title: 'Barrido',
    category: 'Tonos',
    seconds: 3,
    // De 200 a 2000 Hz en 3 segundos.
    sampler: () => (t) => fade(t, 3) * 0.35 * Math.sin(TWO_PI * (200 * t + 300 * t * t))
  }
]

/** WAV mono de 16 bits. */
export function encodeWav(samples: Float32Array, sampleRate: number): Buffer {
  const data = Buffer.alloc(samples.length * 2)
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]))
    data.writeInt16LE(Math.round(value * 32767), i * 2)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(1, 22) // mono
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

export function renderExample(
  definition: Definition,
  sampleRate = EXAMPLE_SAMPLE_RATE
): Float32Array {
  // Generador lineal congruente: el "ruido" sale igual en cada corrida.
  let seed = 12345
  const random = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const frames = Math.round(definition.seconds * sampleRate)
  const samples = new Float32Array(frames)
  const sample = definition.sampler()
  for (let i = 0; i < frames; i++) samples[i] = sample(i / sampleRate, random)
  return samples
}

/**
 * Regresa los sonidos de ejemplo, generando en `folder` los que falten.
 * Si un archivo existe pero no tiene el tamaño esperado, se vuelve a generar.
 */
export function ensureExampleSounds(folder: string): ExampleSound[] {
  mkdirSync(folder, { recursive: true })
  return EXAMPLE_SOUNDS.map((definition) => {
    const path = join(folder, `${definition.id}.wav`)
    const frames = Math.round(definition.seconds * EXAMPLE_SAMPLE_RATE)
    const expectedSize = 44 + frames * 2
    if (!existsSync(path) || statSync(path).size !== expectedSize) {
      writeFileSync(path, encodeWav(renderExample(definition), EXAMPLE_SAMPLE_RATE))
    }
    return {
      id: definition.id,
      title: definition.title,
      author: AUTHOR,
      category: definition.category,
      durationSeconds: definition.seconds,
      path
    }
  })
}
