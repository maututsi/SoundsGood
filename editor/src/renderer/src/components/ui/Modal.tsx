import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import styles from './Modal.module.css'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  /** sm: modales de grabación; lg: "Elegir sonidos". */
  size?: 'sm' | 'lg'
  /** Centrar título y descripción (modales de grabación). */
  centered?: boolean
  children?: ReactNode
}

/**
 * Ventana modal con el fondo desenfocado. Se cierra con Escape o al hacer clic
 * fuera, y al cerrarse regresa el foco a donde estaba.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'sm',
  centered = false,
  children
}: ModalProps): React.JSX.Element | null {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const previouslyFocused = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      previouslyFocused?.focus()
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className={styles.overlay}
      data-testid="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={['iridescent', styles.dialog, styles[size], centered && styles.centered]
          .filter(Boolean)
          .join(' ')}
      >
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className={styles.description}>
            {description}
          </p>
        )}
        {children}
      </div>
    </div>,
    document.body
  )
}
