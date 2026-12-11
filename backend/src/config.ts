// Configuración desde variables de entorno. Los valores por defecto son los de
// docker-compose.yml corriendo en la misma máquina (fuera de Docker).

import { join } from 'node:path'

/** El catálogo de demo que trae el repo (backend/local-library/sonidos.json). */
export const DEFAULT_LOCAL_LIBRARY = join(
  import.meta.dirname,
  '..',
  'local-library',
  'sonidos.json'
)

export interface Config {
  port: number
  host: string
  databaseUrl: string
  storage: StorageConfig
  freesoundApiKey: string | null
  /** JSON de la biblioteca local, la que se usa si no hay clave de Freesound. */
  localLibraryFile: string
  /** Tamaño máximo de un audio subido, en bytes. */
  maxUploadBytes: number
}

export interface StorageConfig {
  endPoint: string
  port: number
  useSSL: boolean
  accessKey: string
  secretKey: string
  bucket: string
}

function int(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: int(env.PORT, 3000),
    host: env.HOST ?? '0.0.0.0',
    databaseUrl: env.DATABASE_URL ?? 'postgres://soundsgood:soundsgood@localhost:5433/soundsgood',
    storage: {
      endPoint: env.S3_ENDPOINT ?? 'localhost',
      port: int(env.S3_PORT, 9000),
      useSSL: env.S3_USE_SSL === 'true',
      accessKey: env.S3_ACCESS_KEY ?? 'soundsgood',
      secretKey: env.S3_SECRET_KEY ?? 'soundsgood-secret',
      bucket: env.S3_BUCKET ?? 'soundsgood'
    },
    freesoundApiKey: env.FREESOUND_API_KEY?.trim() || null,
    localLibraryFile: env.LOCAL_LIBRARY_FILE?.trim() || DEFAULT_LOCAL_LIBRARY,
    maxUploadBytes: int(env.MAX_UPLOAD_MB, 100) * 1024 * 1024
  }
}
