import { Upload } from 'lucide-react'
import type { ReactNode } from 'react'

import styles from './DropZone.module.css'

export interface DropZoneProps {
  text: string
  /** Botón o contenido a la derecha del texto. */
  action?: ReactNode
  /** Filas extra debajo ("También puedes…"). */
  children?: ReactNode
  size?: 'md' | 'lg'
}

/**
 * Zona punteada para arrastrar audios. Por ahora solo es visual; arrastrar e
 * importar llega con el motor en la etapa 3.
 */
export function DropZone({
  text,
  action,
  children,
  size = 'md'
}: DropZoneProps): React.JSX.Element {
  return (
    <div className={[styles.zone, styles[size]].join(' ')}>
      <div className={styles.row}>
        <Upload size={22} strokeWidth={1.5} aria-hidden="true" />
        <span className={styles.text}>{text}</span>
        {action}
      </div>
      {children}
    </div>
  )
}
