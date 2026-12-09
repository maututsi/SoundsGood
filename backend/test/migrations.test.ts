// Las migraciones contra una base nueva y vacía de PostgreSQL (la de Docker).

import { randomUUID } from 'node:crypto'

import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { listMigrations, migrate } from '../src/db/migrate.ts'
import { TEST_DATABASE_URL } from './env.ts'

const NAME = `soundsgood_migracion_${randomUUID().replaceAll('-', '').slice(0, 12)}`

function urlFor(database: string): string {
  const url = new URL(TEST_DATABASE_URL)
  url.pathname = `/${database}`
  return url.toString()
}

describe('migraciones', () => {
  let admin: pg.Pool
  let pool: pg.Pool

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: TEST_DATABASE_URL })
    await admin.query(`CREATE DATABASE ${NAME}`)
    pool = new pg.Pool({ connectionString: urlFor(NAME) })
  })

  afterAll(async () => {
    await pool?.end()
    await admin.query(`DROP DATABASE IF EXISTS ${NAME}`)
    await admin.end()
  })

  it('en una base vacía aplica todas, en orden', async () => {
    const all = await listMigrations()
    expect(all.length).toBeGreaterThan(0)
    expect(await migrate(pool)).toEqual(all)

    const { rows } = await pool.query<{ name: string }>(
      'SELECT name FROM schema_migrations ORDER BY name'
    )
    expect(rows.map((row) => row.name)).toEqual(all)
  })

  it('la segunda vez no aplica nada', async () => {
    expect(await migrate(pool)).toEqual([])
  })

  it('dos procesos a la vez no aplican la misma migración dos veces', async () => {
    const results = await Promise.all([migrate(pool), migrate(pool)])
    expect(results).toEqual([[], []])
  })

  it('crea las tablas de cuentas, sesiones y Tus audios', async () => {
    const { rows } = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' ORDER BY table_name`
    )
    expect(rows.map((row) => row.table_name)).toEqual([
      'schema_migrations',
      'sessions',
      'user_sounds',
      'users'
    ])
  })

  it('el correo es único sin importar mayúsculas', async () => {
    await pool.query(
      `INSERT INTO users (name, email, password_hash) VALUES ('Ana', 'ana@ejemplo.com', 'x')`
    )
    await expect(
      pool.query(
        `INSERT INTO users (name, email, password_hash) VALUES ('Otra', 'ANA@ejemplo.com', 'x')`
      )
    ).rejects.toMatchObject({ code: '23505' })
  })

  it('borrar un usuario borra sus sesiones y sus audios', async () => {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash) VALUES ('Beto', 'beto@ejemplo.com', 'x')
       RETURNING id`
    )
    const userId = rows[0].id
    await pool.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('\\x01', $1, now())`,
      [userId]
    )
    await pool.query(
      `INSERT INTO user_sounds
         (user_id, title, file_name, object_key, content_type, size_bytes, duration_seconds)
       VALUES ($1, 'Audio', 'a.wav', 'users/a.wav', 'audio/wav', 10, 1.5)`,
      [userId]
    )
    await pool.query('DELETE FROM users WHERE id = $1', [userId])

    const counts = await pool.query<{ sessions: string; sounds: string }>(
      `SELECT (SELECT count(*) FROM sessions WHERE user_id = $1) AS sessions,
              (SELECT count(*) FROM user_sounds WHERE user_id = $1) AS sounds`,
      [userId]
    )
    expect(counts.rows[0]).toEqual({ sessions: '0', sounds: '0' })
  })

  it('rechaza datos fuera de rango (nombre vacío, duración 0)', async () => {
    await expect(
      pool.query(`INSERT INTO users (name, email, password_hash) VALUES ('', 'c@e.com', 'x')`)
    ).rejects.toMatchObject({ code: '23514' })
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO users (name, email, password_hash) VALUES ('Caro', 'caro@e.com', 'x') RETURNING id`
    )
    await expect(
      pool.query(
        `INSERT INTO user_sounds
           (user_id, title, file_name, object_key, content_type, size_bytes, duration_seconds)
         VALUES ($1, 'Audio', 'a.wav', 'users/b.wav', 'audio/wav', 10, 0)`,
        [rows[0].id]
      )
    ).rejects.toMatchObject({ code: '23514' })
  })
})
