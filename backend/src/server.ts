// Arranque de la API: migra la base, crea el bucket y escucha en PORT.

import pg from 'pg'

import { buildApp } from './app.ts'
import { loadConfig } from './config.ts'
import { migrate } from './db/migrate.ts'
import { createFreesound } from './library/freesound.ts'
import { createS3Storage } from './storage/storage.ts'

const config = loadConfig()
const pool = new pg.Pool({ connectionString: config.databaseUrl })

const applied = await migrate(pool)
if (applied.length) console.log(`Migraciones aplicadas: ${applied.join(', ')}`)

const storage = createS3Storage(config.storage)
await storage.ensureBucket()

if (!config.freesoundApiKey)
  console.warn('Falta FREESOUND_API_KEY: la Biblioteca responderá 503 hasta que se configure.')

const app = await buildApp({
  pool,
  storage,
  freesound: createFreesound({ apiKey: config.freesoundApiKey }),
  maxUploadBytes: config.maxUploadBytes,
  logger: true
})

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => {
    void app.close().then(() => pool.end())
  })

await app.listen({ port: config.port, host: config.host })
