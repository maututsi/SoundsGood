// La Biblioteca: categorías fijas y búsqueda sobre Freesound, con caché.
//
// - Las respuestas de Freesound se guardan en memoria 15 minutos: abrir
//   "Sonidos" varias veces no gasta el límite de pedidos.
// - Las vistas previas se guardan en el bucket (library/<id>.ogg) la primera
//   vez que alguien las pide; después se sirven desde ahí.

import type {
  LibraryCategory,
  LibraryResponse,
  LibrarySearchResponse,
  LibrarySound
} from '../contract.ts'
import { badRequest, notFound } from '../errors.ts'
import type { ObjectStorage, StoredObject } from '../storage/storage.ts'
import { LICENSE_FILTER, toLibrarySound, type Freesound, type FreesoundSound } from './freesound.ts'

export interface CategoryDefinition {
  id: string
  title: string
  query: string
  /** Filtro extra de Freesound (se suma al de licencias). */
  filter: string
  sort: string
}

/** Las categorías de la pantalla Sonidos. */
export const CATEGORIES: CategoryDefinition[] = [
  {
    id: 'trending',
    title: 'En tendencia',
    query: '',
    filter: 'created:[NOW-1YEAR TO NOW] duration:[1 TO 300]',
    sort: 'downloads_desc'
  },
  {
    id: 'background',
    title: 'Música de fondo',
    query: 'background music',
    filter: 'duration:[30 TO 600]',
    sort: 'downloads_desc'
  },
  {
    id: 'effects',
    title: 'Efectos',
    query: '',
    filter: 'duration:[0.2 TO 10]',
    sort: 'downloads_desc'
  }
]

/** Sonidos por categoría (3 páginas de 4 en la pantalla). */
export const CATEGORY_SIZE = 12
export const SEARCH_PAGE_SIZE = 20
/** Los sonidos más largos no se ofrecen (pesan mucho y no son para un podcast). */
export const MAX_DURATION_SECONDS = 600
export const CACHE_TTL_MS = 15 * 60 * 1000

const MAX_QUERY_LENGTH = 100
const MAX_PAGE = 50

/** Valida el texto y la página de GET /library/search. */
export function parseSearch(rawQuery: unknown, rawPage: unknown): { query: string; page: number } {
  const query = typeof rawQuery === 'string' ? rawQuery.trim().replace(/\s+/g, ' ') : ''
  if (!query) throw badRequest('Escribe qué sonido buscas.', 'EMPTY_QUERY')
  if (query.length > MAX_QUERY_LENGTH)
    throw badRequest(`La búsqueda puede tener hasta ${MAX_QUERY_LENGTH} caracteres.`)
  const page = rawPage === undefined ? 1 : Number(rawPage)
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE)
    throw badRequest('Página no válida.', 'INVALID_PAGE')
  return { query, page }
}

/** Caché con vencimiento que guarda promesas: dos pedidos iguales a la vez hacen una sola llamada. */
export class TtlCache<T> {
  private readonly entries = new Map<string, { value: Promise<T>; expires: number }>()
  private readonly ttlMs: number
  private readonly maxEntries: number
  private readonly now: () => number

  constructor(ttlMs: number, maxEntries: number, now: () => number = Date.now) {
    this.ttlMs = ttlMs
    this.maxEntries = maxEntries
    this.now = now
  }

  get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key)
    if (hit && hit.expires > this.now()) return hit.value
    const value = load()
    this.entries.delete(key)
    this.entries.set(key, { value, expires: this.now() + this.ttlMs })
    // Un error no se guarda: el siguiente pedido lo vuelve a intentar.
    value.catch(() => {
      if (this.entries.get(key)?.value === value) this.entries.delete(key)
    })
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
    return value
  }
}

export function createCatalog(options: {
  freesound: Freesound
  storage: ObjectStorage
  now?: () => number
}): Catalog {
  const { freesound, storage } = options
  const pages = new TtlCache<{ results: FreesoundSound[]; more: boolean }>(
    CACHE_TTL_MS,
    300,
    options.now
  )
  /** Vistas previas de los sonidos que ya se listaron, para no volver a pedirlos. */
  const previews = new Map<string, string>()

  async function search(
    query: string,
    filter: string,
    sort: string,
    page: number,
    pageSize: number
  ): Promise<{ sounds: LibrarySound[]; hasMore: boolean }> {
    const fullFilter = [LICENSE_FILTER, `duration:[* TO ${MAX_DURATION_SECONDS}]`, filter]
      .filter(Boolean)
      .join(' ')
    const key = JSON.stringify([query, fullFilter, sort, page, pageSize])
    const { results, more } = await pages.get(key, async () => {
      const response = await freesound.search({
        query,
        filter: fullFilter,
        sort,
        page,
        pageSize
      })
      return { results: response.results, more: response.next !== null }
    })
    const sounds: LibrarySound[] = []
    for (const result of results) {
      const sound = toLibrarySound(result)
      if (!sound || sound.durationSeconds > MAX_DURATION_SECONDS) continue
      previews.set(sound.id, result.previews['preview-hq-ogg'])
      sounds.push(sound)
    }
    return { sounds, hasMore: more }
  }

  return {
    async categories(): Promise<LibraryResponse> {
      const categories: LibraryCategory[] = await Promise.all(
        CATEGORIES.map(async (category) => ({
          id: category.id,
          title: category.title,
          sounds: (await search(category.query, category.filter, category.sort, 1, CATEGORY_SIZE))
            .sounds
        }))
      )
      return { categories }
    },

    async search(rawQuery: unknown, rawPage: unknown): Promise<LibrarySearchResponse> {
      const { query, page } = parseSearch(rawQuery, rawPage)
      const result = await search(query, '', 'score', page, SEARCH_PAGE_SIZE)
      return { query, page, ...result }
    },

    /** La vista previa OGG; la baja de Freesound y la guarda la primera vez. */
    async audio(id: string): Promise<StoredObject> {
      if (!/^\d+$/.test(id)) throw notFound('Ese sonido no existe.')
      const key = `library/${id}.ogg`
      const cached = await storage.get(key)
      if (cached) return cached

      let url = previews.get(id)
      if (!url) {
        const sound = await freesound.sound(id)
        // Un sonido que no salió de una búsqueda también tiene que tener licencia libre.
        if (!toLibrarySound(sound)) throw notFound('Ese sonido no está en la biblioteca.')
        url = sound.previews['preview-hq-ogg']
        previews.set(id, url)
      }
      const { data } = await freesound.download(url)
      await storage.put(key, data, 'audio/ogg')
      const stored = await storage.get(key)
      if (!stored) throw notFound('Ese sonido no está en la biblioteca.')
      return stored
    }
  }
}

/** Lo que necesitan las rutas /library: Freesound (createCatalog) o la biblioteca local. */
export interface Catalog {
  categories(): Promise<LibraryResponse>
  search(rawQuery: unknown, rawPage: unknown): Promise<LibrarySearchResponse>
  audio(id: string): Promise<StoredObject>
}
