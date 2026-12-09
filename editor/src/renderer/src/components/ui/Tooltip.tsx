import { cloneElement, useEffect, useId, useRef, useState, type ReactElement } from 'react'

import { usePreferences } from '../../data/preferences'
import styles from './Tooltip.module.css'

/** Espera antes de mostrar el consejo, para que no aparezca al solo pasar el mouse. */
export const TOOLTIP_DELAY_MS = 400

export interface TooltipProps {
  /** Qué hace el control, en palabras sencillas. */
  text: string
  /** Un solo elemento (normalmente un botón). */
  children: ReactElement<{ 'aria-describedby'?: string }>
  placement?: 'top' | 'bottom'
}

/**
 * Consejo al pasar el cursor o al llegar con el teclado (Configuración →
 * "Consejos al pasar el cursor"). Si están desactivados solo regresa el control.
 */
export function Tooltip({ text, children, placement = 'bottom' }: TooltipProps): React.JSX.Element {
  const { tooltips } = usePreferences()
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const id = useId()

  useEffect(() => () => clearTimeout(timer.current), [])

  if (!tooltips) return children

  function show(): void {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOpen(true), TOOLTIP_DELAY_MS)
  }
  function hide(): void {
    clearTimeout(timer.current)
    setOpen(false)
  }

  return (
    <span
      className={styles.anchor}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onMouseDown={hide}
      onKeyDown={(event) => {
        if (event.key === 'Escape') hide()
      }}
    >
      {cloneElement(children, { 'aria-describedby': open ? id : undefined })}
      {open && (
        <span role="tooltip" id={id} className={[styles.bubble, styles[placement]].join(' ')}>
          {text}
        </span>
      )}
    </span>
  )
}
