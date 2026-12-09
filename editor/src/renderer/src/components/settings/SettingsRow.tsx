import type { ReactNode } from 'react'

import styles from './Settings.module.css'

/** Una opción de Configuración: título y descripción a la izquierda, control a la derecha. */
export function SettingsRow({
  title,
  description,
  children
}: {
  title: string
  description: ReactNode
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className={styles.row}>
      <div>
        <p>{title}</p>
        <p className={styles.description}>{description}</p>
      </div>
      <div className={styles.control}>{children}</div>
    </div>
  )
}
