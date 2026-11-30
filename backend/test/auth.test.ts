import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { hashPassword, verifyPassword } from '../src/auth/passwords.ts'
import type { Account, Session } from '../src/contract.ts'
import { createTestApp, type TestContext } from './helpers.ts'

const ANA = { name: '  Ana   López ', email: 'Ana@Ejemplo.com', password: 'secreto123' }

describe('contraseñas', () => {
  it('el hash no guarda la contraseña y solo la correcta coincide', async () => {
    const hash = await hashPassword('secreto123')
    expect(hash).not.toContain('secreto123')
    expect(hash.startsWith('scrypt$')).toBe(true)
    expect(await verifyPassword('secreto123', hash)).toBe(true)
    expect(await verifyPassword('secreto124', hash)).toBe(false)
  })

  it('dos hashes de la misma contraseña son distintos (sal aleatoria)', async () => {
    expect(await hashPassword('igual')).not.toBe(await hashPassword('igual'))
  })

  it('un hash con otro formato no coincide', async () => {
    expect(await verifyPassword('x', 'md5$abc')).toBe(false)
  })
})

describe('cuentas', () => {
  let ctx: TestContext

  beforeEach(async () => {
    await ctx?.close()
    ctx = await createTestApp()
  })

  afterAll(() => ctx.close())

  const register = (payload: object) =>
    ctx.app.inject({ method: 'POST', url: '/auth/register', payload })
  const login = (payload: object) => ctx.app.inject({ method: 'POST', url: '/auth/login', payload })
  const me = (token?: string) =>
    ctx.app.inject({
      url: '/me',
      headers: token ? { authorization: `Bearer ${token}` } : {}
    })

  it('registro: crea la cuenta y regresa un token que sirve', async () => {
    const response = await register(ANA)
    expect(response.statusCode).toBe(201)
    const session = response.json<Session>()
    expect(session.token).toMatch(/^[\w-]{40,}$/)
    expect(session.account).toMatchObject({ name: 'Ana López', email: 'Ana@Ejemplo.com' })
    expect(session.account).not.toHaveProperty('password_hash')

    const profile = await me(session.token)
    expect(profile.statusCode).toBe(200)
    expect(profile.json<Account>().id).toBe(session.account.id)
  })

  it('la contraseña no se guarda en texto plano', async () => {
    await register(ANA)
    const { rows } = await ctx.pool.query<{ password_hash: string }>(
      'SELECT password_hash FROM users'
    )
    expect(rows[0].password_hash).not.toContain(ANA.password)
  })

  it('registro: el mismo correo con otras mayúsculas da 409', async () => {
    await register(ANA)
    const response = await register({ ...ANA, email: 'ana@ejemplo.COM' })
    expect(response.statusCode).toBe(409)
    expect(response.json()).toEqual({
      code: 'EMAIL_TAKEN',
      message: 'Ya hay una cuenta con ese correo.'
    })
  })

  it.each([
    [{ ...ANA, name: '   ' }, 'INVALID_NAME'],
    [{ ...ANA, name: 'x'.repeat(81) }, 'INVALID_NAME'],
    [{ ...ANA, email: 'sin-arroba' }, 'INVALID_EMAIL'],
    [{ ...ANA, password: 'corta' }, 'WEAK_PASSWORD'],
    [{ name: 'Ana' }, 'INVALID_EMAIL'],
    [{ ...ANA, password: 12345678 }, 'WEAK_PASSWORD']
  ])('registro inválido %j → 400 %s', async (payload, code) => {
    const response = await register(payload)
    expect(response.statusCode).toBe(400)
    expect(response.json().code).toBe(code)
  })

  it('inicio de sesión: correo sin importar mayúsculas y contraseña correcta', async () => {
    await register(ANA)
    const response = await login({ email: ' ana@ejemplo.com ', password: ANA.password })
    expect(response.statusCode).toBe(200)
    const session = response.json<Session>()
    expect((await me(session.token)).statusCode).toBe(200)
  })

  it('credenciales inválidas: contraseña mala y correo desconocido dan el mismo 401', async () => {
    await register(ANA)
    const wrongPassword = await login({ email: ANA.email, password: 'otra-cosa' })
    const unknownEmail = await login({ email: 'nadie@ejemplo.com', password: ANA.password })
    for (const response of [wrongPassword, unknownEmail]) {
      expect(response.statusCode).toBe(401)
      expect(response.json()).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'El correo o la contraseña no son correctos.'
      })
    }
  })

  it('ruta protegida sin token da 401', async () => {
    const response = await me()
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('UNAUTHORIZED')
  })

  it('un token inventado da 401 de sesión vencida', async () => {
    const response = await me('token-que-no-existe')
    expect(response.statusCode).toBe(401)
    expect(response.json().code).toBe('SESSION_EXPIRED')
  })

  it('una sesión vencida ya no sirve', async () => {
    const session = (await register(ANA)).json<Session>()
    await ctx.pool.query(`UPDATE sessions SET expires_at = now() - interval '1 second'`)
    expect((await me(session.token)).statusCode).toBe(401)
  })

  it('cerrar sesión invalida ese token, no los demás', async () => {
    const first = (await register(ANA)).json<Session>()
    const second = (await login(ANA)).json<Session>()
    const logout = await ctx.app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { authorization: `Bearer ${first.token}` }
    })
    expect(logout.statusCode).toBe(204)
    expect((await me(first.token)).statusCode).toBe(401)
    expect((await me(second.token)).statusCode).toBe(200)
  })

  it('cambiar el nombre', async () => {
    const session = (await register(ANA)).json<Session>()
    const response = await ctx.app.inject({
      method: 'PATCH',
      url: '/me',
      headers: { authorization: `Bearer ${session.token}` },
      payload: { name: 'Ana María' }
    })
    expect(response.statusCode).toBe(200)
    expect(response.json<Account>().name).toBe('Ana María')

    const empty = await ctx.app.inject({
      method: 'PATCH',
      url: '/me',
      headers: { authorization: `Bearer ${session.token}` },
      payload: { name: '' }
    })
    expect(empty.statusCode).toBe(400)
  })
})
