import { Ellipsis, Funnel, Star } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { PageHeader } from '../components/layout/PageHeader'
import { RenameDialog } from '../components/projects/RenameDialog'
import { IconButton } from '../components/ui/IconButton'
import { Menu } from '../components/ui/Menu'
import { SearchInput } from '../components/ui/SearchInput'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Waveform } from '../components/ui/Waveform'
import { useAppData } from '../data/app-data'
import { useOpenProjects } from '../data/open-projects'
import { useT } from '../data/preferences'
import type { MessageKey } from '../i18n'
import type { ProjectSummary } from '../data/types'
import { THUMBNAIL_PEAKS } from '../../../shared/engine'
import { mockPeaks } from '../lib/mock-peaks'
import { projectPath } from '../lib/routes'
import { capitalize, formatDuration, formatTimeAgo } from '../lib/format'
import styles from './ProjectsPage.module.css'

type Filter = 'all' | 'favorites' | 'shared'

const FILTERS: { value: Filter; label: MessageKey }[] = [
  { value: 'all', label: 'projects.all' },
  { value: 'favorites', label: 'projects.favorites' },
  { value: 'shared', label: 'projects.shared' }
]

function filterProjects(
  projects: ProjectSummary[],
  filter: Filter,
  query: string
): ProjectSummary[] {
  const normalized = query.trim().toLocaleLowerCase('es-MX')
  return projects
    .filter((project) => filter !== 'favorites' || project.favorite)
    .filter((project) => filter !== 'shared' || project.shared)
    .filter((project) => project.name.toLocaleLowerCase('es-MX').includes(normalized))
    .sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime())
}

/**
 * La miniatura: los picos reales de la mezcla (se guardan con el proyecto desde
 * la etapa 6), una línea plana si está vacío, o barras de ejemplo para los
 * proyectos con audio que todavía no se han guardado con picos.
 */
function thumbnailPeaks(project: ProjectSummary): number[] {
  if (project.peaks && project.peaks.length > 0) return project.peaks
  if (project.durationSeconds === 0) return new Array(THUMBNAIL_PEAKS).fill(0)
  return mockPeaks(project.id, THUMBNAIL_PEAKS)
}

export function ProjectsPage({ now = new Date() }: { now?: Date }): React.JSX.Element {
  const { projects, toggleFavorite, renameProject, moveToTrash } = useAppData()
  const { openProject, closeProject } = useOpenProjects()
  const navigate = useNavigate()
  const t = useT()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [renaming, setRenaming] = useState<ProjectSummary | null>(null)

  const visible = filterProjects(projects, filter, query)

  function open(projectId: string): void {
    openProject(projectId)
    navigate(projectPath(projectId))
  }

  async function trash(projectId: string): Promise<void> {
    // Un proyecto en la papelera no puede quedarse abierto en una pestaña. Antes
    // de moverlo se guarda y se cierra en el motor, para que sus cambios viajen con él.
    closeProject(projectId)
    await window.engine.closeProject(projectId).catch(() => undefined)
    moveToTrash(projectId)
  }

  return (
    <>
      <PageHeader title={t('projects.title')} size="md" />

      <div className={styles.toolbar}>
        <SearchInput
          className={styles.search}
          value={query}
          onChange={setQuery}
          placeholder={t('projects.search')}
        />
        <IconButton
          label={t('projects.sortFilter')}
          icon={<Funnel size={22} strokeWidth={1.75} />}
          size="lg"
        />
        <SegmentedControl
          label={t('projects.show')}
          options={FILTERS.map((option) => ({ ...option, label: t(option.label) }))}
          value={filter}
          onChange={setFilter}
        />
      </div>

      {visible.length === 0 ? (
        <p className={styles.empty}>
          {projects.length === 0
            ? t('projects.empty')
            : query.trim()
              ? t('projects.noMatch', { query: query.trim() })
              : filter === 'favorites'
                ? t('projects.noFavorites')
                : t('projects.noShared')}
        </p>
      ) : (
        <ul className={styles.grid}>
          {visible.map((project) => (
            <li key={project.id} className={styles.card}>
              <button
                type="button"
                className={styles.open}
                onClick={() => open(project.id)}
                aria-label={t('projects.open', { name: project.name })}
              >
                <span className={styles.thumb}>
                  <Waveform peaks={thumbnailPeaks(project)} height={66} />
                </span>
              </button>
              <div className={styles.info}>
                <div className={styles.text}>
                  <p className={styles.name} title={project.name}>
                    {project.name}
                  </p>
                  <p className={styles.meta}>
                    <span>{formatDuration(project.durationSeconds)}</span>
                    <span>{capitalize(formatTimeAgo(project.modifiedAt, now, t), t.language)}</span>
                  </p>
                </div>
                <IconButton
                  variant="ghost"
                  label={
                    project.favorite
                      ? t('projects.unfavorite', { name: project.name })
                      : t('projects.favorite', { name: project.name })
                  }
                  aria-pressed={project.favorite}
                  icon={
                    <Star
                      size={26}
                      strokeWidth={1.25}
                      fill={project.favorite ? 'currentColor' : 'none'}
                    />
                  }
                  onClick={() => toggleFavorite(project.id)}
                />
                <Menu
                  label={t('projects.more', { name: project.name })}
                  icon={<Ellipsis size={20} />}
                  items={[
                    { label: t('projects.rename'), onSelect: () => setRenaming(project) },
                    {
                      label: t('projects.moveToTrash'),
                      danger: true,
                      onSelect: () => void trash(project.id)
                    }
                  ]}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      <RenameDialog
        open={renaming !== null}
        currentName={renaming?.name ?? ''}
        onClose={() => setRenaming(null)}
        onRename={(name) => renameProject(renaming!.id, name)}
      />
    </>
  )
}
