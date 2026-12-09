import { Mic, Pause, Play, Square } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import type { RecordingState, Take } from '../../../../shared/engine'
import { errorMessage } from '../../data/backend'
import { useT } from '../../data/preferences'
import type { MessageKey } from '../../i18n'
import { usePreview } from '../../engine/usePreview'
import { formatDuration } from '../../lib/format'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Modal } from '../ui/Modal'
import { LevelRing } from './LevelRing'
import styles from './RecordDialog.module.css'

export interface RecordDialogProps {
  open: boolean
  onClose: () => void
  /** "Usar": agrega la toma al proyecto como pista nueva. */
  onUse: (takeId: string) => Promise<void>
}

/**
 * Grabar audio → Grabando audio → ¿Suena bien? → Usar / descartar y regrabar.
 * Si se cierra a medias, la grabación o la toma pendiente se descartan.
 */
export function RecordDialog({
  open,
  onClose,
  onUse
}: RecordDialogProps): React.JSX.Element | null {
  // El flujo se monta solo mientras está abierto: al cerrar se limpia todo.
  return open ? <RecordFlow onClose={onClose} onUse={onUse} /> : null
}

export type RecordPhase = 'ready' | 'starting' | 'recording' | 'stopping' | 'review' | 'saving'

const TEXTS: Record<RecordPhase, { title: MessageKey; description: MessageKey }> = {
  ready: { title: 'record.title', description: 'record.ready' },
  starting: { title: 'record.title', description: 'record.starting' },
  recording: { title: 'record.recordingTitle', description: 'record.recording' },
  stopping: { title: 'record.recordingTitle', description: 'record.stopping' },
  review: { title: 'record.reviewTitle', description: 'record.review' },
  saving: { title: 'record.reviewTitle', description: 'record.saving' }
}

function RecordFlow({ onClose, onUse }: Omit<RecordDialogProps, 'open'>): React.JSX.Element {
  const [phase, setPhase] = useState<RecordPhase>('ready')
  const [take, setTake] = useState<Take | null>(null)
  const [recording, setRecording] = useState<RecordingState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const preview = usePreview()
  const t = useT()
  const orbRef = useRef<HTMLButtonElement>(null)
  const playRef = useRef<HTMLButtonElement>(null)

  // Lo que hay que limpiar si el diálogo se cierra a medias.
  const pending = useRef<{ recording: boolean; takeId: string | null }>({
    recording: false,
    takeId: null
  })

  useEffect(() => window.engine.onRecording(setRecording), [])

  useEffect(() => {
    const current = pending.current
    return () => {
      if (current.recording) {
        void window.engine
          .stopRecording()
          .then((left) => window.engine.discardTake(left.id))
          .catch(() => undefined)
      } else if (current.takeId) {
        void window.engine.discardTake(current.takeId).catch(() => undefined)
      }
    }
  }, [])

  // Al llegar a "¿Suena bien?" el foco pasa al botón de reproducir.
  useEffect(() => {
    if (phase === 'review') playRef.current?.focus()
  }, [phase])

  const { load } = preview
  const start = useCallback(async () => {
    setError(null)
    setPhase('starting')
    try {
      pending.current.recording = true
      await window.engine.startRecording()
      setRecording(null)
      setPhase('recording')
    } catch (cause) {
      pending.current.recording = false
      setError(errorMessage(cause))
      setPhase('ready')
    }
  }, [])

  const stop = useCallback(async () => {
    setPhase('stopping')
    try {
      const finished = await window.engine.stopRecording()
      pending.current.recording = false
      pending.current.takeId = finished.id
      setTake(finished)
      setPhase('review')
      void load(finished.id, () => window.engine.previewTake(finished.id))
    } catch (cause) {
      pending.current.recording = false
      setError(errorMessage(cause))
      setPhase('ready')
    }
  }, [load])

  async function discard(): Promise<void> {
    if (!take) return
    preview.stop()
    pending.current.takeId = null
    setTake(null)
    setPhase('ready')
    try {
      await window.engine.discardTake(take.id)
    } catch (cause) {
      setError(errorMessage(cause))
    }
    orbRef.current?.focus()
  }

  async function use(): Promise<void> {
    if (!take) return
    setPhase('saving')
    // El motor se queda con la toma aunque agregarla falle: ya no hay que descartarla.
    pending.current.takeId = null
    try {
      await onUse(take.id)
    } finally {
      onClose()
    }
  }

  function close(): void {
    if (phase === 'saving' || phase === 'starting' || phase === 'stopping') return
    onClose()
  }

  const busy = phase === 'starting' || phase === 'stopping'
  const recordingNow = phase === 'recording' || phase === 'stopping'
  const elapsed =
    recordingNow && recording?.recording ? recording.position / recording.sampleRate : 0
  const texts = TEXTS[phase]
  const reviewing = phase === 'review' || phase === 'saving'

  return (
    <Modal
      open
      onClose={close}
      title={t(texts.title)}
      description={t(texts.description)}
      centered
      closeOnOutsideClick={phase === 'ready'}
      initialFocusRef={orbRef}
    >
      {!reviewing ? (
        <div className={styles.recorder}>
          <div className={styles.orbWrap}>
            {recordingNow && <LevelRing level={recording?.level ?? 0} />}
            <button
              ref={orbRef}
              type="button"
              className={styles.orb}
              aria-label={recordingNow ? t('record.stop') : t('record.start')}
              disabled={busy}
              onClick={() => void (recordingNow ? stop() : start())}
            >
              {recordingNow ? (
                <Square size={30} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              ) : (
                <Mic size={44} strokeWidth={1.25} aria-hidden="true" />
              )}
            </button>
          </div>
          {recordingNow && (
            <p className={styles.timer} role="timer" data-testid="recording-time">
              {formatDuration(elapsed)}
            </p>
          )}
        </div>
      ) : (
        take && (
          <Review
            take={take}
            preview={preview}
            playRef={playRef}
            saving={phase === 'saving'}
            onUse={() => void use()}
            onDiscard={() => void discard()}
          />
        )
      )}

      {(error || preview.error) && (
        <p role="alert" className={styles.error}>
          {error ?? preview.error}
        </p>
      )}
    </Modal>
  )
}

