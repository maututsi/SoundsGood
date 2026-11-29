import { FileOutput, Redo2, Undo2 } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router'

import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DropZone } from '../components/ui/DropZone'
import { IconButton } from '../components/ui/IconButton'
import { useAppData } from '../data/app-data'
import { useOpenProjects } from '../data/open-projects'
import styles from './ProjectPage.module.css'

export function ProjectPage(): React.JSX.Element {
  const { projectId = '' } = useParams()
  const { projects } = useAppData()
  const { openProject } = useOpenProjects()
  const project = projects.find((item) => item.id === projectId)

  // Entrar a un proyecto por su ruta también lo abre en una pestaña.
  useEffect(() => {
    if (project) openProject(project.id)
  }, [project, openProject])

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

      <Card className={styles.editor}>
        <DropZone
          size="lg"
          text="Arrastra un audio aquí para sumarlo como pista o"
          action={<Button>Elige un sonido</Button>}
        >
          <div className={styles.record}>
            <span className={styles.recordHint}>También puedes</span>
            <Button icon={<span className={styles.recordDot} />}>Grabar una pista</Button>
          </div>
        </DropZone>
      </Card>
    </>
  )
}
