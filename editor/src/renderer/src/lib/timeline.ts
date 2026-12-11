// Cálculos de la línea de tiempo: escala, marcas de la regla y picos para dibujar.

/** Mínimo de segundos visibles, para que un clip corto no ocupe toda la pantalla. */
export const MIN_VISIBLE_SECONDS = 30

/** Niveles de zoom de la línea de tiempo: las lupas − y + pasan al anterior o al siguiente. */
export const ZOOM_LEVELS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8]

/** El nivel siguiente (acercar) o el anterior (alejar); se queda en el extremo. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_LEVELS.find((level) => level > zoom) ?? zoom
  return ZOOM_LEVELS.findLast((level) => level < zoom) ?? zoom
}
/** Espacio libre a la derecha del último clip (fracción de la duración). */
const TRAILING_SPACE = 0.08

/** Píxeles por segundo para que todo el proyecto quepa en `width` píxeles. */
export function pixelsPerSecond(width: number, durationSeconds: number): number {
  const visible = Math.max(MIN_VISIBLE_SECONDS, durationSeconds * (1 + TRAILING_SPACE))
  return Math.max(0, width) / visible
}

const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800]

/**
 * Marcas de la regla (en segundos) entre 0 y `visibleSeconds`, con el paso más
 * chico que deje al menos `minSpacing` píxeles entre marcas.
 */
export function rulerTicks(visibleSeconds: number, pps: number, minSpacing = 80): number[] {
  if (pps <= 0 || visibleSeconds <= 0) return [0]
  const step = TICK_STEPS.find((candidate) => candidate * pps >= minSpacing) ?? TICK_STEPS.at(-1)!
  const ticks: number[] = []
  for (let t = 0; t <= visibleSeconds + 1e-9; t += step) ticks.push(t)
  return ticks
}

/**
 * Reduce los picos de una fuente ([mín, máx, …], uno por cada `samplesPerPeak`)
 * a `bars` amplitudes entre 0 y 1 para el tramo [sourceStart, sourceStart + length).
 */
export function barsFromPeaks(
  peaks: ArrayLike<number>,
  samplesPerPeak: number,
  sourceStart: number,
  length: number,
  bars: number
): number[] {
  const result: number[] = []
  if (bars <= 0 || length <= 0 || peaks.length === 0) return result

  const totalPeaks = peaks.length / 2
  for (let bar = 0; bar < bars; bar++) {
    const from = sourceStart + (bar / bars) * length
    const to = sourceStart + ((bar + 1) / bars) * length
    const first = Math.min(totalPeaks - 1, Math.floor(from / samplesPerPeak))
    const last = Math.min(totalPeaks - 1, Math.max(first, Math.ceil(to / samplesPerPeak) - 1))

    let amplitude = 0
    for (let i = first; i <= last; i++) {
      amplitude = Math.max(amplitude, Math.abs(peaks[i * 2]), Math.abs(peaks[i * 2 + 1]))
    }
    result.push(Math.min(1, amplitude))
  }
  return result
}

/** Segundos de un clic en la línea de tiempo, limitado a [0, maxSeconds]. */
export function secondsAt(x: number, pps: number, maxSeconds: number): number {
  if (pps <= 0) return 0
  return Math.min(maxSeconds, Math.max(0, x / pps))
}
