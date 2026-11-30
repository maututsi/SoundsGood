import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createTestApp, type TestContext } from './helpers.ts'

describe('salud', () => {
  let ctx: TestContext

  beforeAll(async () => {
    ctx = await createTestApp()
  })

  afterAll(() => ctx.close())

  it('/health responde ok cuando la base contesta', async () => {
    const response = await ctx.app.inject('/health')
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ status: 'ok' })
  })

  it('una ruta que no existe da 404 con el formato de error', async () => {
    const response = await ctx.app.inject('/no-existe')
    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({ code: 'NOT_FOUND', message: 'Esa ruta no existe.' })
  })

  it('un JSON mal formado da 400 sin detalles internos', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{"email": '
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().message).toBe('El pedido no es válido.')
  })
})
