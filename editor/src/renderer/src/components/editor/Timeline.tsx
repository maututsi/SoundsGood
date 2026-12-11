import { VolumeX } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'

import type {
  EngineCommand,
  EngineClip,
  EngineProjectState,
  TransportState
} from '../../../../shared/engine'
import { PEAK_SAMPLES, usePeaks } from '../../engine/usePeaks'
import { useElementWidth } from '../../engine/useElementWidth'
import { formatDuration } from '../../lib/format'
import { pixelsPerSecond, rulerTicks, secondsAt } from '../../lib/timeline'
import { WaveformCanvas } from './WaveformCanvas'
import styles from './Timeline.module.css'

export interface TimelineProps {
  selected: string | null
  onSelect: (id: string) => void
  onExecute: (command: EngineCommand) => void
  zoom: number
  project: EngineProjectState
  transport: TransportState | null
  onSeek: (seconds: number) => void
}

function Clip({
  projectId,
  clip,
  fileName,
  pps,
  sampleRate,
  selected,
  onSelect
}: {
  projectId: string
  clip: EngineClip
  fileName: string
  pps: number
  sampleRate: number
  selected: boolean
  onSelect: () => void
}): React.JSX.Element {
  const peaks = usePeaks(projectId, clip.sourceId)

  return (
    <div
      className={styles.clip}
      role="button"
      tabIndex={0}
      aria-label={`Clip ${fileName}`}
      aria-pressed={selected}
      draggable
      onClick={(event) => {
        event.stopPropagation()
        onSelect()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onSelect()
      }}
      onDragStart={(event) => {
        onSelect()
        event.dataTransfer.setData(
          'application/x-soundsgood-clip',
          JSON.stringify({
            id: clip.id,
            offset: event.clientX - event.currentTarget.getBoundingClientRect().left
          })
        )
        event.dataTransfer.effectAllowed = 'move'
      }}
      data-testid="clip"
      style={{
        left: (clip.timelineStart / sampleRate) * pps,
        width: (clip.length / sampleRate) * pps
      }}
    >
      <span className={styles.clipName}>{fileName}</span>
      <div className={styles.clipWave}>
        <WaveformCanvas
          peaks={peaks}
          samplesPerPeak={PEAK_SAMPLES}
          sourceStart={Math.round(clip.sourceStart * clip.speed)}
          length={Math.round(clip.length * clip.speed)}
        />
      </div>
    </div>
  )
}

