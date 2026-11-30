import { createContext, useContext } from 'react'

import type { Account, LoginRequest, RegisterRequest } from '../../../shared/account'

export interface AccountValue {
  /** 'loading' mientras se lee la sesión guardada. */
  status: 'loading' | 'ready'
  /** null si no hay sesión iniciada. */
  account: Account | null
  /** Las acciones lanzan un Error con el mensaje para mostrar si fallan. */
  register: (input: RegisterRequest) => Promise<void>
  login: (input: LoginRequest) => Promise<void>
  logout: () => Promise<void>
  rename: (name: string) => Promise<void>
}

export const AccountContext = createContext<AccountValue | null>(null)

export function useAccount(): AccountValue {
  const value = useContext(AccountContext)
  if (!value) throw new Error('useAccount debe usarse dentro de <AccountProvider>')
  return value
}