interface ReviewProps {
  take: Take
  preview: ReturnType<typeof usePreview>
  playRef: React.RefObject<HTMLButtonElement | null>
  saving: boolean
  onUse: () => void
  onDiscard: () => void
}

function Review({
  take,
  preview,
  playRef,
  saving,
  onUse,
  onDiscard
}: ReviewProps): React.JSX.Element {
  const state = preview.state
  const duration =
    state && state.length > 0 ? state.length / state.sampleRate : take.length / take.sampleRate
  const position = state ? state.position / state.sampleRate : 0
  const playing = preview.isPlaying(take.id)
  const t = useT()

  return (
    <div className={styles.review}>
      <IconButton
        ref={playRef}
        variant="orb"
        size="lg"
        label={playing ? t('transport.pause') : t('transport.play')}
        icon={
          playing ? (
            <Pause size={20} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={20} fill="currentColor" strokeWidth={0} />
          )
        }
        disabled={saving}
        onClick={() => preview.toggle(take.id, () => window.engine.previewTake(take.id))}
      />
      <input
        className={styles.slider}
        type="range"
        aria-label={t('record.position')}
        min={0}
        max={duration}
        step={0.01}
        value={Math.min(position, duration)}
        disabled={saving || !state}
        style={
          {
            '--progress': `${duration > 0 ? (position / duration) * 100 : 0}%`
          } as React.CSSProperties
        }
        onChange={(event) => preview.seek(Number(event.target.value))}
      />
      <p className={styles.time} data-testid="preview-time">
        {formatDuration(position)} / {formatDuration(duration)}
      </p>

      <Button variant="gradient" size="lg" className={styles.use} disabled={saving} onClick={onUse}>
        {t('record.use')}
      </Button>
      <p className={styles.discard}>
        {t('record.otherwise')}{' '}
        <Button variant="link" disabled={saving} onClick={onDiscard}>
          {t('record.discard')}
        </Button>
      </p>
    </div>
  )
}
