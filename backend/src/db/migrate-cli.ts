// npm run migrate: aplica las migraciones pendientes a DATABASE_URL.

import pg from 'pg'

import { loadConfig } from '../config.ts'
import { migrate } from './migrate.ts'

const pool = new pg.Pool({ connectionString: loadConfig().databaseUrl })
try {
  const applied = await migrate(pool)
  console.log(
    applied.length ? `Migraciones aplicadas: ${applied.join(', ')}` : 'La base ya está al día.'
  )
} finally {
  await pool.end()
}
