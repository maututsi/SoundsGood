import { Folder, House, Music, Trash2, UserRound, type LucideIcon } from 'lucide-react'
import { NavLink } from 'react-router'

import { useAccount } from '../../data/account'
import { initials } from '../../lib/format'
import { ACCOUNT_SECTION_PATH } from '../../lib/routes'
import styles from './Sidebar.module.css'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Inicio', icon: House },
  { to: '/proyectos', label: 'Proyectos', icon: Folder },
  { to: '/sonidos', label: 'Sonidos', icon: Music },
  { to: '/papelera', label: 'Papelera', icon: Trash2 }
]

function linkClass({ isActive }: { isActive: boolean }): string {
  return [styles.link, isActive && styles.active].filter(Boolean).join(' ')
}

export function Sidebar(): React.JSX.Element {
  const { account, status } = useAccount()
  // Sin sesión, el enlace invita a iniciarla (se hace en Mi cuenta).
  const name = account?.name ?? (status === 'loading' ? 'Cuenta' : 'Iniciar sesión')

  return (
    <aside className={['iridescent', styles.sidebar].join(' ')}>
      <nav aria-label="Menú principal">
        <p className={styles.heading} aria-hidden="true">
          Menú
        </p>
        <ul className={styles.list}>
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink to={to} end={to === '/'} className={linkClass}>
                <Icon size={24} strokeWidth={1.75} aria-hidden="true" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <NavLink
        to={account ? '/cuenta' : ACCOUNT_SECTION_PATH}
        className={({ isActive }) =>
          [styles.user, isActive && styles.active].filter(Boolean).join(' ')
        }
      >
        <span className={styles.avatar} aria-hidden="true">
          {account ? initials(account.name) : <UserRound size={20} strokeWidth={1.75} />}
        </span>
        <span className={styles.userText}>
          <span className={styles.userName}>{name}</span>
          <span className={styles.userHint}>Cuenta y configuración</span>
        </span>
      </NavLink>
    </aside>
  )
}
