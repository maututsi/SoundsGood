import type { Project } from '../types/project'
import { Icon } from './Icon'
import { ProjectWaveform } from './ProjectWaveform'

type ProjectCardProps = {
  project: Project
  selected: boolean
  onSelect: (project: Project) => void
}

export function ProjectCard({ project, selected, onSelect }: ProjectCardProps): React.JSX.Element {
  return (
    <button className={`library-card${selected ? ' selected' : ''}`} onClick={() => onSelect(project)} type="button">
      <span className="library-card-tools"><Icon filled={project.favorite} name="star" size={23} /><Icon name="dots" size={23} /></span>
      <span className="library-wave"><ProjectWaveform tone={project.tone} /></span>
      <strong>{project.name.replaceAll(' ', '_')}</strong>
      <span className="library-meta">{project.date}<b>•</b>{project.duration}</span>
      <span className="project-tags">{project.tags.map((tag) => <small key={tag}>{tag}</small>)}</span>
    </button>
  )
}
