import { FileOutput, Redo2, Undo2, X } from 'lucide-react'
import { useEffect, useState, type DragEvent } from 'react'
import { Link, useParams } from 'react-router'

import { Timeline } from '../components/editor/Timeline'
import { TransportBar } from '../components/editor/TransportBar'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DropZone } from '../components/ui/DropZone'
import { IconButton } from '../components/ui/IconButton'
import { useAppData } from '../data/app-data'
import { useEngineStatus } from '../data/engine-status'
import { useOpenProjects } from '../data/open-projects'
import { useProjectEngine } from '../engine/useProjectEngine'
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
  const { projects } = useAppData()
  const { openProject } = useOpenProjects()
  const engineStatus = useEngineStatus()
  const project = projects.find((item) => item.id === projectId)
  const engineReady = engineStatus?.available === true
  const engine = useProjectEngine(projectId, project !== undefined && engineReady)
  const [dragging, setDragging] = useState(false)

  // Entrar a un proyecto por su ruta también lo abre en una pestaña.
  useEffect(() => {
    if (project) openProject(project.id)
  }, [project, openProject])

  // Espacio reproduce o pausa, salvo que el foco esté en un campo o un botón.
  const { togglePlay } = engine
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.code !== 'Space' || event.repeat || isInteractive(event.target)) return
      event.preventDefault()
      togglePlay()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [togglePlay])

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
            <IconButton
              label="Deshacer"
              icon={<Undo2 size={22} strokeWidth={1.5} />}
              size="lg"
              disabled
            />
            <IconButton
              label="Rehacer"
              icon={<Redo2 size={22} strokeWidth={1.5} />}
              size="lg"
              disabled
            />
            <Button
              variant="gradient"
              size="lg"
              icon={<FileOutput size={22} strokeWidth={1.5} />}
              disabled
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

      <Card
        className={[styles.editor, dragging && styles.dragging].filter(Boolean).join(' ')}
        onDragOver={handleDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {hasTracks && engine.project && (
          <Timeline project={engine.project} transport={engine.transport} onSeek={engine.seek} />
        )}

        <DropZone
          size={hasTracks ? 'md' : 'lg'}
          text={
            engine.importing ? 'Importando…' : 'Arrastra un audio aquí para sumarlo como pista o'
          }
          action={
            <Button disabled={!engineReady || engine.importing} onClick={engine.chooseAndImport}>
              Elige un sonido
            </Button>
          }
        >
          <div className={styles.record}>
            <span className={styles.recordHint}>También puedes</span>
            <Button icon={<span className={styles.recordDot} />}>
              {hasTracks ? 'Grabar nueva pista' : 'Grabar una pista'}
            </Button>
          </div>
        </DropZone>
      </Card>

      {hasTracks && (
        <TransportBar
          transport={engine.transport}
          onTogglePlay={engine.togglePlay}
          onSkip={engine.skip}
        />
      )}
    </>
  )
}
