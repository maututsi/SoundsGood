import type { HTMLAttributes } from 'react'

import styles from './Card.module.css'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Elemento HTML que se renderiza (section, aside, div…). */
  as?: 'div' | 'section' | 'aside' | 'nav' | 'article'
  /** Fondo con el degradado de color (tarjeta "Empezar un proyecto"). */
  tinted?: boolean
  padding?: 'none' | 'md' | 'lg'
}

/** Tarjeta de vidrio con borde iridiscente, la superficie base de la app. */
export function Card({
  as: Element = 'div',
  tinted = false,
  padding = 'lg',
  className,
  children,
  ...rest
}: CardProps): React.JSX.Element {
  const classes = [
    'iridescent',
    styles.card,
    tinted && styles.tinted,
    styles[`padding-${padding}`],
    className
  ].filter(Boolean)

  return (
    <Element className={classes.join(' ')} {...rest}>
      {children}
    </Element>
  )
}
