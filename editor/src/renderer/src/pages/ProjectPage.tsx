import { FileOutput, Redo2, Undo2, X } from 'lucide-react'
import { useEffect, useState, type DragEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { Timeline } from '../components/editor/Timeline'
import type { ClipTool } from '../components/editor/clip-tools'
import { EditToolbar } from '../components/editor/EditToolbar'
import { TransportBar } from '../components/editor/TransportBar'
import { PageHeader } from '../components/layout/PageHeader'
import { RecordDialog } from '../components/recording/RecordDialog'
import { ChooseSoundsDialog } from '../components/sounds/ChooseSoundsDialog'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DropZone } from '../components/ui/DropZone'
import { IconButton } from '../components/ui/IconButton'
import { useAppData } from '../data/app-data'
import { useEngineStatus } from '../data/engine-status'
import { useOpenProjects } from '../data/open-projects'
import { useT } from '../data/preferences'
import { useProjectEngine } from '../engine/useProjectEngine'
import { exportPath } from '../lib/routes'
import { matchShortcut } from '../lib/shortcuts'
import styles from './ProjectPage.module.css'

/** Si el foco está en algo donde Espacio ya hace algo (escribir, presionar un botón). */
function isInteractive(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName))
  )
}

export function ProjectPage(): React.JSX.Element {
  const { projectId = '' } = useParams()
  const navigate = useNavigate()
  const { projects } = useAppData()
  const t = useT()
  const { openProject } = useOpenProjects()
  const engineStatus = useEngineStatus()
  const project = projects.find((item) => item.id === projectId)
  const engineReady = engineStatus?.available === true
  const engine = useProjectEngine(projectId, project !== undefined && engineReady)
  const [dragging, setDragging] = useState(false)
  const [selection, setSelection] = useState<{ projectId: string; id: string } | null>(null)
  const selected = selection?.projectId === projectId ? selection.id : null
  const selectedClip = engine.project?.tracks.flatMap((t) => t.clips).find((c) => c.id === selected)
  // Cada pestaña conserva su zoom.
  const [zooms, setZooms] = useState<Record<string, number>>({})
  const zoom = zooms[projectId] ?? 1
  const setZoom = (value: number): void =>
    setZooms((current) => ({ ...current, [projectId]: value }))
  const [dialog, setDialog] = useState<'record' | 'sounds' | null>(null)
  // Herramienta abierta en la barra (una a la vez, de esta pestaña).
  const [tool, setTool] = useState<{ projectId: string; tool: ClipTool } | null>(null)
  const openTool = tool?.projectId === projectId ? tool.tool : null
  const { undo, redo, save } = engine
  useEffect(() => {
    const handle = (event: KeyboardEvent): void => {
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      )
        return
      if (event.repeat) return
      const shortcut = matchShortcut(event)
      if (shortcut === 'save') {
        event.preventDefault()
        save()
      } else if (shortcut === 'undo' || shortcut === 'redo') {
        event.preventDefault()
        if (shortcut === 'redo') redo()
        else undo()
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [undo, redo, save])

  // Entrar a un proyecto por su ruta también lo abre en una pestaña.
  useEffect(() => {
    if (project) openProject(project.id)
  }, [project, openProject])

  // Espacio reproduce o pausa, salvo que el foco esté en un campo o un botón
  // o que haya un diálogo abierto (grabar, elegir sonidos).
  const { togglePlay } = engine
  const dialogOpen = dialog !== null
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (dialogOpen) return
      if (matchShortcut(event) !== 'playPause' || event.repeat || isInteractive(event.target))
        return
      event.preventDefault()
      togglePlay()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [togglePlay, dialogOpen])

  if (!project) {
    return (
      <>
        <PageHeader title={t('project.notFound')} size="md" />
        <p className={styles.missing}>
          {t('project.notFoundHint')} <Link to="/proyectos">{t('project.seeProjects')}</Link>
        </p>
      </>
    )
  }

  const tracks = engine.project?.tracks ?? []
  const hasTracks = tracks.length > 0

  function handleDragOver(event: DragEvent): void {
    if (!engineReady || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }

  function handleDrop(event: DragEvent): void {
    event.preventDefault()
    setDragging(false)
    if (!engineReady) return
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => window.engine.pathForFile(file))
      .filter((path) => path !== '')
    if (paths.length > 0) void engine.importFiles(paths)
  }

  return (
    <>
      <PageHeader
        title={project.name}
        size="md"
        actions={
          <>
            {engine.project && (
              <span className={styles.saveStatus} role="status" data-testid="save-status">
                {engine.saving
                  ? t('project.saving')
                  : engine.project.dirty
                    ? t('project.unsaved')
                    : t('project.saved')}
              </span>
            )}
            <IconButton
              label={t('project.undo')}
              tip={t('tips.undo')}
              icon={<Undo2 size={22} strokeWidth={1.5} />}
              size="lg"
              disabled={!engine.project?.canUndo || engine.importing || engine.processing}
              onClick={engine.undo}
            />
            <IconButton
              label={t('project.redo')}
              tip={t('tips.redo')}
              icon={<Redo2 size={22} strokeWidth={1.5} />}
              size="lg"
              disabled={!engine.project?.canRedo || engine.importing || engine.processing}
              onClick={engine.redo}
            />
            <Button
              variant="gradient"
              size="lg"
              icon={<FileOutput size={22} strokeWidth={1.5} />}
              disabled={!hasTracks || engine.importing || engine.processing}
              onClick={() => navigate(exportPath(projectId))}
              tip={t('tips.export')}
            >
              {t('project.export')}
            </Button>
          </>
        }
      />

      {engineStatus?.available === false && (
        <p className={styles.notice}>{t('project.engineUnavailable')}</p>
      )}

      {engine.project && engine.project.missingFiles.length > 0 && (
        <p className={styles.notice} data-testid="missing-files">
          {t('project.missingFiles', { files: engine.project.missingFiles.join(', ') })}
        </p>
      )}

      {engine.error && (
        <div role="alert" className={styles.error}>
          <p>{engine.error}</p>
          <button
            type="button"
            className={styles.dismiss}
            aria-label={t('common.dismiss')}
            onClick={engine.dismissError}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className={styles.tools}>
        <EditToolbar
          clip={selectedClip}
          sampleRate={engine.project?.sampleRate ?? 48000}
          busy={engine.importing || engine.processing}
          processing={engine.processing}
          canCut={
            selectedClip !== undefined &&
            engine.transport !== null &&
            engine.transport.position > selectedClip.timelineStart &&
            engine.transport.position < selectedClip.timelineStart + selectedClip.length
          }
          onCut={() =>
            selectedClip &&
            engine.execute({
              type: 'split_clip',
              clipId: selectedClip.id,
              at: engine.transport?.position ?? 0
            })
          }
          open={openTool}
          onOpenChange={(next) => setTool(next && { projectId, tool: next })}
          execute={engine.execute}
        />
      </div>
      <Card
        className={[styles.editor, dragging && styles.dragging].filter(Boolean).join(' ')}
        onDragOver={handleDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {hasTracks && engine.project && (
          <Timeline
            project={engine.project}
            transport={engine.transport}
            onSeek={engine.seek}
            zoom={zoom}
            selected={selected}
            onSelect={(id) => setSelection({ projectId, id })}
            onExecute={engine.execute}
          />
        )}

        <DropZone
          size={hasTracks ? 'md' : 'lg'}
          text={engine.importing ? t('project.importing') : t('project.dropHint')}
          action={
            <Button
              disabled={!engineReady || engine.importing || engine.processing}
              onClick={() => setDialog('sounds')}
              tip={t('tips.chooseSound')}
            >
              {t('project.chooseSound')}
            </Button>
          }
        >
          <div className={styles.record}>
            <span className={styles.recordHint}>{t('project.alsoYouCan')}</span>
            <Button
              icon={<span className={styles.recordDot} />}
              disabled={!engineReady || engine.importing || engine.processing}
              onClick={() => setDialog('record')}
              tip={t('tips.record')}
            >
              {hasTracks ? t('project.recordNew') : t('project.recordFirst')}
            </Button>
          </div>
        </DropZone>
        <div className={styles.secondary} role="toolbar" aria-label={t('project.tracksAndView')}>
          <Button
            size="sm"
            disabled={!engine.project || engine.importing || engine.processing}
            onClick={() =>
              engine.execute({
                type: 'add_track',
                name: t('project.trackName', { number: tracks.length + 1 })
              })
            }
          >
            {t('project.addTrack')}
          </Button>
          <Button
            size="sm"
            disabled={!selectedClip || engine.importing || engine.processing}
            onClick={() =>
              selectedClip && engine.execute({ type: 'remove_clip', clipId: selectedClip.id })
            }
          >
            {t('project.deleteClip')}
          </Button>
          <label className={styles.zoom}>
            {t('project.zoom')}
            <input
              aria-label={t('project.zoom')}
              type="range"
              min="1"
              max="8"
              step="0.5"
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
            />
          </label>
        </div>
      </Card>

      {hasTracks && (
        <TransportBar
          transport={engine.transport}
          onTogglePlay={engine.togglePlay}
          onSkip={engine.skip}
        />
      )}

      <RecordDialog
        open={dialog === 'record'}
        onClose={() => setDialog(null)}
        onUse={engine.commitTake}
      />
      <ChooseSoundsDialog
        open={dialog === 'sounds'}
        onClose={() => setDialog(null)}
        onUse={(paths) => void engine.importFiles(paths)}
        onBrowse={() => void engine.chooseAndImport()}
      />
    </>
  )
}
