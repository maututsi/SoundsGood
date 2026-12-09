// Antes de todas las pruebas: la base de prueba al día y el bucket creado.

import pg from 'pg'

import { migrate } from '../src/db/migrate.ts'
import { createS3Storage } from '../src/storage/storage.ts'
import { TEST_DATABASE_URL, TEST_STORAGE } from './env.ts'

export default async function setup(): Promise<void> {
  const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL })
  try {
    await migrate(pool)
  } catch (error) {
    throw new Error(
      `No se pudo preparar la base de prueba (${TEST_DATABASE_URL}). ` +
        '¿Está corriendo `docker compose up -d db storage` en backend/?',
      { cause: error }
    )
  } finally {
    await pool.end()
  }
  await createS3Storage(TEST_STORAGE).ensureBucket()
}
