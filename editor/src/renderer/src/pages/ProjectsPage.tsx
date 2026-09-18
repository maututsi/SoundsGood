import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { ProjectCard } from '../components/ProjectCard'
import { ProjectWaveform } from '../components/ProjectWaveform'
import { projects } from '../data/projects'
import type { Project } from '../types/project'

type FilterName = 'all' | 'recent' | 'favorites'

export function ProjectsPage(): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterName>('all')
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)

  const visibleProjects = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    return projects.filter((project) => {
      const matchesText = project.name.toLocaleLowerCase().includes(normalizedQuery) || project.tags.some((tag) => tag.toLocaleLowerCase().includes(normalizedQuery))
      const matchesFilter = filter === 'all' || (filter === 'recent' && project.recent) || (filter === 'favorites' && project.favorite)
      return matchesText && matchesFilter
    })
  }, [filter, query])

  return (
    <main className="projects-page">
      <header className="projects-header">
        <div><h1>Proyectos</h1><p>Administra, abre y organiza tus sesiones.</p></div>
        <label className="project-search"><Icon name="search" /><input aria-label="Buscar proyectos" onChange={(event) => setQuery(event.target.value)} placeholder="Buscar proyectos..." type="search" value={query} /><kbd>Ctrl + F</kbd></label>
        <button className="new-project-button" type="button"><span><Icon name="plus" /></span>Nuevo proyecto</button>
      </header>

      <div className={`projects-layout${projects.length === 0 ? ' projects-layout-empty' : ''}`}>
        <section className="library-panel">
          <div className="library-toolbar">
            <div className="filter-tabs">
              <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')} type="button">Todos ({projects.length})</button>
              <button className={filter === 'recent' ? 'active' : ''} onClick={() => setFilter('recent')} type="button"><Icon name="clock" />Recientes</button>
              <button className={filter === 'favorites' ? 'active' : ''} onClick={() => setFilter('favorites')} type="button"><Icon name="star" />Favoritos</button>
            </div>
            <div className="sort-control"><span>Ordenar por</span><select aria-label="Ordenar proyectos" defaultValue="modified"><option value="modified">Última modificación</option>Probando unas cosas aqui<option value="name">Nombre</option><option value="duration">Duración</option></select><span className="view-buttons"><button className="active" title="Vista de cuadrícula" type="button"><Icon name="grid" /></button><button title="Vista de lista" type="button"><Icon name="list" /></button></span></div>
          </div>

          {visibleProjects.length > 0 ? (
            <div className="library-grid">{visibleProjects.map((project) => <ProjectCard key={project.id} onSelect={setSelectedProject} project={project} selected={selectedProject?.id === project.id} />)}</div>
          ) : (
            <div className="empty-projects">
              <span className="empty-project-icon"><Icon name="folder" size={38} /></span>
              <strong>{projects.length === 0 ? 'Aún no tienes proyectos' : 'No encontramos proyectos'}</strong>
              <span>{projects.length === 0 ? 'Crea un proyecto nuevo para comenzar.' : 'Prueba con otro nombre o filtro.'}</span>
              {projects.length === 0 && <button type="button"><Icon name="plus" />Crear mi primer proyecto</button>}
            </div>
          )}
        </section>

        {selectedProject && <aside className="project-details">
          <div className="details-preview"><ProjectWaveform large tone={selectedProject.tone} /><button aria-label="Reproducir proyecto" type="button"><Icon filled name="play" size={31} /></button><span>00:00 / {selectedProject.duration}</span></div>
          <div className="details-title"><h2>{selectedProject.name.replaceAll(' ', '_')}</h2><Icon filled={selectedProject.favorite} name="star" size={27} /></div>
          <div className="details-path"><Icon name="folder" /><span>{selectedProject.path}</span></div>
          <dl className="project-facts">
            <div><dt><Icon name="calendar" />Última modificación</dt><dd>{selectedProject.date}</dd></div>
            <div><dt><Icon name="clock" />Duración</dt><dd>{selectedProject.duration}</dd></div>
            <div><dt><Icon name="audio" />Formato</dt><dd>{selectedProject.format}</dd></div>
            <div><dt><Icon name="file" />Tamaño del archivo</dt><dd>{selectedProject.size}</dd></div>
          </dl>
          <div className="detail-actions"><button className="open-project-button" type="button"><Icon name="folder" />Abrir<Icon name="arrow" /></button><button type="button"><Icon name="edit" />Renombrar</button><button className="delete-project-button" type="button"><Icon name="trash" />Eliminar</button></div>
        </aside>}
      </div>
    </main>
  )
}
