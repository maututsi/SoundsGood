// Migraciones: cada archivo de migrations/ (en orden por nombre) se aplica una
// sola vez, dentro de una transacción, y queda anotado en schema_migrations.

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type pg from 'pg'

const MIGRATIONS_DIR = join(import.meta.dirname, 'migrations')

/** Evita que dos procesos migren a la vez (p. ej. la API y las pruebas). */
const LOCK_ID = 7_340_001

export async function listMigrations(): Promise<string[]> {
  return (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith('.sql')).sort()
}

/** Aplica las migraciones que falten. Regresa los nombres de las que aplicó. */
export async function migrate(pool: pg.Pool): Promise<string[]> {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID])
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`)
    const done = new Set(
      (await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map(
        (row) => row.name
      )
    )
    const applied: string[] = []
    for (const name of await listMigrations()) {
      if (done.has(name)) continue
      const sql = await readFile(join(MIGRATIONS_DIR, name), 'utf8')
      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name])
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw new Error(`Falló la migración ${name}: ${(error as Error).message}`, {
          cause: error
        })
      }
      applied.push(name)
    }
    return applied
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => undefined)
    client.release()
  }
}
