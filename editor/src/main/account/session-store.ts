// La sesión iniciada (token y datos de la cuenta) en la carpeta de datos de la
// app. El token se cifra con el almacén seguro del sistema (safeStorage de
// Electron, DPAPI en Windows) cuando está disponible.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import type { Account } from '../../shared/account'

export interface StoredSession {
  token: string
  account: Account
}

/** Cifra y descifra texto (safeStorage). null si el sistema no lo ofrece. */
export interface TokenCipher {
  encrypt(text: string): Buffer
  decrypt(data: Buffer): string
}

interface SessionFile {
  account: Account
  /** Base64 del token cifrado, o el token tal cual si no hay cifrado. */
  token: string
  encrypted: boolean
}

export interface SessionStore {
  load(): Promise<StoredSession | null>
  save(session: StoredSession): Promise<void>
  clear(): Promise<void>
}

export function createSessionStore(options: {
  file: string
  cipher: TokenCipher | null
}): SessionStore {
  const { file, cipher } = options

  return {
    async load() {
      let content: SessionFile
      try {
        content = JSON.parse(await readFile(file, 'utf8')) as SessionFile
      } catch {
        return null
      }
      if (!content?.account?.id || typeof content.token !== 'string') return null
      try {
        if (content.encrypted) {
          if (!cipher) return null
          return {
            account: content.account,
            token: cipher.decrypt(Buffer.from(content.token, 'base64'))
          }
        }
        return { account: content.account, token: content.token }
      } catch {
        // Otro usuario de Windows u otra máquina: no se puede descifrar.
        return null
      }
    },

    async save(session) {
      const content: SessionFile = cipher
        ? {
            account: session.account,
            token: cipher.encrypt(session.token).toString('base64'),
            encrypted: true
          }
        : { account: session.account, token: session.token, encrypted: false }
      await mkdir(dirname(file), { recursive: true })
      await writeFile(file, JSON.stringify(content, null, 2), 'utf8')
    },

    async clear() {
      await rm(file, { force: true })
    }
  }
}
