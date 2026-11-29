import { useMemo } from 'react'

import styles from './RecordDialog.module.css'

const POINTS = 96
const SIZE = 240
const RADIUS = 108

export interface LevelRingProps {
  /** Nivel RMS del micrófono, 0 – 1. */
  level: number
}

/**
 * El anillo que vibra mientras se graba: un círculo con el borde dentado cuyo
 * tamaño de picos sigue el nivel del micrófono.
 */
export function LevelRing({ level }: LevelRingProps): React.JSX.Element {
  // La voz suele tener un RMS de 0.05–0.3: se amplifica para que se note.
  const amount = Math.min(1, Math.sqrt(Math.max(0, level)) * 1.6)
  const path = useMemo(() => {
    // Cada nivel distinto mueve los picos a otro lado.
    const seed = Math.round(level * 10000)
    const points: string[] = []
    for (let i = 0; i < POINTS; i++) {
      const angle = (i / POINTS) * Math.PI * 2
      // Ruido repetible por punto y por nivel (sin Math.random, para pruebas estables).
      const noise = Math.abs(Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453) % 1
      const radius = RADIUS - 4 + (i % 2 === 0 ? 1 : -1) * amount * (4 + noise * 8)
      const x = SIZE / 2 + Math.cos(angle) * radius
      const y = SIZE / 2 + Math.sin(angle) * radius
      points.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    return points.join(' ') + ' Z'
  }, [amount, level])

  return (
    <svg
      className={styles.ring}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      aria-hidden="true"
      data-testid="level-ring"
      data-level={amount.toFixed(2)}
    >
      <defs>
        <linearGradient id="level-ring-stroke" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f5a3d6" />
          <stop offset="50%" stopColor="#a5b8f5" />
          <stop offset="100%" stopColor="#f5e6a3" />
        </linearGradient>
      </defs>
      <path d={path} fill="none" stroke="url(#level-ring-stroke)" strokeWidth="1.5" />
    </svg>
  )
}
