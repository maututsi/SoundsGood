import { X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'

import type { EngineClip, EngineCommand } from '../../../../shared/engine'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { IconButton } from '../ui/IconButton'
import { CLIP_TOOL_TITLES, type ClipTool } from './clip-tools'
import styles from './ClipTools.module.css'

interface PanelProps {
  tool: ClipTool
  /** id del elemento, para el aria-controls del botón de la barra. */
  id: string
  clip: EngineClip
  sampleRate: number
  disabled: boolean
  execute: (command: EngineCommand) => void
  onClose: () => void
}

/**
 * Panel de una herramienta del clip seleccionado (se abre desde la barra de
 * herramientas). Aplicar crea una entrada en el historial; Restablecer regresa
 * la herramienta a su valor neutro.
 */
export function ClipToolPanel({ tool, id, onClose, ...props }: PanelProps): React.JSX.Element {
  const title = CLIP_TOOL_TITLES[tool]
  return (
    <Card
      as="section"
      id={id}
      padding="md"
      className={styles.panel}
      aria-label={`${title} del clip`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <header className={styles.header}>
        <h3 className={styles.title}>{title}</h3>
        <IconButton
          label={`Cerrar ${title.toLowerCase()}`}
          icon={<X size={18} strokeWidth={1.5} />}
          size="sm"
          onClick={onClose}
        />
      </header>
      {tool === 'volume' && <VolumeForm {...props} />}
      {tool === 'fade' && <FadeForm {...props} />}
      {tool === 'effects' && <EffectsForm {...props} />}
      {tool === 'speed' && <SpeedForm {...props} />}
    </Card>
  )
}

type FormProps = Omit<PanelProps, 'tool' | 'id' | 'onClose'>

function ToolForm({
  disabled,
  onSubmit,
  children,
  apply,
  reset,
  onReset,
  hint
}: {
  disabled: boolean
  onSubmit: () => void
  children: ReactNode
  apply: string
  reset: string
  onReset: () => void
  hint?: string
}): React.JSX.Element {
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <fieldset disabled={disabled} className={styles.fields}>
        {children}
        {hint && <p className={styles.hint}>{hint}</p>}
        <div className={styles.actions}>
          <Button type="button" variant="link" size="sm" onClick={onReset}>
            {reset}
          </Button>
          <Button type="submit" variant="gradient">
            {apply}
          </Button>
        </div>
      </fieldset>
    </form>
  )
}

/** Número con su deslizador, los dos con el mismo valor. */
function NumberField({
  label,
  sliderLabel,
  min,
  max,
  step,
  value,
  onChange
}: {
  label: string
  sliderLabel: string
  min: number
  max: number
  step: number
  value: string
  onChange: (value: string) => void
}): React.JSX.Element {
  return (
    <div className={styles.field}>
      <label className={styles.label}>
        {label}
        <input
          className={styles.input}
          type="number"
          min={min}
          max={max}
          step={step}
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <input
        className={styles.slider}
        aria-label={sliderLabel}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value || min}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

function VolumeForm({ clip, disabled, execute }: FormProps): React.JSX.Element {
  const [gain, setGain] = useState(String(clip.gainDb))
  return (
    <ToolForm
      disabled={disabled}
      onSubmit={() => execute({ type: 'set_clip_gain', clipId: clip.id, gainDb: Number(gain) })}
      apply="Aplicar volumen"
      reset="Restablecer volumen"
      onReset={() => execute({ type: 'set_clip_gain', clipId: clip.id, gainDb: 0 })}
    >
      <NumberField
        label="Volumen (dB)"
        sliderLabel="Ajustar volumen"
        min={-60}
        max={24}
        step={0.1}
        value={gain}
        onChange={setGain}
      />
    </ToolForm>
  )
}

function FadeForm({ clip, sampleRate, disabled, execute }: FormProps): React.JSX.Element {
  const [fadeIn, setFadeIn] = useState(String(clip.fadeIn / sampleRate))
  const [fadeOut, setFadeOut] = useState(String(clip.fadeOut / sampleRate))
  const [smooth, setSmooth] = useState(clip.smoothFades)
  const duration = clip.length / sampleRate
  return (
    <ToolForm
      disabled={disabled}
      onSubmit={() =>
        execute({
          type: 'set_clip_fades',
          clipId: clip.id,
          fadeIn: Math.round(Number(fadeIn) * sampleRate),
          fadeOut: Math.round(Number(fadeOut) * sampleRate),
          smooth
        })
      }
      apply="Aplicar desvanecimientos"
      reset="Restablecer desvanecimientos"
      onReset={() =>
        execute({ type: 'set_clip_fades', clipId: clip.id, fadeIn: 0, fadeOut: 0, smooth: false })
      }
    >
      <div className={styles.row}>
        <label className={styles.label}>
          Entrada (s)
          <input
            className={styles.input}
            type="number"
            min="0"
            max={duration}
            step="any"
            required
            value={fadeIn}
            onChange={(event) => setFadeIn(event.target.value)}
          />
        </label>
        <label className={styles.label}>
          Salida (s)
          <input
            className={styles.input}
            type="number"
            min="0"
            max={duration}
            step="any"
            required
            value={fadeOut}
            onChange={(event) => setFadeOut(event.target.value)}
          />
        </label>
      </div>
      <label className={styles.label}>
        Curva
        <select
          className={styles.input}
          value={smooth ? 'smooth' : 'linear'}
          onChange={(event) => setSmooth(event.target.value === 'smooth')}
        >
          <option value="linear">Lineal</option>
          <option value="smooth">Suave</option>
        </select>
      </label>
    </ToolForm>
  )
}

function EffectsForm({ clip, disabled, execute }: FormProps): React.JSX.Element {
  const [echo, setEcho] = useState(String(clip.echo * 100))
  const [reverb, setReverb] = useState(String(clip.reverb * 100))
  return (
    <ToolForm
      disabled={disabled}
      onSubmit={() =>
        execute({
          type: 'set_clip_effects',
          clipId: clip.id,
          echo: Number(echo) / 100,
          reverb: Number(reverb) / 100
        })
      }
      apply="Aplicar efectos"
      reset="Restablecer efectos"
      onReset={() => execute({ type: 'set_clip_effects', clipId: clip.id, echo: 0, reverb: 0 })}
      hint="Eco de 300 ms. Los efectos terminan al final del clip."
    >
      <NumberField
        label="Eco (%)"
        sliderLabel="Ajustar eco"
        min={0}
        max={100}
        step={1}
        value={echo}
        onChange={setEcho}
      />
      <NumberField
        label="Reverberación (%)"
        sliderLabel="Ajustar reverberación"
        min={0}
        max={100}
        step={1}
        value={reverb}
        onChange={setReverb}
      />
    </ToolForm>
  )
}

function SpeedForm({ clip, disabled, execute }: FormProps): React.JSX.Element {
  const [speed, setSpeed] = useState(String(clip.speed))
  return (
    <ToolForm
      disabled={disabled}
      onSubmit={() => execute({ type: 'set_clip_speed', clipId: clip.id, speed: Number(speed) })}
      apply="Aplicar velocidad"
      reset="Restablecer velocidad"
      onReset={() => execute({ type: 'set_clip_speed', clipId: clip.id, speed: 1 })}
      hint="Conserva el tono y el inicio del clip."
    >
      <NumberField
        label="Velocidad (×)"
        sliderLabel="Ajustar velocidad"
        min={0.5}
        max={2}
        step={0.01}
        value={speed}
        onChange={setSpeed}
      />
    </ToolForm>
  )
}
