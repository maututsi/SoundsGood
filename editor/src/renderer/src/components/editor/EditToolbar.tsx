import { Gauge, Scissors, Volume2, WandSparkles } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'

import type { EngineClip, EngineCommand } from '../../../../shared/engine'
import { useT } from '../../data/preferences'
import { Card } from '../ui/Card'
import { Tooltip } from '../ui/Tooltip'
import { ClipToolPanel } from './ClipTools'
import { CLIP_TOOL_TIPS, CLIP_TOOL_TITLES, type ClipTool } from './clip-tools'
import styles from './EditToolbar.module.css'

const ICON = { size: 24, strokeWidth: 1.5 } as const

/** Puntos de la mitad derecha del ícono de Desvanecer (alternados por fila). */
const FADE_DOTS = [3, 6, 9, 12, 15, 18].flatMap((y, row) =>
  [0, 1, 2].map((col) => ({ x: 13 + col * 3 + (row % 2) * 1.5, y }))
)

/** Cuadro mitad sólido y mitad punteado, como el ícono de Desvanecer del mockup. */
function FadeIcon(): React.JSX.Element {
  return (
    <svg width={ICON.size} height={ICON.size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="3" width="8" height="18" rx="1.5" fill="currentColor" />
      {FADE_DOTS.map(({ x, y }) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="2" height="2" fill="currentColor" />
      ))}
    </svg>
  )
}

const TOOLS: { tool: ClipTool; icon: ReactNode }[] = [
  { tool: 'volume', icon: <Volume2 {...ICON} /> },
  { tool: 'fade', icon: <FadeIcon /> },
  { tool: 'effects', icon: <WandSparkles {...ICON} /> },
  { tool: 'speed', icon: <Gauge {...ICON} /> }
]

export interface EditToolbarProps {
  /** Clip seleccionado; sin clip las herramientas quedan desactivadas. */
  clip: EngineClip | undefined
  sampleRate: number
  /** Mientras se importa o se procesa una edición. */
  busy: boolean
  /** Se está procesando una edición (se avisa junto a la barra). */
  processing: boolean
  /** Se puede cortar en la posición actual del cursor. */
  canCut: boolean
  onCut: () => void
  open: ClipTool | null
  onOpenChange: (tool: ClipTool | null) => void
  execute: (command: EngineCommand) => void
}

/**
 * Barra de herramientas del editor: Cortar actúa en el cursor; Volumen,
 * Desvanecer, Efectos y Velocidad abren el panel de esa herramienta debajo de
 * su botón (uno a la vez).
 */
export function EditToolbar({
  clip,
  sampleRate,
  busy,
  processing,
  canCut,
  onCut,
  open,
  onOpenChange,
  execute
}: EditToolbarProps): React.JSX.Element {
  const t = useT()
  const buttons = useRef<Partial<Record<ClipTool, HTMLButtonElement | null>>>({})
  const active = clip ? open : null
  // Distancia del botón activo al borde de la barra: el panel se abre debajo de él.
  const [offset, setOffset] = useState(0)

  function close(): void {
    if (active) buttons.current[active]?.focus()
    onOpenChange(null)
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.row}>
        <Card
          as="div"
          padding="none"
          className={styles.bar}
          role="toolbar"
          aria-label={t('tools.label')}
        >
          <Tooltip text={t('tips.cut')}>
            <button
              type="button"
              className={styles.tool}
              disabled={!canCut || busy}
              onClick={onCut}
            >
              <Scissors {...ICON} aria-hidden="true" />
              <span>{t('tools.cut')}</span>
            </button>
          </Tooltip>
          {TOOLS.map(({ tool, icon }) => (
            <Tooltip key={tool} text={clip ? t(CLIP_TOOL_TIPS[tool]) : t('tips.needsClip')}>
              <button
                ref={(element) => {
                  buttons.current[tool] = element
                }}
                type="button"
                className={[styles.tool, active === tool && styles.active]
                  .filter(Boolean)
                  .join(' ')}
                disabled={!clip}
                aria-expanded={active === tool}
                aria-controls={active === tool ? `herramienta-${tool}` : undefined}
                onClick={(event) => {
                  setOffset(event.currentTarget.offsetLeft)
                  onOpenChange(active === tool ? null : tool)
                }}
              >
                <span aria-hidden="true">{icon}</span>
                <span>{t(CLIP_TOOL_TITLES[tool])}</span>
              </button>
            </Tooltip>
          ))}
        </Card>
        {processing && (
          <span role="status" className={styles.status}>
            {t('tools.processing')}
          </span>
        )}
      </div>
      {active && clip && (
        <div className={styles.panelSlot} style={{ left: offset }}>
          <ClipToolPanel
            // Al cambiar el clip o sus valores (p. ej. al deshacer) el panel vuelve a leerlos.
            key={`${clip.id}:${clip.gainDb}:${clip.fadeIn}:${clip.fadeOut}:${clip.smoothFades}:${clip.echo}:${clip.reverb}:${clip.speed}`}
            id={`herramienta-${active}`}
            tool={active}
            clip={clip}
            sampleRate={sampleRate}
            disabled={busy}
            execute={execute}
            onClose={close}
          />
        </div>
      )}
    </div>
  )
}
