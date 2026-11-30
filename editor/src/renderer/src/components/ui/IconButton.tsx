import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'

import { usePreferences } from '../../data/preferences'
import styles from './IconButton.module.css'
import { Tooltip } from './Tooltip'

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
  /** Consejo al pasar el cursor (si están activados en Configuración). */
  tip?: string
}

export function IconButton({
  label,
  icon,
  variant = 'square',
  size = 'md',
  className,
  type = 'button',
  tip,
  ...rest
}: IconButtonProps): React.JSX.Element {
  const { tooltips } = usePreferences()
  const classes = [styles.button, styles[variant], styles[size], className].filter(Boolean)
  const withTip = tip !== undefined && tooltips

  const button = (
    <button
      type={type}
      aria-label={label}
      // El nombre nativo solo cuando no hay consejo, para no mostrar los dos.
      title={withTip ? undefined : label}
      className={classes.join(' ')}
      {...rest}
    >
      {icon}
    </button>
  )
  return withTip ? <Tooltip text={tip}>{button}</Tooltip> : button
}
