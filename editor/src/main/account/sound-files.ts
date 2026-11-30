// Copia local de los audios del backend, para que el motor los escuche o los
// importe (el motor lee archivos en disco). Cada audio se baja una sola vez, en
// una carpeta propia y con su título como nombre (así la pista importada se
// llama como el sonido):
//   <carpeta>/library-1234/Lluvia suave.ogg     (vista previa de Freesound)
//   <carpeta>/mine-<uuid>/Intro del podcast.wav (uno de Tus audios)

import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { SoundSource } from '../../shared/account'
import { toFolderName } from '../projects/names'
import type { DownloadedFile } from './api-client'

const EXTENSIONS: Record<string, string> = {
  'audio/ogg': 'ogg',
  'audio/vorbis': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/mpeg': 'mp3',
  'audio/aiff': 'aiff',
  'audio/x-aiff': 'aiff'
}

/** Extensión para el Content-Type (las vistas previas de la biblioteca son OGG). */
export function extensionFor(contentType: string, source: SoundSource): string {
  const type = contentType.split(';')[0].trim().toLowerCase()
  return EXTENSIONS[type] ?? (source === 'library' ? 'ogg' : 'wav')
}

/** Un id que sirve como nombre de carpeta (números de Freesound o UUID). */
function safeId(id: string): string {
  if (!/^[\w-]{1,64}$/.test(id)) throw new Error('Ese sonido no existe.')
  return id
}

export interface SoundFiles {
  /** Ruta local del audio; lo baja si todavía no está. `title` da el nombre del archivo. */
  localFile(source: SoundSource, id: string, title?: string): Promise<string>
  /** Borra la copia local (p. ej. al borrar uno de Tus audios). */
  forget(source: SoundSource, id: string): Promise<void>
}

export function createSoundFiles(options: {
  dir: string
  download: (source: SoundSource, id: string) => Promise<DownloadedFile>
}): SoundFiles {
  const pending = new Map<string, Promise<string>>()
  const folderOf = (source: SoundSource, id: string): string =>
    join(options.dir, `${source}-${safeId(id)}`)

  async function existing(folder: string): Promise<string | null> {
    try {
      const name = (await readdir(folder)).find((file) => !file.endsWith('.part'))
      return name ? join(folder, name) : null
    } catch {
      return null
    }
  }

  async function fetchFile(
    source: SoundSource,
    id: string,
    folder: string,
    title: string | undefined
  ): Promise<string> {
    const found = await existing(folder)
    if (found) return found
    const file = await options.download(source, id)
    await mkdir(folder, { recursive: true })
    const name = toFolderName(title?.trim() || id)
    const path = join(folder, `${name}.${extensionFor(file.contentType, source)}`)
    // Primero a .part: si algo falla a la mitad no queda un audio cortado.
    await writeFile(`${path}.part`, file.data)
    await rename(`${path}.part`, path)
    return path
  }

  return {
    localFile(source, id, title) {
      const folder = folderOf(source, id)
      let promise = pending.get(folder)
      if (!promise) {
        promise = fetchFile(source, id, folder, title).finally(() => pending.delete(folder))
        pending.set(folder, promise)
      }
      return promise
    },

    async forget(source, id) {
      await rm(folderOf(source, id), { recursive: true, force: true })
    }
  }
}
