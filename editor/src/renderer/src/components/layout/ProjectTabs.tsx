import { Plus, X } from 'lucide-react'
import { useLocation, useNavigate, matchPath } from 'react-router'

import { useAppData } from '../../data/app-data'
import { useOpenProjects } from '../../data/open-projects'
import { useT } from '../../data/preferences'
import { projectPath } from '../../lib/routes'
import styles from './ProjectTabs.module.css'

/** Pestañas de los proyectos abiertos, arriba al centro de la ventana. */
export function ProjectTabs(): React.JSX.Element {
  const { projects, createProject } = useAppData()
  const { tabs, openProject, closeProject } = useOpenProjects()
  const navigate = useNavigate()
  const t = useT()
  const location = useLocation()
  // También en sus subpáginas ("Compartir tu audio").
  const activeId = matchPath('/proyecto/:projectId/*', location.pathname)?.params.projectId

  function handleClose(projectId: string): void {
    const neighbor = closeProject(projectId)
    if (projectId === activeId) navigate(neighbor ? projectPath(neighbor) : '/')
    // El motor guarda los cambios (si hay) y libera el proyecto de la memoria.
    void window.engine.closeProject(projectId).catch((cause) => {
      console.error(
        `No se pudo cerrar el proyecto: ${cause instanceof Error ? cause.message : cause}`
      )
    })
  }

  async function handleCreate(): Promise<void> {
    const id = await createProject()
    if (!id) return
    openProject(id)
    navigate(projectPath(id))
  }

  return (
    <div className={styles.bar}>
      <div className={styles.list} role="tablist" aria-label={t('tabs.label')}>
        {tabs.map(({ projectId, color }) => {
          const project = projects.find((item) => item.id === projectId)
          if (!project) return null
          const active = projectId === activeId
          return (
            <div
              key={projectId}
              className={[styles.tab, active && styles.active].filter(Boolean).join(' ')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                className={styles.select}
                onClick={() => navigate(projectPath(projectId))}
              >
                <span className={styles.dot} data-color={color} aria-hidden="true" />
                <span className={styles.name} title={project.name}>
                  {project.name}
                </span>
              </button>
              <button
                type="button"
                className={styles.close}
                aria-label={t('tabs.close', { name: project.name })}
                title={t('tabs.close', { name: project.name })}
                onClick={() => handleClose(projectId)}
              >
                <X size={16} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        className={styles.add}
        aria-label={t('tabs.new')}
        title={t('tabs.new')}
        onClick={handleCreate}
      >
        <Plus size={20} strokeWidth={2.25} aria-hidden="true" />
      </button>
    </div>
  )
}
