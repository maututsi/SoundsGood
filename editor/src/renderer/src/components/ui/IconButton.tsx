import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

import styles from './IconButton.module.css'

export type IconButtonVariant =
  | 'square' // cuadro con borde (deshacer, rehacer, zoom, filtro)
  | 'orb' // círculo con degradado (siguiente página, pausa)
  | 'ink' // círculo negro (reproducir un sonido)
  | 'ghost' // solo el ícono (favorito, menú, cerrar)

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Texto para lectores de pantalla (el botón no tiene texto visible). */
  label: string
  icon: ReactNode
  variant?: IconButtonVariant
  size?: 'sm' | 'md' | 'lg'
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({
  label,
  icon,
  variant = 'square',
  size = 'md',
  className,
  type = 'button',
  ...rest
}: IconButtonProps): React.JSX.Element {
  const classes = [styles.button, styles[variant], styles[size], className].filter(Boolean)

  return (
    <button type={type} aria-label={label} title={label} className={classes.join(' ')} {...rest}>
      {icon}
    </button>
  )
}
