// Conexiones de prueba. Por defecto, los servicios de docker-compose.yml.

import { loadConfig, type StorageConfig } from '../src/config.ts'

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://soundsgood:soundsgood@localhost:5433/soundsgood_test'

export const TEST_STORAGE: StorageConfig = {
  ...loadConfig().storage,
  bucket: process.env.TEST_S3_BUCKET ?? 'soundsgood-test'
}
