// "Tus audios": subir, listar, publicar o despublicar, renombrar, borrar y bajar.
// El archivo va al bucket (users/<usuario>/<id>.<ext>) y los datos a PostgreSQL.

import { randomUUID } from 'node:crypto'
import { extname } from 'node:path'

import { parseBuffer } from 'music-metadata'
import type pg from 'pg'

import { UPLOAD_EXTENSIONS, type UpdateUserSoundRequest, type UserSound } from '../contract.ts'
import { badRequest, HttpError, notFound } from '../errors.ts'
import type { ObjectStorage, StoredObject } from '../storage/storage.ts'

const CONTENT_TYPES: Record<string, string> = {
  wav: 'audio/wav',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  aif: 'audio/aiff',
  aiff: 'audio/aiff'
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface SoundRow {
  id: string
  title: string
  file_name: string
  object_key: string
  content_type: string
  size_bytes: string
  duration_seconds: number
  published_at: Date | null
  created_at: Date
  author: string
}

function toUserSound(row: SoundRow): UserSound {
  return {
    id: row.id,
    title: row.title,
    durationSeconds: row.duration_seconds,
    fileName: row.file_name,
    sizeBytes: Number(row.size_bytes),
    published: row.published_at !== null,
    createdAt: row.created_at.toISOString(),
    publishedAt: row.published_at?.toISOString() ?? null,
    author: row.author
  }
}

/** "Entrevista con Ana.wav" → "Entrevista con Ana". */
export function titleFromFileName(fileName: string): string {
  return fileName.slice(0, fileName.length - extname(fileName).length).trim() || 'Audio'
}

function cleanTitle(title: unknown): string {
  const clean = typeof title === 'string' ? title.trim().replace(/\s+/g, ' ') : ''
  if (!clean) throw badRequest('Escribe un nombre para el audio.', 'INVALID_TITLE')
  if (clean.length > 120)
    throw badRequest('El nombre puede tener hasta 120 caracteres.', 'INVALID_TITLE')
  return clean
}

const SELECT = `
  SELECT s.*, u.name AS author FROM user_sounds s JOIN users u ON u.id = s.user_id`

export function createUserSounds(pool: pg.Pool, storage: ObjectStorage) {
  async function find(userId: string, id: string): Promise<SoundRow> {
    if (!UUID.test(id)) throw notFound('Ese audio no existe.')
    const { rows } = await pool.query<SoundRow>(`${SELECT} WHERE s.id = $1 AND s.user_id = $2`, [
      id,
      userId
    ])
    if (!rows[0]) throw notFound('Ese audio no existe.')
    return rows[0]
  }

  return {
    async list(userId: string): Promise<UserSound[]> {
      const { rows } = await pool.query<SoundRow>(
        `${SELECT} WHERE s.user_id = $1 ORDER BY s.created_at DESC, s.id`,
        [userId]
      )
      return rows.map(toUserSound)
    },

    async upload(
      userId: string,
      file: { fileName: string; data: Buffer },
      title?: unknown
    ): Promise<UserSound> {
      const extension = extname(file.fileName).slice(1).toLowerCase()
      if (!UPLOAD_EXTENSIONS.includes(extension))
        throw badRequest(
          'Ese formato no se puede subir. Usa WAV, FLAC, OGG, MP3 o AIFF.',
          'UNSUPPORTED_FORMAT'
        )
      if (file.data.length === 0) throw badRequest('El archivo está vacío.', 'INVALID_AUDIO')

      // La duración sale del propio archivo; si no se puede leer, no es un audio válido.
      let duration: number | undefined
      try {
        const metadata = await parseBuffer(file.data, { mimeType: CONTENT_TYPES[extension] })
        duration = metadata.format.duration
      } catch {
        duration = undefined
      }
      if (!duration || !Number.isFinite(duration) || duration <= 0)
        throw badRequest('El archivo no parece ser un audio válido.', 'INVALID_AUDIO')

      const id = randomUUID()
      const key = `users/${userId}/${id}.${extension}`
      const contentType = CONTENT_TYPES[extension]
      const cleanName =
        title === undefined || title === '' ? titleFromFileName(file.fileName) : title
      const finalTitle = cleanTitle(cleanName).slice(0, 120)

      await storage.put(key, file.data, contentType)
      try {
        await pool.query(
          `INSERT INTO user_sounds
             (id, user_id, title, file_name, object_key, content_type, size_bytes, duration_seconds)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, userId, finalTitle, file.fileName, key, contentType, file.data.length, duration]
        )
      } catch (error) {
        await storage.remove(key).catch(() => undefined)
        throw error
      }
      return toUserSound(await find(userId, id))
    },

    async update(userId: string, id: string, changes: UpdateUserSoundRequest): Promise<UserSound> {
      const current = await find(userId, id)
      if (changes.published !== undefined && typeof changes.published !== 'boolean')
        throw badRequest('"published" debe ser verdadero o falso.')
      const title = changes.title === undefined ? current.title : cleanTitle(changes.title)
      const publishedAt =
        changes.published === undefined
          ? current.published_at
          : changes.published
            ? (current.published_at ?? new Date())
            : null
      await pool.query(
        'UPDATE user_sounds SET title = $3, published_at = $4 WHERE id = $1 AND user_id = $2',
        [id, userId, title, publishedAt]
      )
      return toUserSound(await find(userId, id))
    },

    async remove(userId: string, id: string): Promise<void> {
      const row = await find(userId, id)
      await pool.query('DELETE FROM user_sounds WHERE id = $1', [row.id])
      await storage.remove(row.object_key).catch(() => undefined)
    },

    async audio(userId: string, id: string): Promise<StoredObject & { fileName: string }> {
      const row = await find(userId, id)
      const stored = await storage.get(row.object_key)
      if (!stored)
        throw new HttpError(
          410,
          'AUDIO_MISSING',
          'El archivo de este audio ya no está en el servidor.'
        )
      return { ...stored, contentType: row.content_type, fileName: row.file_name }
    }
  }
}

export type UserSounds = ReturnType<typeof createUserSounds>