/** Regla, pistas con sus clips y el cursor de reproducción. Clic para mover el cursor. */
export function Timeline({
  project,
  transport,
  onSeek,
  selected,
  onSelect,
  onExecute,
  zoom
}: TimelineProps): React.JSX.Element {
  const lanesRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const width = Math.max(0, useElementWidth(viewportRef) - 72)

  const { sampleRate } = project
  const durationSeconds = project.length / sampleRate
  const pps = pixelsPerSecond(width, durationSeconds) * zoom
  const visibleSeconds = pps > 0 ? (width * zoom) / pps : 0
  const positionSeconds = transport ? transport.position / sampleRate : 0
  const fileNames = new Map(project.sources.map((source) => [source.id, source.fileName]))

  /** Segundo bajo una x de la pantalla (la regla y los carriles empiezan en la misma x). */
  function secondsFor(clientX: number): number | null {
    const lanes = lanesRef.current
    if (!lanes) return null
    return secondsAt(clientX - lanes.getBoundingClientRect().left, pps, durationSeconds)
  }

  function handleSeek(event: MouseEvent<HTMLElement>): void {
    const seconds = secondsFor(event.clientX)
    if (seconds !== null) onSeek(seconds)
  }

  // Arrastrar el cursor (desde la regla, la bolita o la línea): se dibuja donde
  // está el puntero y al motor se le pide como mucho un salto por cuadro.
  const [dragSeconds, setDragSeconds] = useState<number | null>(null)
  const stopScrub = useRef<(() => void) | null>(null)
  useEffect(() => () => stopScrub.current?.(), [])

  function startScrub(event: PointerEvent<HTMLElement>): void {
    if (event.button !== 0) return
    const first = secondsFor(event.clientX)
    if (first === null) return
    event.preventDefault()
    event.stopPropagation()
    stopScrub.current?.()
    setDragSeconds(first)
    onSeek(first)

    let pending: number | null = null
    let frame = 0
    const move = (moveEvent: globalThis.PointerEvent): void => {
      const seconds = secondsFor(moveEvent.clientX)
      if (seconds === null) return
      setDragSeconds(seconds)
      pending = seconds
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0
          if (pending !== null) onSeek(pending)
          pending = null
        })
    }
    const finish = (seconds: number | null): void => {
      stop()
      if (seconds !== null) onSeek(seconds)
      setDragSeconds(null)
    }
    const up = (upEvent: globalThis.PointerEvent): void =>
      finish(secondsFor(upEvent.clientX) ?? pending)
    const cancel = (): void => finish(pending)
    function stop(): void {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      stopScrub.current = null
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    stopScrub.current = stop
  }
  const playheadSeconds = dragSeconds ?? positionSeconds

  return (
    <div ref={viewportRef} className={styles.viewport}>
      <div
        className={[styles.timeline, dragSeconds !== null && styles.scrubbing]
          .filter(Boolean)
          .join(' ')}
        style={{ width: `max(100%, ${width * zoom + 72}px)` }}
      >
        <div className={styles.rulerRow}>
          <div className={styles.gutter} />
          <div className={styles.ruler} data-testid="ruler" onPointerDown={startScrub}>
            {rulerTicks(visibleSeconds, pps).map((seconds) => (
              <span key={seconds} className={styles.tick} style={{ left: seconds * pps }}>
                {formatDuration(seconds)}
              </span>
            ))}
          </div>
        </div>

        <div className={styles.body}>
          <div className={styles.gutterColumn}>
            {project.tracks.map((track) => (
              <div key={track.id} className={styles.gutterCell}>
                <button
                  type="button"
                  className={styles.mute}
                  aria-label={`Silenciar ${track.name}`}
                  title="Silenciar pista"
                  aria-pressed={track.muted}
                  onClick={() =>
                    onExecute({ type: 'set_track_mute', trackId: track.id, muted: !track.muted })
                  }
                >
                  <VolumeX size={18} strokeWidth={1.5} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Borrar pista ${track.name}`}
                  onClick={() => onExecute({ type: 'remove_track', trackId: track.id })}
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div ref={lanesRef} className={styles.lanes} onClick={handleSeek}>
            {project.tracks.map((track) => (
              <div
                key={track.id}
                className={styles.lane}
                style={{ opacity: track.muted ? 0.5 : 1 }}
                onDragOver={(event) => {
                  if (event.dataTransfer.types.includes('application/x-soundsgood-clip')) {
                    event.preventDefault()
                    event.stopPropagation()
                    event.dataTransfer.dropEffect = 'move'
                  }
                }}
                onDrop={(event) => {
                  const raw = event.dataTransfer.getData('application/x-soundsgood-clip')
                  if (!raw) return
                  event.preventDefault()
                  event.stopPropagation()
                  try {
                    const data = JSON.parse(raw)
                    if (typeof data.id !== 'string' || !Number.isFinite(data.offset) || pps <= 0)
                      return
                    const x =
                      event.clientX - event.currentTarget.getBoundingClientRect().left - data.offset
                    onExecute({
                      type: 'move_clip',
                      clipId: data.id,
                      trackId: track.id,
                      timelineStart: Math.max(0, Math.round((x / pps) * sampleRate))
                    })
                  } catch {
                    /* transferencia inválida */
                  }
                }}
                role="group"
                aria-label={`Pista ${track.name}`}
              >
                {track.clips.map((clip) => (
                  <Clip
                    key={clip.id}
                    projectId={project.id}
                    selected={selected === clip.id}
                    onSelect={() => onSelect(clip.id)}
                    clip={clip}
                    fileName={fileNames.get(clip.sourceId) ?? track.name}
                    pps={pps}
                    sampleRate={sampleRate}
                  />
                ))}
              </div>
            ))}
            <div
              className={styles.playhead}
              data-testid="playhead"
              style={{ left: playheadSeconds * pps }}
              aria-hidden="true"
            >
              <span
                className={styles.playheadGrip}
                data-testid="playhead-grip"
                onPointerDown={startScrub}
                onClick={(event) => event.stopPropagation()}
              />
              <span
                className={styles.playheadHandle}
                data-testid="playhead-handle"
                onPointerDown={startScrub}
                onClick={(event) => event.stopPropagation()}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
