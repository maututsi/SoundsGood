import type { ButtonHTMLAttributes, ReactNode } from 'react'

import styles from './Button.module.css'
import { Tooltip } from './Tooltip'

export type ButtonVariant =
  | 'primary' // fondo negro (pestaña o filtro activo)
  | 'secondary' // blanco con borde fino ("Elige un sonido", "Restaurar")
  | 'gradient' // degradado suave con borde ("Usar", "Exportar ahora")
  | 'danger-outline' // borde rojo ("Vaciar papelera")
  | 'link' // texto subrayado ("Ver todos")
  | 'danger-link' // texto rojo ("Eliminar para siempre")

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  /** Consejo al pasar el cursor (si están activados en Configuración). */
  tip?: string
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  type = 'button',
  tip,
  ...rest
}: ButtonProps): React.JSX.Element {
  const classes = [styles.button, styles[variant], styles[size], className].filter(Boolean)

  const button = (
    <button type={type} className={classes.join(' ')} {...rest}>
      {icon && (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </button>
  )
  return tip === undefined ? button : <Tooltip text={tip}>{button}</Tooltip>
}
