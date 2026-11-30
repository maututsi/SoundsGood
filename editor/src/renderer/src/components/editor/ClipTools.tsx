import { useState } from 'react'
import type { EngineClip, EngineCommand } from '../../../../shared/engine'
import { Button } from '../ui/Button'
import styles from './ClipTools.module.css'

export function ClipTools({
  clip,
  sampleRate,
  disabled,
  execute
}: {
  clip: EngineClip
  sampleRate: number
  disabled: boolean
  execute: (command: EngineCommand) => void
}): React.JSX.Element {
  const [speed, setSpeed] = useState(String(clip.speed))
  const [echo, setEcho] = useState(String(clip.echo * 100))
  const [reverb, setReverb] = useState(String(clip.reverb * 100))
  const [gain, setGain] = useState(String(clip.gainDb))
  const [fadeIn, setFadeIn] = useState(String(clip.fadeIn / sampleRate))
  const [fadeOut, setFadeOut] = useState(String(clip.fadeOut / sampleRate))
  const [smooth, setSmooth] = useState(clip.smoothFades)
  const duration = clip.length / sampleRate
  return (
    <section className={styles.panel} aria-label="Herramientas del clip">
      <h3>Herramientas del clip</h3>
      <div className={styles.tools}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            execute({ type: 'set_clip_gain', clipId: clip.id, gainDb: Number(gain) })
          }}
        >
          <fieldset disabled={disabled}>
            <legend>Volumen</legend>
            <label>
              Volumen (dB)
              <input
                type="number"
                min="-60"
                max="24"
                step="0.1"
                required
                value={gain}
                onChange={(event) => setGain(event.target.value)}
              />
            </label>
            <input
              aria-label="Ajustar volumen"
              type="range"
              min="-60"
              max="24"
              step="0.1"
              value={gain || 0}
              onChange={(event) => setGain(event.target.value)}
            />
            <Button type="submit">Aplicar volumen</Button>
            <Button
              type="button"
              onClick={() => execute({ type: 'set_clip_gain', clipId: clip.id, gainDb: 0 })}
            >
              Restablecer volumen
            </Button>
          </fieldset>
        </form>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            execute({
              type: 'set_clip_fades',
              clipId: clip.id,
              fadeIn: Math.round(Number(fadeIn) * sampleRate),
              fadeOut: Math.round(Number(fadeOut) * sampleRate),
              smooth
            })
          }}
        >
          <fieldset disabled={disabled}>
            <legend>Desvanecer</legend>
            <label>
              Entrada (s)
              <input
                type="number"
                min="0"
                max={duration}
                step="any"
                required
                value={fadeIn}
                onChange={(event) => setFadeIn(event.target.value)}
              />
            </label>
            <label>
              Salida (s)
              <input
                type="number"
                min="0"
                max={duration}
                step="any"
                required
                value={fadeOut}
                onChange={(event) => setFadeOut(event.target.value)}
              />
            </label>
            <label>
              Curva
              <select
                value={smooth ? 'smooth' : 'linear'}
                onChange={(event) => setSmooth(event.target.value === 'smooth')}
              >
                <option value="linear">Lineal</option>
                <option value="smooth">Suave</option>
              </select>
            </label>
            <Button type="submit">Aplicar desvanecimientos</Button>
            <Button
              type="button"
              onClick={() =>
                execute({
                  type: 'set_clip_fades',
                  clipId: clip.id,
                  fadeIn: 0,
                  fadeOut: 0,
                  smooth: false
                })
              }
            >
              Restablecer desvanecimientos
            </Button>
          </fieldset>
        </form>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            execute({
              type: 'set_clip_effects',
              clipId: clip.id,
              echo: Number(echo) / 100,
              reverb: Number(reverb) / 100
            })
          }}
        >
          <fieldset disabled={disabled}>
            <legend>Efectos</legend>
            <label>
              Eco (%)
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                required
                value={echo}
                onChange={(event) => setEcho(event.target.value)}
              />
            </label>
            <label>
              Reverberación (%)
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                required
                value={reverb}
                onChange={(event) => setReverb(event.target.value)}
              />
            </label>
            <p>Eco de 300 ms. Los efectos terminan al final del clip.</p>
            <Button type="submit">Aplicar efectos</Button>
            <Button
              type="button"
              onClick={() =>
                execute({ type: 'set_clip_effects', clipId: clip.id, echo: 0, reverb: 0 })
              }
            >
              Restablecer efectos
            </Button>
          </fieldset>
        </form>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            execute({ type: 'set_clip_speed', clipId: clip.id, speed: Number(speed) })
          }}
        >
          <fieldset disabled={disabled}>
            <legend>Velocidad</legend>
            <label>
              Velocidad (×)
              <input
                type="number"
                min="0.5"
                max="2"
                step="0.01"
                required
                value={speed}
                onChange={(event) => setSpeed(event.target.value)}
              />
            </label>
            <p>Conserva el tono y el inicio del clip.</p>
            <Button type="submit">Aplicar velocidad</Button>
            <Button
              type="button"
              onClick={() => execute({ type: 'set_clip_speed', clipId: clip.id, speed: 1 })}
            >
              Restablecer velocidad
            </Button>
          </fieldset>
        </form>
      </div>
    </section>
  )
}
