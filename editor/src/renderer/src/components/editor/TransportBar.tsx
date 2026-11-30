import { FastForward, Pause, Play, Rewind } from 'lucide-react'

import type { TransportState } from '../../../../shared/engine'
import { useT } from '../../data/preferences'
import { formatDuration } from '../../lib/format'
import { Card } from '../ui/Card'
import { IconButton } from '../ui/IconButton'
import styles from './TransportBar.module.css'

/** Segundos que saltan los botones de retroceder y adelantar. */
export const SKIP_SECONDS = 5

export interface TransportBarProps {
  transport: TransportState | null
  onTogglePlay: () => void
  onSkip: (delta: number) => void
}

export function TransportBar({
  transport,
  onTogglePlay,
  onSkip
}: TransportBarProps): React.JSX.Element {
  const rate = transport?.sampleRate ?? 48000
  const position = transport ? transport.position / rate : 0
  const length = transport ? transport.length / rate : 0
  const playing = transport?.playing ?? false
  const empty = length <= 0
  const t = useT()

  return (
    <Card className={styles.bar} padding="none" aria-label={t('transport.label')} as="section">
      <p className={styles.time} aria-live="off">
        <span className={styles.current} data-testid="transport-position">
          {formatDuration(position)}
        </span>
        <span className={styles.total}> / {formatDuration(length)}</span>
      </p>
      <div className={styles.controls}>
        <IconButton
          variant="ghost"
          size="lg"
          label={t('transport.rewind', { seconds: SKIP_SECONDS })}
          icon={<Rewind size={20} fill="currentColor" />}
          disabled={empty}
          onClick={() => onSkip(-SKIP_SECONDS)}
        />
        <IconButton
          variant="orb"
          size="lg"
          className={styles.play}
          label={playing ? t('transport.pause') : t('transport.play')}
          tip={t('tips.play')}
          icon={
            playing ? (
              <Pause size={26} fill="currentColor" />
            ) : (
              <Play size={26} fill="currentColor" />
            )
          }
          disabled={empty}
          onClick={onTogglePlay}
        />
        <IconButton
          variant="ghost"
          size="lg"
          label={t('transport.forward', { seconds: SKIP_SECONDS })}
          icon={<FastForward size={20} fill="currentColor" />}
          disabled={empty}
          onClick={() => onSkip(SKIP_SECONDS)}
        />
      </div>
    </Card>
  )
}
