import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

import styles from './Button.module.css'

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
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps): React.JSX.Element {
  const classes = [styles.button, styles[variant], styles[size], className].filter(Boolean)

  return (
    <button type={type} className={classes.join(' ')} {...rest}>
      {icon && (
        <span className={styles.icon} aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </button>
  )
}
