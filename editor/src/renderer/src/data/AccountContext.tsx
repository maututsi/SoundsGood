import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import type { AccountState } from '../../../shared/account'
import { AccountContext, type AccountValue } from './account'
import { errorMessage } from './backend'

/** Ejecuta la llamada y, si falla, lanza un Error con el mensaje limpio. */
async function call<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (error) {
    throw new Error(errorMessage(error))
  }
}

/** La sesión del backend (etapa 9), que vive en el proceso principal. */
export function AccountProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [state, setState] = useState<AccountState | null>(null)

  useEffect(() => {
    let cancelled = false
    const stop = window.account.onChange((next) => setState(next))
    window.account.get().then(
      (next) => !cancelled && setState(next),
      () => !cancelled && setState({ account: null })
    )
    return () => {
      cancelled = true
      stop()
    }
  }, [])

  const run = useCallback(async (promise: Promise<AccountState>) => {
    setState(await call(promise))
  }, [])

  const value = useMemo<AccountValue>(
    () => ({
      status: state ? 'ready' : 'loading',
      account: state?.account ?? null,
      register: (input) => run(window.account.register(input)),
      login: (input) => run(window.account.login(input)),
      logout: () => run(window.account.logout()),
      rename: (name) => run(window.account.rename(name))
    }),
    [state, run]
  )

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
}
