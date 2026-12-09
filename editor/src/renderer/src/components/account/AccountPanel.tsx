import { useState, type FormEvent } from 'react'

import { PASSWORD_MIN_LENGTH } from '../../../../shared/account'
import { useAccount } from '../../data/account'
import { errorMessage } from '../../data/backend'
import { useT } from '../../data/preferences'
import { Button } from '../ui/Button'
import styles from './AccountPanel.module.css'

type Mode = 'login' | 'register'

/**
 * "Mi cuenta": iniciar sesión o crear una cuenta en el backend y, con sesión,
 * ver los datos, cambiar el nombre y cerrar sesión. (No hay mockup de esta
 * pantalla: usa los controles de la app.)
 */
export function AccountPanel(): React.JSX.Element {
  const { status, account } = useAccount()
  const t = useT()
  if (status === 'loading') return <p className={styles.intro}>{t('common.loading')}</p>
  return account ? <Profile /> : <SignIn />
}

function SignIn(): React.JSX.Element {
  const { login, register } = useAccount()
  const t = useT()
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      if (mode === 'login') await login({ email, password })
      else await register({ name, email, password })
    } catch (cause) {
      setError(errorMessage(cause))
      setBusy(false)
    }
  }

  const registering = mode === 'register'

  return (
    <form
      className={styles.form}
      aria-label={registering ? t('account.register') : t('nav.signIn')}
      onSubmit={(event) => void handleSubmit(event)}
    >
      <p className={styles.intro}>
        {registering ? t('account.registerIntro') : t('account.signInIntro')}
      </p>

      {registering && (
        <label className={styles.field}>
          {t('rename.name')}
          <input
            className={styles.input}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            required
          />
        </label>
      )}
      <label className={styles.field}>
        {t('account.email')}
        <input
          className={styles.input}
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          required
        />
      </label>
      <label className={styles.field}>
        {t('account.password')}
        <input
          className={styles.input}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete={registering ? 'new-password' : 'current-password'}
          minLength={registering ? PASSWORD_MIN_LENGTH : undefined}
          aria-describedby={registering ? 'password-hint' : undefined}
          required
        />
      </label>
      {registering && (
        <span id="password-hint" className={styles.hint}>
          {t('account.passwordHint', { count: PASSWORD_MIN_LENGTH })}
        </span>
      )}

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <div className={styles.actions}>
        <Button type="submit" variant="primary" disabled={busy}>
          {registering ? t('account.register') : t('nav.signIn')}
        </Button>
        <Button
          type="button"
          variant="link"
          onClick={() => {
            setMode(registering ? 'login' : 'register')
            setError(null)
          }}
        >
          {registering ? t('account.haveAccount') : t('account.createOne')}
        </Button>
      </div>
    </form>
  )
}

function Profile(): React.JSX.Element {
  const { account, rename, logout } = useAccount()
  const t = useT()
  const [name, setName] = useState(account?.name ?? '')
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  async function handleRename(event: FormEvent): Promise<void> {
    event.preventDefault()
    setMessage(null)
    try {
      await rename(name)
      setMessage({ text: t('account.nameSaved'), error: false })
    } catch (cause) {
      setMessage({ text: errorMessage(cause), error: true })
    }
  }

  return (
    <form
      className={styles.form}
      aria-label={t('account.yours')}
      onSubmit={(event) => void handleRename(event)}
    >
      <p className={styles.intro}>
        {t('account.signedInAs')} <strong>{account?.email}</strong>.
      </p>
      <label className={styles.field}>
        {t('rename.name')}
        <span className={styles.nameRow}>
          <input
            className={styles.input}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
          />
          <Button type="submit" disabled={name.trim() === account?.name}>
            {t('common.save')}
          </Button>
        </span>
      </label>
      {message && (
        <p
          role={message.error ? 'alert' : 'status'}
          className={message.error ? styles.error : styles.hint}
        >
          {message.text}
        </p>
      )}
      <div className={styles.actions}>
        <Button type="button" variant="danger-outline" onClick={() => void logout()}>
          {t('account.signOut')}
        </Button>
      </div>
    </form>
  )
}
