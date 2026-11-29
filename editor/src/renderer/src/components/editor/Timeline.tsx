import { VolumeX } from 'lucide-react'
import { useRef, type MouseEvent } from 'react'

import type { EngineClip, EngineProjectState, TransportState } from '../../../../shared/engine'
import { PEAK_SAMPLES, usePeaks } from '../../engine/usePeaks'
import { useElementWidth } from '../../engine/useElementWidth'
import { formatDuration } from '../../lib/format'
import { pixelsPerSecond, rulerTicks, secondsAt } from '../../lib/timeline'
import { WaveformCanvas } from './WaveformCanvas'
import styles from './Timeline.module.css'

export interface TimelineProps {
  project: EngineProjectState
  transport: TransportState | null
  onSeek: (seconds: number) => void
}

function Clip({
  projectId,
  clip,
  fileName,
  pps,
  sampleRate
}: {
  projectId: string
  clip: EngineClip
  fileName: string
  pps: number
  sampleRate: number
}): React.JSX.Element {
  const peaks = usePeaks(projectId, clip.sourceId)

  return (
    <div
      className={styles.clip}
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
          sourceStart={clip.sourceStart}
          length={clip.length}
        />
      </div>
    </div>
  )
}

/** Regla, pistas con sus clips y el cursor de reproducción. Clic para mover el cursor. */
export function Timeline({ project, transport, onSeek }: TimelineProps): React.JSX.Element {
  const lanesRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(lanesRef)

  const { sampleRate } = project
  const durationSeconds = project.length / sampleRate
  const pps = pixelsPerSecond(width, durationSeconds)
  const visibleSeconds = pps > 0 ? width / pps : 0
  const positionSeconds = transport ? transport.position / sampleRate : 0
  const fileNames = new Map(project.sources.map((source) => [source.id, source.fileName]))

  function handleSeek(event: MouseEvent<HTMLElement>): void {
    const lanes = lanesRef.current
    if (!lanes) return
    const x = event.clientX - lanes.getBoundingClientRect().left
    onSeek(secondsAt(x, pps, durationSeconds))
  }

  return (
    <div className={styles.timeline}>
      <div className={styles.rulerRow}>
        <div className={styles.gutter} />
        <div className={styles.ruler} data-testid="ruler" onClick={handleSeek}>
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
                title="Silenciar pista (próximamente)"
                disabled
              >
                <VolumeX size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>

        <div ref={lanesRef} className={styles.lanes} onClick={handleSeek}>
          {project.tracks.map((track) => (
            <div
              key={track.id}
              className={styles.lane}
              role="group"
              aria-label={`Pista ${track.name}`}
            >
              {track.clips.map((clip) => (
                <Clip
                  key={clip.id}
                  projectId={project.id}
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
            style={{ left: positionSeconds * pps }}
            aria-hidden="true"
          >
            <span className={styles.playheadHandle} />
          </div>
        </div>
      </div>
    </div>
  )
}
