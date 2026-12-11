import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

import { IconButton } from './IconButton'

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
  /** Elemento que recibe el foco al abrir (por defecto, el propio diálogo). */
  initialFocusRef?: RefObject<HTMLElement | null>
  /** Cerrar al hacer clic fuera (no conviene mientras se graba). Escape siempre cierra. */
  closeOnOutsideClick?: boolean
  /** Mostrar la ✕ arriba a la derecha, que cierra como Escape. */
  closeButton?: boolean
  /** Desactivar la ✕ (p. ej. mientras se guarda la grabación). */
  closeDisabled?: boolean
  children?: ReactNode
}

/**
 * Ventana modal con el fondo desenfocado. Se cierra con Escape, al hacer clic
 * fuera o con la ✕ (closeButton), y al cerrarse regresa el foco a donde estaba.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'sm',
  centered = false,
  initialFocusRef,
  closeOnOutsideClick = true,
  closeButton = false,
  closeDisabled = false,
  children
}: ModalProps): React.JSX.Element | null {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  // onClose suele ser una función nueva en cada render; se guarda en un ref para
  // que el efecto de foco no se reinicie (y mueva el foco) cada vez.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!open) return

    const previouslyFocused = document.activeElement as HTMLElement | null
    const firstFocus = initialFocusRef?.current ?? dialogRef.current
    firstFocus?.focus()

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      previouslyFocused?.focus()
    }
  }, [open, initialFocusRef])

  if (!open) return null

  return createPortal(
    <div
      className={styles.overlay}
      data-testid="modal-overlay"
      onMouseDown={(event) => {
        if (closeOnOutsideClick && event.target === event.currentTarget) onClose()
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
        {closeButton && (
          <IconButton
            variant="ghost"
            label="Cerrar"
            icon={<X size={22} strokeWidth={1.75} />}
            className={styles.close}
            disabled={closeDisabled}
            onClick={onClose}
          />
        )}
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
