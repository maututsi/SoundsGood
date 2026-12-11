// Biblioteca local: la que se usa cuando no hay clave de Freesound, para poder
// ver y probar Sonidos y Elegir sonidos sin depender de Freesound.
//
// Los sonidos salen de un archivo JSON (por defecto local-library/sonidos.json):
//
//   {
//     "categories": [{ "id": "effects", "title": "Efectos" }],
//     "sounds": [
//       { "id": "demo-campana", "title": "Campana", "author": "Sounds Good",
//         "license": "cc0", "categories": ["effects"], "tags": ["timbre"],
//         "durationSeconds": 2 },
//       { "id": "mi-audio", "title": "Mi audio", "author": "Yo", "license": "cc-by",
//         "categories": ["effects"], "file": "mi-audio.ogg" }
//     ]
//   }
//
// Un sonido con "file" sirve ese archivo (ruta relativa al JSON; su duración se
// lee del archivo si no se da). Sin "file", se genera un tono WAV de esa duración.

import { readFile } from 'node:fs/promises'
import { dirname, extname, relative, resolve, isAbsolute } from 'node:path'
import { Readable } from 'node:stream'

import { parseBuffer } from 'music-metadata'

import type { LibraryLicense, LibrarySound } from '../contract.ts'
import { notFound } from '../errors.ts'
import type { StoredObject } from '../storage/storage.ts'
import { CATEGORY_SIZE, parseSearch, SEARCH_PAGE_SIZE, type Catalog } from './catalog.ts'

const CONTENT_TYPES: Record<string, string> = {
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.mp3': 'audio/mpeg',
  '.aif': 'audio/aiff',
  '.aiff': 'audio/aiff'
}

/** Los tonos generados duran como mucho esto (un WAV de 22 kHz pesa ~44 KB por segundo). */
const MAX_GENERATED_SECONDS = 120
const SAMPLE_RATE = 22050

interface LocalSound extends LibrarySound {
  categories: string[]
  /** Texto en el que se busca: título, autor y etiquetas, sin acentos. */
  searchText: string
  file: string | null
}

