// Cliente de la API de Freesound (https://freesound.org/docs/api/).
//
// Se usa con la clave de la app (token), que alcanza para buscar y para bajar
// las vistas previas (el sonido completo en OGG de ~192 kbps). El archivo
// original pediría que cada usuario conecte su cuenta de Freesound (OAuth2).
//
// Límites de Freesound por clave: 60 pedidos por minuto y 2000 al día; por eso
// el catálogo guarda las respuestas un rato (catalog.ts).

import type { LibraryLicense, LibrarySound } from '../contract.ts'
import { HttpError } from '../errors.ts'

export const FREESOUND_API = 'https://freesound.org/apiv2'

/** Campos que se piden de cada sonido. */
export const SOUND_FIELDS = 'id,name,username,duration,license,url,previews'

/** Solo CC0 y CC-BY: se pueden usar en cualquier proyecto (CC-BY dando crédito). */
export const LICENSE_FILTER = 'license:("Creative Commons 0" OR "Attribution")'

export interface FreesoundSound {
  id: number
  name: string
  username: string
  duration: number
  license: string
  url: string
  previews: Record<string, string>
}

export interface FreesoundPage {
  count: number
  next: string | null
  results: FreesoundSound[]
}

export interface SearchParams {
  query: string
  filter: string
  sort: string
  page: number
  pageSize: number
}

export type Fetch = typeof globalThis.fetch

/**
 * Licencia de Freesound → la nuestra; null si no se acepta (p. ej. NonCommercial
 * o Sampling+). Freesound la da como nombre ("Attribution") o como URL de
 * Creative Commons, según la ruta y la versión, así que se aceptan las dos.
 */
export function toLicense(license: string): LibraryLicense | null {
  const value = license.trim().toLowerCase()
  if (value === 'creative commons 0' || value.includes('publicdomain/zero')) return 'cc0'
  if (value === 'attribution' || /attribution \d/.test(value) || /\/licenses\/by\/\d/.test(value))
    return 'cc-by'
  return null
}

/** "lluvia_fuerte.wav" → "lluvia_fuerte". Los nombres de Freesound suelen traer la extensión. */
export function cleanTitle(name: string): string {
  const title = name.replace(/\.(wav|wave|mp3|ogg|flac|aiff?|m4a)$/i, '').trim()
  return title || name.trim() || 'Sin título'
}

export function toLibrarySound(sound: FreesoundSound): LibrarySound | null {
  const license = toLicense(sound.license)
  if (!license || !sound.previews?.['preview-hq-ogg']) return null
  return {
    id: String(sound.id),
    title: cleanTitle(sound.name),
    author: sound.username,
    durationSeconds: sound.duration,
    license,
    sourceUrl: sound.url
  }
}

export interface Freesound {
  search(params: SearchParams): Promise<FreesoundPage>
  sound(id: string): Promise<FreesoundSound>
  /** Baja el archivo de una URL de vista previa. */
  download(url: string): Promise<{ data: Buffer; contentType: string }>
}

export function createFreesound(options: {
  apiKey: string | null
  fetch?: Fetch
  baseUrl?: string
}): Freesound {
  const fetchImpl = options.fetch ?? globalThis.fetch
  const baseUrl = options.baseUrl ?? FREESOUND_API

  function requireKey(): string {
    if (!options.apiKey)
      throw new HttpError(
        503,
        'LIBRARY_NOT_CONFIGURED',
        'La biblioteca no está disponible: falta configurar la clave de Freesound en el servidor.'
      )
    return options.apiKey
  }

  async function request(url: string): Promise<Response> {
    let response: Response
    try {
      response = await fetchImpl(url, { headers: { Accept: 'application/json, audio/*' } })
    } catch {
      throw new HttpError(502, 'LIBRARY_UNREACHABLE', 'No se pudo conectar con Freesound.')
    }
    if (response.ok) return response
    if (response.status === 429)
      throw new HttpError(
        503,
        'LIBRARY_BUSY',
        'La biblioteca recibió demasiadas búsquedas. Intenta de nuevo en un minuto.'
      )
    if (response.status === 401 || response.status === 403)
      throw new HttpError(503, 'LIBRARY_KEY_INVALID', 'Freesound rechazó la clave del servidor.')
    if (response.status === 404) throw new HttpError(404, 'NOT_FOUND', 'Ese sonido ya no existe.')
    throw new HttpError(
      502,
      'LIBRARY_ERROR',
      `Freesound respondió con un error (${response.status}).`
    )
  }

  return {
    async search(params) {
      const url = new URL(`${baseUrl}/search/`)
      url.searchParams.set('query', params.query)
      url.searchParams.set('filter', params.filter)
      url.searchParams.set('sort', params.sort)
      url.searchParams.set('fields', SOUND_FIELDS)
      url.searchParams.set('page', String(params.page))
      url.searchParams.set('page_size', String(params.pageSize))
      url.searchParams.set('token', requireKey())
      return (await (await request(url.toString())).json()) as FreesoundPage
    },

    async sound(id) {
      if (!/^\d+$/.test(id)) throw new HttpError(404, 'NOT_FOUND', 'Ese sonido no existe.')
      const url = new URL(`${baseUrl}/sounds/${id}/`)
      url.searchParams.set('fields', SOUND_FIELDS)
      url.searchParams.set('token', requireKey())
      return (await (await request(url.toString())).json()) as FreesoundSound
    },

    async download(url) {
      requireKey()
      const response = await request(url)
      return {
        data: Buffer.from(await response.arrayBuffer()),
        contentType: response.headers.get('content-type') ?? 'audio/ogg'
      }
    }
  }
}
