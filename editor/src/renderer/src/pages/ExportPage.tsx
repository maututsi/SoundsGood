import { ArrowLeft, FolderOpen, Upload } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'

import type { EngineProjectState } from '../../../shared/engine'
import {
  EXPORT_FORMATS,
  EXPORT_QUALITIES,
  FORMAT_NAMES,
  formatSize,
  qualityDetail,
  type ExportFolder,
  type ExportFormat,
  type ExportQuality,
  type ExportSizes
} from '../../../shared/export'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Select } from '../components/ui/Select'
import { useAppData } from '../data/app-data'
import { useEngineStatus } from '../data/engine-status'
import { useOpenProjects } from '../data/open-projects'
import { useT } from '../data/preferences'
import type { MessageKey, Translate } from '../i18n'
import { formatDuration } from '../lib/format'
import { projectPath } from '../lib/routes'
import styles from './ExportPage.module.css'

type Phase =
  | { kind: 'idle' }
  | { kind: 'exporting'; fraction: number }
  | { kind: 'done'; path: string; bytes: number }
  | { kind: 'canceled' }
  | { kind: 'error'; message: string }

function errorMessage(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause)
  // Electron antepone "Error invoking remote method '…': Error: " a los errores del proceso principal.
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

const QUALITY_KEYS: Record<ExportQuality, MessageKey> = {
  light: 'export.light',
  recommended: 'export.recommended',
  maximum: 'export.maximum'
}

/** El detalle del nivel ("24 bits", "192 kbps"…), con las palabras traducidas. */
function detailText(format: ExportFormat, level: ExportQuality, t: Translate): string {
  if (level === 'maximum' && format === 'wav') return t('export.wavMaximum')
  if (level === 'maximum' && format === 'flac') return t('export.flacMaximum')
  return qualityDetail(format, level)
}

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

