import { AudioLines, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { useAppData } from '../data/app-data'
import { useOpenProjects } from '../data/open-projects'
import { formatDuration, formatLongDate, formatTimeAgo } from '../lib/format'
import { projectPath } from '../lib/routes'
import styles from './HomePage.module.css'

const RECENT_COUNT = 3

export function HomePage({ now = new Date() }: { now?: Date }): React.JSX.Element {
  const { projects, createProject } = useAppData()
  const { openProject } = useOpenProjects()
  const navigate = useNavigate()

  const recent = [...projects]
    .sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime())
    .slice(0, RECENT_COUNT)

  function open(projectId: string): void {
    openProject(projectId)
    navigate(projectPath(projectId))
  }

  async function create(): Promise<void> {
    const id = await createProject()
    if (id) open(id)
  }

  return (
    <>
      <PageHeader eyebrow={formatLongDate(now)} title="¿Qué quieres crear hoy?" />

      <Card tinted padding="none" className={styles.hero}>
        <button type="button" className={styles.heroButton} onClick={create}>
          <span className={styles.plus} aria-hidden="true">
            <Plus size={26} strokeWidth={1.75} />
          </span>
          <span>
            <span className={styles.heroTitle}>Empezar un proyecto</span>
            <span className={styles.heroText}>Abre un audio y parte desde ahí</span>
          </span>
        </button>
      </Card>

      <Card as="section" aria-labelledby="recientes" className={styles.recent}>
        <div className={styles.recentHeader}>
          <h2 id="recientes" className={styles.recentTitle}>
            Recientes
          </h2>
          <Link to="/proyectos" className={styles.seeAll}>
            Ver todos
          </Link>
        </div>

        {recent.length === 0 ? (
          <p className={styles.empty}>Aquí aparecerán los proyectos en los que trabajes.</p>
        ) : (
          <ul className={styles.list}>
            {recent.map((project) => (
              <li key={project.id}>
                <button type="button" className={styles.item} onClick={() => open(project.id)}>
                  <AudioLines size={34} strokeWidth={1.5} aria-hidden="true" />
                  <span>
                    <span className={styles.itemName}>{project.name}</span>
                    <span className={styles.itemMeta}>
                      {formatDuration(project.durationSeconds)} • Modificado{' '}
                      {formatTimeAgo(project.modifiedAt, now)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
