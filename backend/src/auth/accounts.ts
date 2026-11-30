// Cuentas y sesiones en PostgreSQL.

import { createHash, randomBytes } from 'node:crypto'

import type pg from 'pg'

import { PASSWORD_MIN_LENGTH, type Account, type Session } from '../contract.ts'
import { badRequest, HttpError, unauthorized } from '../errors.ts'
import { hashPassword, verifyPassword } from './passwords.ts'

/** Una sesión dura 30 días desde que se inicia. */
export const SESSION_DAYS = 30

interface UserRow {
  id: string
  name: string
  email: string
  password_hash: string
  created_at: Date
}

function toAccount(row: UserRow): Account {
  return { id: row.id, name: row.name, email: row.email, createdAt: row.created_at.toISOString() }
}

const hashToken = (token: string): Buffer => createHash('sha256').update(token).digest()

/** Hash de una contraseña que no existe, para que un correo desconocido tarde lo mismo. */
let dummyHash: Promise<string> | null = null

export function cleanName(name: unknown): string {
  const clean = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : ''
  if (!clean) throw badRequest('Escribe tu nombre.', 'INVALID_NAME')
  if (clean.length > 80)
    throw badRequest('El nombre puede tener hasta 80 caracteres.', 'INVALID_NAME')
  return clean
}

function cleanEmail(email: unknown): string {
  const clean = typeof email === 'string' ? email.trim() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || clean.length > 254)
    throw badRequest('Escribe un correo válido.', 'INVALID_EMAIL')
  return clean
}

export function createAccounts(pool: pg.Pool) {
  async function startSession(row: UserRow): Promise<Session> {
    const token = randomBytes(32).toString('base64url')
    await pool.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES ($1, $2, now() + make_interval(days => $3))`,
      [hashToken(token), row.id, SESSION_DAYS]
    )
    return { token, account: toAccount(row) }
  }

  return {
    async register(input: {
      name?: unknown
      email?: unknown
      password?: unknown
    }): Promise<Session> {
      const name = cleanName(input.name)
      const email = cleanEmail(input.email)
      const password = typeof input.password === 'string' ? input.password : ''
      if (password.length < PASSWORD_MIN_LENGTH)
        throw badRequest(
          `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
          'WEAK_PASSWORD'
        )
      try {
        const { rows } = await pool.query<UserRow>(
          `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING *`,
          [name, email, await hashPassword(password)]
        )
        return await startSession(rows[0])
      } catch (error) {
        if ((error as { code?: string }).code === '23505')
          throw new HttpError(409, 'EMAIL_TAKEN', 'Ya hay una cuenta con ese correo.')
        throw error
      }
    },

    async login(input: { email?: unknown; password?: unknown }): Promise<Session> {
      const email = typeof input.email === 'string' ? input.email.trim() : ''
      const password = typeof input.password === 'string' ? input.password : ''
      const { rows } = await pool.query<UserRow>(
        'SELECT * FROM users WHERE lower(email) = lower($1)',
        [email]
      )
      const user = rows[0]
      dummyHash ??= hashPassword('contraseña-que-no-existe')
      const ok = await verifyPassword(password, user?.password_hash ?? (await dummyHash))
      if (!user || !ok)
        throw unauthorized('El correo o la contraseña no son correctos.', 'INVALID_CREDENTIALS')
      return startSession(user)
    },

    /** La cuenta del token, o null si no existe o ya venció. */
    async fromToken(token: string): Promise<Account | null> {
      const { rows } = await pool.query<UserRow>(
        `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [hashToken(token)]
      )
      return rows[0] ? toAccount(rows[0]) : null
    },

    async logout(token: string): Promise<void> {
      await pool.query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)])
    },

    async rename(userId: string, name: unknown): Promise<Account> {
      const { rows } = await pool.query<UserRow>(
        'UPDATE users SET name = $2 WHERE id = $1 RETURNING *',
        [userId, cleanName(name)]
      )
      if (!rows[0]) throw unauthorized()
      return toAccount(rows[0])
    }
  }
}

export type Accounts = ReturnType<typeof createAccounts>
