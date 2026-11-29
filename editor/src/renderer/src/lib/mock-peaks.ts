/**
 * Picos de ejemplo deterministas (misma semilla → misma forma), mientras no hay
 * picos reales del motor. Imitan voz: grupos de energía separados por pausas.
 */
export function mockPeaks(seed: string, count: number): number[] {
  let state = 0
  for (const char of seed) state = (state * 31 + char.charCodeAt(0)) >>> 0
  const random = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }

  const peaks: number[] = []
  let envelope = 0.5
  for (let i = 0; i < count; i++) {
    if (i % 8 === 0) envelope = 0.25 + random() * 0.75
    peaks.push(Math.max(0.12, envelope * (0.35 + random() * 0.65)))
  }
  return peaks
}
