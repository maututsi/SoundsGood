// Errores con código HTTP y un mensaje en español para el usuario.

export class HttpError extends Error {
  readonly statusCode: number
  readonly code: string

  constructor(statusCode: number, code: string, message: string) {
    super(message)
    this.statusCode = statusCode
    this.code = code
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST'): HttpError =>
  new HttpError(400, code, message)

export const unauthorized = (
  message = 'Inicia sesión para continuar.',
  code = 'UNAUTHORIZED'
): HttpError => new HttpError(401, code, message)

export const notFound = (message: string): HttpError => new HttpError(404, 'NOT_FOUND', message)
