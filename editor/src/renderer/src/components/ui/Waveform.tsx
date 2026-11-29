import styles from './Waveform.module.css'

export interface WaveformProps {
  /** Amplitudes entre 0 y 1, una por barra. */
  peaks: number[]
  /** Alto en px del SVG. El ancho se adapta al contenedor. */
  height?: number
  className?: string
}

const BAR_WIDTH = 3
const GAP = 2.5

/** Forma de onda en barras verticales centradas, como en las tarjetas de los mockups. */
export function Waveform({ peaks, height = 60, className }: WaveformProps): React.JSX.Element {
  const width = peaks.length * (BAR_WIDTH + GAP) - GAP
  const middle = height / 2

  return (
    <svg
      className={[styles.waveform, className].filter(Boolean).join(' ')}
      viewBox={`0 0 ${Math.max(width, 1)} ${height}`}
      preserveAspectRatio="none"
      height={height}
      aria-hidden="true"
    >
      {peaks.map((peak, index) => {
        const barHeight = Math.max(2, Math.min(1, Math.max(0, peak)) * height)
        return (
          <rect
            key={index}
            x={index * (BAR_WIDTH + GAP)}
            y={middle - barHeight / 2}
            width={BAR_WIDTH}
            height={barHeight}
            rx={1.5}
          />
        )
      })}
    </svg>
  )
}