/** "Compartir tu audio": elegir calidad, nombre, carpeta y formato, y exportar la mezcla. */
export function ExportPage(): React.JSX.Element {
  const { projectId = '' } = useParams()
  const { projects } = useAppData()
  const { openProject } = useOpenProjects()
  const engineStatus = useEngineStatus()
  const engineReady = engineStatus?.available === true
  const project = projects.find((item) => item.id === projectId)
  const t = useT()

  const [state, setState] = useState<EngineProjectState | null>(null)
  const [format, setFormat] = useState<ExportFormat>('wav')
  const [quality, setQuality] = useState<ExportQuality>('recommended')
  // null mientras el usuario no lo cambie: se usa el nombre del proyecto.
  const [typedName, setTypedName] = useState<string | null>(null)
  const fileName = typedName ?? project?.name ?? ''
  const [folder, setFolder] = useState<ExportFolder | null>(null)
  const [estimate, setEstimate] = useState<{ format: ExportFormat; sizes: ExportSizes } | null>(
    null
  )
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const exporting = phase.kind === 'exporting'

  // Entrar por la ruta también abre la pestaña del proyecto.
  useEffect(() => {
    if (project) openProject(project.id)
  }, [project, openProject])

  useEffect(() => {
    if (!engineReady || !project) return
    let cancelled = false
    window.engine.openProject(project.id).then(
      (opened) => !cancelled && setState(opened),
      (cause) => !cancelled && setPhase({ kind: 'error', message: errorMessage(cause) })
    )
    return () => {
      cancelled = true
    }
  }, [engineReady, project])

  useEffect(() => {
    if (!engineReady) return
    let cancelled = false
    window.engine.defaultExportFolder().then((value) => !cancelled && setFolder(value))
    return () => {
      cancelled = true
    }
  }, [engineReady])

  // Tamaños aproximados de los tres niveles cada vez que cambia el formato.
  const length = state?.id === projectId ? state.length : 0
  useEffect(() => {
    if (!engineReady || length === 0) return
    let cancelled = false
    window.engine.estimateExport(projectId, format).then(
      (sizes) => !cancelled && setEstimate({ format, sizes }),
      () => undefined // sin estimado se muestra "Calculando…"; exportar sigue funcionando
    )
    return () => {
      cancelled = true
    }
  }, [engineReady, projectId, format, length])

  useEffect(
    () =>
      window.engine.onExportProgress((progress) => {
        if (progress.projectId !== projectId) return
        setPhase((current) =>
          current.kind === 'exporting'
            ? { kind: 'exporting', fraction: progress.fraction }
            : current
        )
      }),
    [projectId]
  )

  if (!project) {
    return (
      <>
        <PageHeader title={t('project.notFound')} size="md" />
        <p className={styles.notice}>
          {t('project.notFoundHint')} <Link to="/proyectos">{t('project.seeProjects')}</Link>
        </p>
      </>
    )
  }

  const sizes = estimate?.format === format ? estimate.sizes : null
  const sizeText = (level: ExportQuality): string =>
    sizes ? `≈ ${formatSize(sizes[level])}` : t('export.calculating')
  const empty = state !== null && length === 0
  const canExport =
    engineReady &&
    state !== null &&
    !empty &&
    fileName.trim() !== '' &&
    folder !== null &&
    !exporting

  async function chooseFolder(): Promise<void> {
    const chosen = await window.engine.chooseExportFolder(folder?.path ?? '')
    if (chosen) setFolder(chosen)
  }

  async function startExport(): Promise<void> {
    if (!canExport || !folder) return
    setPhase({ kind: 'exporting', fraction: 0 })
    try {
      const result = await window.engine.exportProject({
        projectId,
        fileName,
        folder: folder.path,
        format,
        quality
      })
      setPhase(
        result.status === 'done'
          ? { kind: 'done', path: result.path, bytes: result.bytes }
          : { kind: 'canceled' }
      )
    } catch (cause) {
      setPhase({ kind: 'error', message: errorMessage(cause) })
    }
  }

  return (
    <>
      <PageHeader
        title={t('export.title')}
        subtitle={t('export.subtitle')}
        size="md"
        leading={
          <Link to={projectPath(projectId)} className={styles.back} aria-label={t('export.back')}>
            <ArrowLeft size={28} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        }
      />

      {engineStatus?.available === false && (
        <p className={styles.notice}>{t('export.engineUnavailable')}</p>
      )}
      {empty && <p className={styles.notice}>{t('export.emptyProject')}</p>}

      <div className={styles.layout}>
        <Card as="section" padding="md" className={styles.config} aria-labelledby="export-config">
          <h2 id="export-config" className={styles.cardTitle}>
            {t('export.settings')}
          </h2>

          <div className={styles.qualities} role="radiogroup" aria-label={t('export.quality')}>
            {EXPORT_QUALITIES.map((level) => (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={quality === level}
                className={[styles.quality, quality === level && styles.selected]
                  .filter(Boolean)
                  .join(' ')}
                disabled={exporting}
                onClick={() => setQuality(level)}
              >
                <span className={styles.qualityName}>{t(QUALITY_KEYS[level])}</span>
                <span className={styles.qualityDetail}>{detailText(format, level, t)}</span>
                <span className={styles.qualitySize} data-testid={`size-${level}`}>
                  {sizeText(level)}
                </span>
              </button>
            ))}
          </div>

          <div className={styles.fields}>
            <label className={styles.field}>
              <span className={styles.label}>{t('export.fileName')}</span>
              <input
                className={styles.input}
                value={fileName}
                maxLength={120}
                disabled={exporting}
                onChange={(event) => setTypedName(event.target.value)}
              />
            </label>

            <div className={styles.field}>
              <span className={styles.label} id="export-folder-label">
                {t('export.saveIn')}
              </span>
              <div className={styles.folder} aria-labelledby="export-folder-label" role="group">
                <span className={styles.folderPath} title={folder?.path}>
                  {folder?.label ?? '…'}
                </span>
                <Button size="sm" disabled={exporting} onClick={() => void chooseFolder()}>
                  {t('common.change')}
                </Button>
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.label} aria-hidden="true">
                {t('export.outputFormat')}
              </span>
              <Select
                label={t('export.outputFormat')}
                className={styles.format}
                options={EXPORT_FORMATS.map((value) => ({ value, label: `.${value}` }))}
                value={format}
                disabled={exporting}
                onChange={setFormat}
              />
            </div>
          </div>
        </Card>

        <Card as="aside" padding="md" className={styles.summary} aria-labelledby="export-summary">
          <h2 id="export-summary" className={styles.summaryTitle}>
            {t('export.summary')}
          </h2>
          <dl className={styles.rows}>
            <div>
              <dt>{t('export.project')}</dt>
              <dd>{project.name}</dd>
            </div>
            <div>
              <dt>{t('export.duration')}</dt>
              <dd>{state ? formatDuration(length / state.sampleRate) : '…'}</dd>
            </div>
            <div>
              <dt>{t('export.format')}</dt>
              <dd>{FORMAT_NAMES[format]}</dd>
            </div>
            <div>
              <dt>{t('export.quality')}</dt>
              <dd>
                {/* Si no cabe, se corta en el "•" y no a la mitad del detalle. */}
                <span className={styles.nowrap}>{t(QUALITY_KEYS[quality])} •</span>{' '}
                <span className={styles.nowrap}>{detailText(format, quality, t)}</span>
              </dd>
            </div>
            <div className={styles.total}>
              <dt>{t('export.size')}</dt>
              <dd>{sizes ? formatSize(sizes[quality]) : '…'}</dd>
            </div>
          </dl>

          {exporting ? (
            <div className={styles.progress}>
              <div
                className={styles.bar}
                role="progressbar"
                aria-label={t('export.exporting')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(phase.fraction * 100)}
              >
                <span style={{ width: `${phase.fraction * 100}%` }} />
              </div>
              <div className={styles.progressRow}>
                <span>{t('export.progress', { percent: Math.round(phase.fraction * 100) })}</span>
                <Button size="sm" variant="link" onClick={() => void window.engine.cancelExport()}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="gradient"
              size="lg"
              className={styles.export}
              icon={<Upload size={22} strokeWidth={1.5} />}
              disabled={!canExport}
              onClick={() => void startExport()}
            >
              {t('export.now')}
            </Button>
          )}

          {phase.kind === 'done' && (
            <div className={styles.result} role="status">
              <p>
                {t('export.done')} <strong>{fileNameOf(phase.path)}</strong> (
                {formatSize(phase.bytes)}
                ).
              </p>
              <Button
                size="sm"
                icon={<FolderOpen size={16} strokeWidth={1.5} />}
                onClick={() => void window.engine.showExportedFile(phase.path)}
              >
                {t('export.showInFolder')}
              </Button>
            </div>
          )}
          {phase.kind === 'canceled' && (
            <p className={styles.result} role="status">
              {t('export.canceled')}
            </p>
          )}
          {phase.kind === 'error' && (
            <p className={styles.error} role="alert">
              {phase.message}
            </p>
          )}
        </Card>
      </div>
    </>
  )
}
