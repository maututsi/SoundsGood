import { FileOutput, Redo2, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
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
import { useClipClipboard } from '../data/clip-clipboard'
import { useEngineStatus } from '../data/engine-status'
import { useOpenProjects } from '../data/open-projects'
import { useProjectEngine } from '../engine/useProjectEngine'
import { exportPath } from '../lib/routes'
import { stepZoom, ZOOM_LEVELS } from '../lib/timeline'
import styles from './ProjectPage.module.css'

/** Si el foco está en un campo de texto (ahí los atajos de teclado son los del campo). */
function isTextField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  )
}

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
      if (isTextField(event.target)) return
      if (!(event.ctrlKey || event.metaKey) || event.repeat) return
      const key = event.key.toLowerCase()
      if (key === 's') {
        event.preventDefault()
        save()
        return
      }
      if (key === 'z' || key === 'y') {
        event.preventDefault()
        if (key === 'y' || event.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [undo, redo, save])

  // Ctrl+C copia el clip seleccionado; Ctrl+V lo pega en este u otro proyecto,
  // en el cursor, en la pista del clip seleccionado (o la primera, o una nueva).
  const { copied, setCopied } = useClipClipboard()
  const clipboard = useRef({ engine, selectedClip, copied, setCopied, projectId, dialog })
  useEffect(() => {
    clipboard.current = { engine, selectedClip, copied, setCopied, projectId, dialog }
  })
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (!(event.ctrlKey || event.metaKey) || event.repeat || isTextField(event.target)) return
      const key = event.key.toLowerCase()
      if (key !== 'c' && key !== 'v') return
      const { engine, selectedClip, copied, setCopied, projectId, dialog } = clipboard.current
      if (dialog !== null || !engine.project || engine.importing || engine.processing) return
      if (key === 'c') {
        if (!selectedClip) return
        event.preventDefault()
        const clipId = selectedClip.id
        void engine.copyClip(clipId).then((ok) => ok && setCopied({ projectId, clipId }))
        return
      }
      if (!copied) return
      event.preventDefault()
      const tracks = engine.project.tracks
      const track = tracks.find((t) => t.clips.some((c) => c.id === selectedClip?.id)) ?? tracks[0]
      engine.pasteClip({
        trackId: track?.id ?? null,
        trackName: 'Pista ' + (tracks.length + 1),
        timelineStart: engine.transport?.position ?? 0
      })
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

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
      if (event.code !== 'Space' || event.repeat || isInteractive(event.target)) return
      event.preventDefault()
      togglePlay()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [togglePlay, dialogOpen])

  if (!project) {
    return (
      <>
        <PageHeader title="No se encontró el proyecto" size="md" />
        <p className={styles.missing}>
          Puede que se haya borrado o movido. <Link to="/proyectos">Ver mis proyectos</Link>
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
                  ? 'Guardando…'
                  : engine.project.dirty
                    ? 'Cambios sin guardar'
                    : 'Guardado'}
              </span>
            )}
            <IconButton
              label="Deshacer"
              icon={<Undo2 size={22} strokeWidth={1.5} />}
              size="lg"
              disabled={!engine.project?.canUndo || engine.importing || engine.processing}
              onClick={engine.undo}
            />
            <IconButton
              label="Rehacer"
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
            >
              Exportar
            </Button>
          </>
        }
      />

      {engineStatus?.available === false && (
        <p className={styles.notice}>
          El motor de audio no está disponible, así que por ahora no se pueden importar ni
          reproducir audios.
        </p>
      )}

      {engine.project && engine.project.missingFiles.length > 0 && (
        <p className={styles.notice} data-testid="missing-files">
          No se encontraron estos audios en la carpeta del proyecto:{' '}
          {engine.project.missingFiles.join(', ')}. Sus clips quedan en silencio hasta que vuelvas a
          ponerlos en la carpeta audio.
        </p>
      )}

      {engine.error && (
        <div role="alert" className={styles.error}>
          <p>{engine.error}</p>
          <button
            type="button"
            className={styles.dismiss}
            aria-label="Cerrar aviso"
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
          className={hasTracks ? styles.dropBelowTracks : undefined}
          text={
            engine.importing ? 'Importando…' : 'Arrastra un audio aquí para sumarlo como pista o'
          }
          action={
            <Button
              disabled={!engineReady || engine.importing || engine.processing}
              onClick={() => setDialog('sounds')}
            >
              Elige un sonido
            </Button>
          }
        >
          <div className={styles.record}>
            <span className={styles.recordHint}>También puedes</span>
            <Button
              icon={<span className={styles.recordDot} />}
              disabled={!engineReady || engine.importing || engine.processing}
              onClick={() => setDialog('record')}
            >
              {hasTracks ? 'Grabar nueva pista' : 'Grabar una pista'}
            </Button>
          </div>
        </DropZone>
        <div className={styles.secondary} role="toolbar" aria-label="Pistas y vista">
          <Button
            size="sm"
            disabled={!engine.project || engine.importing || engine.processing}
            onClick={() =>
              engine.execute({ type: 'add_track', name: 'Pista ' + (tracks.length + 1) })
            }
          >
            Agregar pista
          </Button>
          <Button
            size="sm"
            disabled={!selectedClip || engine.importing || engine.processing}
            onClick={() =>
              selectedClip && engine.execute({ type: 'remove_clip', clipId: selectedClip.id })
            }
          >
            Borrar clip
          </Button>
          <div className={styles.zoom} role="group" aria-label="Zoom">
            <IconButton
              label="Alejar"
              icon={<ZoomOut size={22} strokeWidth={1.5} />}
              size="lg"
              disabled={zoom <= ZOOM_LEVELS[0]}
              onClick={() => setZoom(stepZoom(zoom, -1))}
            />
            <IconButton
              label="Acercar"
              icon={<ZoomIn size={22} strokeWidth={1.5} />}
              size="lg"
              disabled={zoom >= ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
              onClick={() => setZoom(stepZoom(zoom, 1))}
            />
          </div>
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