/** "Canción" → "cancion": la búsqueda no distingue acentos ni mayúsculas. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

function fail(file: string, message: string): never {
  throw new Error(`Biblioteca local (${file}): ${message}`)
}

function text(value: unknown, file: string, what: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(file, `falta ${what}.`)
  return value.trim()
}

/** Lee y valida el JSON. Un error dice qué sonido está mal, para que se pueda corregir. */
export async function loadLocalLibrary(file: string): Promise<Catalog> {
  const folder = dirname(file)
  let data: { categories?: unknown; sounds?: unknown }
  try {
    data = JSON.parse(await readFile(file, 'utf8')) as typeof data
  } catch (error) {
    fail(file, `no se pudo leer (${(error as Error).message}).`)
  }
  if (!Array.isArray(data.categories) || !Array.isArray(data.sounds))
    fail(file, 'necesita las listas "categories" y "sounds".')

  const categories = data.categories.map((raw: Record<string, unknown>, index: number) => ({
    id: text(raw?.id, file, `el id de la categoría ${index + 1}`),
    title: text(raw?.title, file, `el título de la categoría ${index + 1}`)
  }))
  const categoryIds = new Set(categories.map((category) => category.id))

  const sounds: LocalSound[] = []
  const byId = new Map<string, LocalSound>()
  for (const [index, raw] of (data.sounds as Record<string, unknown>[]).entries()) {
    const id = text(raw?.id, file, `el id del sonido ${index + 1}`)
    const where = `el sonido "${id}"`
    if (!/^[\w-]{1,64}$/.test(id))
      fail(file, `${where} tiene un id no válido (letras, números, - y _).`)
    if (byId.has(id)) fail(file, `${where} está repetido.`)
    const license = raw.license as LibraryLicense
    if (license !== 'cc0' && license !== 'cc-by')
      fail(file, `${where}: la licencia va como "cc0" o "cc-by".`)
    const soundCategories = Array.isArray(raw.categories) ? (raw.categories as unknown[]) : []
    for (const category of soundCategories)
      if (typeof category !== 'string' || !categoryIds.has(category))
        fail(file, `${where} usa la categoría "${String(category)}", que no existe.`)
    const tags = Array.isArray(raw.tags) ? raw.tags.filter((tag) => typeof tag === 'string') : []

    let audioFile: string | null = null
    let duration = typeof raw.durationSeconds === 'number' ? raw.durationSeconds : NaN
    if (raw.file !== undefined) {
      audioFile = resolve(folder, text(raw.file, file, `el archivo de ${where}`))
      const inside = relative(folder, audioFile)
      if (inside.startsWith('..') || isAbsolute(inside))
        fail(file, `el archivo de ${where} tiene que estar en la carpeta del JSON.`)
      if (!CONTENT_TYPES[extname(audioFile).toLowerCase()])
        fail(file, `${where}: el archivo tiene que ser OGG, WAV, FLAC, MP3 o AIFF.`)
      if (!Number.isFinite(duration)) {
        let data: Buffer
        try {
          data = await readFile(audioFile)
        } catch {
          fail(file, `no se encontró el archivo de ${where}.`)
        }
        duration = (await parseBuffer(data).catch(() => null))?.format.duration ?? NaN
      }
    }
    if (!Number.isFinite(duration) || duration <= 0)
      fail(file, `${where} necesita "durationSeconds" (en segundos, mayor que 0).`)
    if (!audioFile && duration > MAX_GENERATED_SECONDS)
      fail(file, `${where}: un tono generado dura como mucho ${MAX_GENERATED_SECONDS} s.`)

    const sound: LocalSound = {
      id,
      title: text(raw.title, file, `el título de ${where}`),
      author: text(raw.author, file, `el autor de ${where}`),
      durationSeconds: duration,
      license,
      // Sin página de Freesound: el editor no muestra "Ver en Freesound".
      sourceUrl: '',
      categories: soundCategories as string[],
      searchText: normalize([raw.title, raw.author, ...tags].join(' ')),
      file: audioFile
    }
    sounds.push(sound)
    byId.set(id, sound)
  }

  const publicSound = ({ id, title, author, durationSeconds, license, sourceUrl }: LocalSound) => ({
    id,
    title,
    author,
    durationSeconds,
    license,
    sourceUrl
  })

  return {
    async categories() {
      return {
        categories: categories.map((category) => ({
          ...category,
          sounds: sounds
            .filter((sound) => sound.categories.includes(category.id))
            .slice(0, CATEGORY_SIZE)
            .map(publicSound)
        }))
      }
    },

    async search(rawQuery, rawPage) {
      const { query, page } = parseSearch(rawQuery, rawPage)
      const words = normalize(query).split(' ')
      const found = sounds.filter((sound) => words.every((word) => sound.searchText.includes(word)))
      const start = (page - 1) * SEARCH_PAGE_SIZE
      return {
        query,
        page,
        sounds: found.slice(start, start + SEARCH_PAGE_SIZE).map(publicSound),
        hasMore: found.length > start + SEARCH_PAGE_SIZE
      }
    },

    async audio(id) {
      const sound = byId.get(id)
      if (!sound) throw notFound('Ese sonido no está en la biblioteca.')
      let data: Buffer
      let contentType: string
      if (sound.file) {
        data = await readFile(sound.file).catch(() => {
          throw notFound('No se encontró el archivo de este sonido.')
        })
        contentType = CONTENT_TYPES[extname(sound.file).toLowerCase()]
      } else {
        data = generateTone(sound.id, sound.durationSeconds)
        contentType = 'audio/wav'
      }
      return {
        stream: Readable.from([data]),
        size: data.length,
        contentType
      } satisfies StoredObject
    }
  }
}

/** Notas de una escala pentatónica (Do mayor), en Hz: cualquier combinación suena bien. */
const NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25]

/**
 * Un WAV mono de 16 bits con un tono distinto para cada id: una nota que se
 * apaga si es corto (efecto) o un arpegio que se repite si es largo (música).
 */
export function generateTone(id: string, seconds: number): Buffer {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const samples = Math.round(seconds * SAMPLE_RATE)
  const data = Buffer.alloc(samples * 2)
  const noteSeconds = seconds <= 3 ? seconds : 0.25 + (hash % 4) * 0.125
  const noteSamples = Math.max(1, Math.round(noteSeconds * SAMPLE_RATE))
  const fade = Math.min(samples / 2, SAMPLE_RATE * 0.02)
  for (let i = 0; i < samples; i++) {
    const step = Math.floor(i / noteSamples)
    const frequency = NOTES[(hash + step * (2 + (hash % 3))) % NOTES.length]
    const t = (i % noteSamples) / SAMPLE_RATE
    // Cada nota sube rápido y se apaga; el principio y el final del audio, suaves.
    const envelope = Math.min(1, t * 200) * Math.exp(-t * (seconds <= 3 ? 3 / seconds : 4))
    const edge = Math.min(1, i / fade, (samples - 1 - i) / fade)
    const value = Math.sin(2 * Math.PI * frequency * t) * envelope * edge * 0.4
    data.writeInt16LE(Math.round(value * 32767), i * 2)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(SAMPLE_RATE, 24)
  header.writeUInt32LE(SAMPLE_RATE * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}
