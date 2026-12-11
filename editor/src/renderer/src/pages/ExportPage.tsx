import { ArrowLeft, Check, FolderOpen, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import type { EngineProjectState } from '../../../shared/engine'
import {
  EXPORT_FORMATS,
  EXPORT_QUALITIES,
  FORMAT_NAMES,
  QUALITY_NAMES,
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
import { Modal } from '../components/ui/Modal'
import { Select } from '../components/ui/Select'
import { useAppData } from '../data/app-data'
import { useEngineStatus } from '../data/engine-status'
import { useOpenProjects } from '../data/open-projects'
import { burst, ripple } from '../lib/celebrate'
import { formatDuration } from '../lib/format'
import { projectPath } from '../lib/routes'
import styles from './ExportPage.module.css'

type Phase =
  | { kind: 'idle' }
  | { kind: 'exporting'; fraction: number }
  | { kind: 'done'; path: string; bytes: number }
  | { kind: 'canceled' }
  | { kind: 'error'; message: string }

/** Cuánto se queda "¡Listo!" en el botón antes de volver a "Exportar ahora". */
export const CELEBRATE_MS = 2200

function errorMessage(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause)
  // Electron antepone "Error invoking remote method '…': Error: " a los errores del proceso principal.
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

/** "Compartir tu audio": elegir calidad, nombre, carpeta y formato, y exportar la mezcla. */
export function ExportPage(): React.JSX.Element {
  const { projectId = '' } = useParams()
  const navigate = useNavigate()
  const { projects } = useAppData()
  const { openProject } = useOpenProjects()
  const engineStatus = useEngineStatus()
  const engineReady = engineStatus?.available === true
  const project = projects.find((item) => item.id === projectId)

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

  // El botón, como en el anuncio: se llena de color con el avance, dice "¡Listo!"
  // con un estallido al terminar, y rebota con una onda al presionarlo.
  const exportButton = useRef<HTMLButtonElement>(null)
  const [celebrating, setCelebrating] = useState(false)
  const [press, setPress] = useState<'idle' | 'pressed' | 'released'>('idle')
  useEffect(() => {
    if (!celebrating) return
    const timer = setTimeout(() => setCelebrating(false), CELEBRATE_MS)
    return () => clearTimeout(timer)
  }, [celebrating])
  useEffect(() => {
    if (press !== 'released') return
    const timer = setTimeout(() => setPress('idle'), 800)
    return () => clearTimeout(timer)
  }, [press])
  const busy = exporting || celebrating

  function pressExport(event: PointerEvent<HTMLButtonElement>): void {
    if (event.button !== 0 || busy || !canExport) return
    setPress('pressed')
    const button = event.currentTarget
    ripple(button, event.clientX, event.clientY)
    const rect = button.getBoundingClientRect()
    burst(event.clientX, event.clientY, 14, Math.min(110, Math.max(70, rect.width * 0.9)))
    const release = (): void => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
      setPress('released')
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
  }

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
        <PageHeader title="No se encontró el proyecto" size="md" />
        <p className={styles.notice}>
          Puede que se haya borrado o movido. <Link to="/proyectos">Ver mis proyectos</Link>
        </p>
      </>
    )
  }

  const sizes = estimate?.format === format ? estimate.sizes : null
  const sizeText = (level: ExportQuality): string =>
    sizes ? `≈ ${formatSize(sizes[level])}` : 'Calculando…'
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
      if (result.status === 'done') {
        setCelebrating(true)
        const rect = exportButton.current?.getBoundingClientRect()
        if (rect) burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 28, 140)
      }
    } catch (cause) {
      setPhase({ kind: 'error', message: errorMessage(cause) })
    }
  }

  return (
    <>
      <PageHeader
        title="Compartir tu audio"
        subtitle="Elige la forma en la que quieres exportar tu audio"
        size="md"
        leading={
          <Link
            to={projectPath(projectId)}
            className={styles.back}
            aria-label="Regresar al proyecto"
          >
            <ArrowLeft size={28} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        }
      />

      {engineStatus?.available === false && (
        <p className={styles.notice}>
          El motor de audio no está disponible, así que por ahora no se puede exportar.
        </p>
      )}
      {empty && (
        <p className={styles.notice}>
          Este proyecto todavía no tiene audio. Agrega o graba algo para poder exportarlo.
        </p>
      )}

      <div className={styles.layout}>
        <Card as="section" padding="md" className={styles.config} aria-labelledby="export-config">
          <h2 id="export-config" className={styles.cardTitle}>
            Configuración
          </h2>

          <div className={styles.qualities} role="radiogroup" aria-label="Calidad">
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
                <span className={styles.qualityName}>{QUALITY_NAMES[level]}</span>
                <span className={styles.qualityDetail}>{qualityDetail(format, level)}</span>
                <span className={styles.qualitySize} data-testid={`size-${level}`}>
                  {sizeText(level)}
                </span>
              </button>
            ))}
          </div>

          <div className={styles.fields}>
            <label className={styles.field}>
              <span className={styles.label}>Nombre del archivo</span>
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
                Guardar en
              </span>
              <div className={styles.folder} aria-labelledby="export-folder-label" role="group">
                <span className={styles.folderPath} title={folder?.path}>
                  {folder?.label ?? '…'}
                </span>
                <Button size="sm" disabled={exporting} onClick={() => void chooseFolder()}>
                  Cambiar
                </Button>
              </div>
            </div>

            <div className={styles.field}>
              <span className={styles.label} aria-hidden="true">
                Formato de salida
              </span>
              <Select
                label="Formato de salida"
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
            Resumen
          </h2>
          <dl className={styles.rows}>
            <div>
              <dt>Proyecto</dt>
              <dd>{project.name}</dd>
            </div>
            <div>
              <dt>Duración</dt>
              <dd>{state ? formatDuration(length / state.sampleRate) : '…'}</dd>
            </div>
            <div>
              <dt>Formato</dt>
              <dd>{FORMAT_NAMES[format]}</dd>
            </div>
            <div>
              <dt>Calidad</dt>
              <dd>
                {/* Si no cabe, se corta en el "•" y no a la mitad del detalle. */}
                <span className={styles.nowrap}>{QUALITY_NAMES[quality]} •</span>{' '}
                <span className={styles.nowrap}>{qualityDetail(format, quality)}</span>
              </dd>
            </div>
            <div className={styles.total}>
              <dt>Tamaño aprox.</dt>
              <dd>{sizes ? formatSize(sizes[quality]) : '…'}</dd>
            </div>
          </dl>

          <Button
            ref={exportButton}
            variant="gradient"
            size="lg"
            className={[
              styles.export,
              busy && styles.busy,
              press === 'pressed' && styles.pressed,
              press === 'released' && styles.released
            ]
              .filter(Boolean)
              .join(' ')}
            disabled={!canExport && !busy}
            aria-disabled={busy || undefined}
            onPointerDown={pressExport}
            onClick={() => {
              if (!busy) void startExport()
            }}
          >
            <span
              className={styles.exportFill}
              style={{ width: `${(exporting ? phase.fraction : celebrating ? 1 : 0) * 100}%` }}
              aria-hidden="true"
            />
            <span className={styles.exportLabel}>
              {celebrating ? (
                <Check size={22} strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Upload size={22} strokeWidth={1.5} aria-hidden="true" />
              )}
              {exporting
                ? `Exportando… ${Math.round(phase.fraction * 100)} %`
                : celebrating
                  ? '¡Listo!'
                  : 'Exportar ahora'}
            </span>
          </Button>
          {exporting && (
            <div className={styles.progressRow}>
              <span
                className="visually-hidden"
                role="progressbar"
                aria-label="Exportando"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(phase.fraction * 100)}
              />
              <Button size="sm" variant="link" onClick={() => void window.engine.cancelExport()}>
                Cancelar
              </Button>
            </div>
          )}

          {phase.kind === 'canceled' && (
            <p className={styles.result} role="status">
              Se canceló la exportación. No se guardó ningún archivo.
            </p>
          )}
          {phase.kind === 'error' && (
            <p className={styles.error} role="alert">
              {phase.message}
            </p>
          )}
        </Card>
      </div>

      {/* Exportado: el aviso en un modal; al cerrarlo se regresa al editor. */}
      <Modal
        open={phase.kind === 'done'}
        onClose={() => navigate(projectPath(projectId))}
        title="¡Listo!"
        description="Tu audio se exportó."
        closeButton
      >
        {phase.kind === 'done' && (
          <div className={styles.doneBody}>
            <p className={styles.doneFile} role="status">
              Se guardó <strong>{fileNameOf(phase.path)}</strong> ({formatSize(phase.bytes)}).
            </p>
            <div className={styles.doneActions}>
              <Button
                icon={<FolderOpen size={18} strokeWidth={1.5} />}
                onClick={() => void window.engine.showExportedFile(phase.path)}
              >
                Mostrar en la carpeta
              </Button>
              <Button variant="gradient" onClick={() => navigate(projectPath(projectId))}>
                Volver al editor
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
