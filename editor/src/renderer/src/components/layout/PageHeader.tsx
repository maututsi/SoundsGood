import type { ReactNode } from 'react'

import styles from './PageHeader.module.css'

export interface PageHeaderProps {
  title: string
  /** Texto chico arriba del título (fecha en Inicio). */
  eyebrow?: string
  /** Texto gris debajo del título. */
  subtitle?: string
  /** Elemento antes del título (flecha de regreso). */
  leading?: ReactNode
  /** Botones a la derecha. */
  actions?: ReactNode
  size?: 'md' | 'lg'
}

export function PageHeader({
  title,
  eyebrow,
  subtitle,
  leading,
  actions,
  size = 'lg'
}: PageHeaderProps): React.JSX.Element {
  return (
    <header className={styles.header}>
      <div className={styles.text}>
        {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
        <div className={styles.titleRow}>
          {leading}
          <h1 className={[styles.title, styles[size]].join(' ')}>{title}</h1>
        </div>
        {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      </div>
      {actions && <div className={styles.actions}>{actions}</div>}
    </header>
  )
}
