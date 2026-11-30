import { useLayoutEffect, useRef } from 'react'

import { usePreferences } from '../../data/preferences'
import { useElementWidth } from '../../engine/useElementWidth'
import { barsFromPeaks } from '../../lib/timeline'
import styles from './WaveformCanvas.module.css'

const BAR_WIDTH = 3
const BAR_GAP = 2
const WAVE_COLOR = '#47444d'

export interface WaveformCanvasProps {
  /** Picos [mín, máx, …] de la fuente completa, o null mientras llegan. */
  peaks: Float32Array | null
  samplesPerPeak: number
  /** Tramo de la fuente que muestra el clip, en samples. */
  sourceStart: number
  length: number
}

/** Forma de onda de un clip en barras, como en los mockups. Se adapta al ancho del clip. */
export function WaveformCanvas({
  peaks,
  samplesPerPeak,
  sourceStart,
  length
}: WaveformCanvasProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const width = useElementWidth(canvasRef)
  const { theme } = usePreferences()

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return // jsdom (pruebas) no tiene canvas

    const ratio = window.devicePixelRatio || 1
    const height = canvas.clientHeight
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, width, height)
    if (!peaks) return

    const bars = barsFromPeaks(
      peaks,
      samplesPerPeak,
      sourceStart,
      length,
      Math.floor(width / (BAR_WIDTH + BAR_GAP))
    )
    // El color sigue al tema (--color-wave en styles/tokens.css).
    context.fillStyle =
      getComputedStyle(canvas).getPropertyValue('--color-wave').trim() || WAVE_COLOR
    bars.forEach((amplitude, index) => {
      const barHeight = Math.max(2, amplitude * height)
      context.beginPath()
      context.roundRect(
        index * (BAR_WIDTH + BAR_GAP),
        (height - barHeight) / 2,
        BAR_WIDTH,
        barHeight,
        1.5
      )
      context.fill()
    })
  }, [peaks, samplesPerPeak, sourceStart, length, width, theme])

  return <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
}
