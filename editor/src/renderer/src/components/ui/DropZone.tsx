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
  /** Archivos que se sueltan sobre la zona. Sin esto la zona solo es visual. */
  onFiles?: (files: File[]) => void
  /** Etiqueta de la zona para lectores de pantalla. */
  label?: string
  className?: string
}

/** Zona punteada para arrastrar audios. */
export function DropZone({
  text,
  action,
  children,
  size = 'md',
  onFiles,
  label,
  className
}: DropZoneProps): React.JSX.Element {
  return (
    <div
      className={[styles.zone, styles[size], className].filter(Boolean).join(' ')}
      role={label ? 'region' : undefined}
      aria-label={label}
      onDragOver={onFiles ? (event) => event.preventDefault() : undefined}
      onDrop={
        onFiles
          ? (event) => {
              event.preventDefault()
              const files = [...event.dataTransfer.files]
              if (files.length > 0) onFiles(files)
            }
          : undefined
      }
    >
      <div className={styles.row}>
        <Upload size={22} strokeWidth={1.5} aria-hidden="true" />
        <span className={styles.text}>{text}</span>
        {action}
      </div>
      {children}
    </div>
  )
}
