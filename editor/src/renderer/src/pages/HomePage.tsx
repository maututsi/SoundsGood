import { projects } from '../data/projects'
import { Icon, type IconName } from '../components/Icon'
import { ProjectWaveform } from '../components/ProjectWaveform'

type HomePageProps = {
  onOpenProjects: () => void
}

const resources: { icon: IconName; title: string; description: string }[] = [
  { icon: 'book', title: 'Guía rápida', description: 'Aprende lo esencial' },
  { icon: 'play', title: 'Tutoriales', description: 'Desde lo básico hasta lo avanzado' },
  { icon: 'help', title: 'Soporte', description: '¿Necesitas ayuda?' }
]

export function HomePage({ onOpenProjects }: HomePageProps): React.JSX.Element {
  return (
    <main className="main-content">
      <section className="hero">
        <div className="hero-copy"><h1>Bienvenido a <strong>SoundsGood</strong></h1><p>Edita. Crea. Suena mejor.</p></div>
        <div aria-hidden="true" className="hero-wave">
          <svg preserveAspectRatio="none" viewBox="0 0 720 180">
            <defs><linearGradient id="waveGradient" x1="0" x2="1"><stop offset="0" stopColor="#2563eb" stopOpacity="0" /><stop offset="0.42" stopColor="#38bdf8" /><stop offset="0.72" stopColor="#2563eb" /><stop offset="1" stopColor="#8b5cf6" stopOpacity="0" /></linearGradient></defs>
            <path d="M0 90h75l8-10 8 20 8-42 9 65 9-92 9 122 9-76 9 37 9-17 9-7h40l9-15 9 38 9-74 9 112 9-136 9 158 9-105 9 65 9-32 9 12 9-30 9 50 9-88 9 126 9-105 9 76 9-33 9 10 9-54 9 81 9-112 9 140 9-83 9 51 9-17 9 26 9-45 9 62 9-35 9 14h95" />
          </svg>
        </div>
        <span className="hero-slogan">TU SONIDO,<br />SIN LÍMITES.</span>
      </section>

      <div className="dashboard-grid">
        <div className="dashboard-primary">
          <section aria-label="Acciones del proyecto" className="quick-actions">
            <button className="action-card action-card-primary" type="button"><span className="action-icon"><Icon name="plus" size={30} /></span><span className="action-copy"><strong>Nuevo proyecto</strong><small>Comienza a crear algo increíble</small></span><Icon name="arrow" /></button>
            <button className="action-card action-card-secondary" type="button"><span className="action-icon"><Icon name="folder" size={32} /></span><span className="action-copy"><strong>Abrir proyecto</strong><small>Continúa donde lo dejaste</small></span><Icon name="arrow" /></button>
          </section>

          <section className="recent-projects">
            <div className="section-heading"><h2>Proyectos recientes</h2><button onClick={onOpenProjects} type="button">Ver todos</button></div>
            {projects.length > 0 ? <div className="project-list">
              {projects.slice(0, 5).map((project) => (
                <button className="project-row" key={project.id} onClick={onOpenProjects} type="button">
                  <span className="project-wave"><ProjectWaveform tone={project.tone} /></span>
                  <span className="project-info"><strong>{project.name}</strong><small>{project.path}</small></span>
                  <span className="project-date">{project.date}</span><span className="project-duration">{project.duration}</span><span className="project-menu">•••</span>
                </button>
              ))}
            </div> : <div className="home-empty-projects"><span className="empty-project-icon"><Icon name="folder" size={30} /></span><div><strong>Todavía no tienes proyectos</strong><p>Crea uno nuevo para comenzar a editar audio.</p></div><button type="button">Crear proyecto <Icon name="arrow" size={18} /></button></div>}
          </section>
        </div>

        <aside className="right-rail">
          <section className="resources-card">
            <h2>Recursos</h2>
            <div className="resource-list">{resources.map((resource) => <button className="resource-row" key={resource.title} type="button"><span className="resource-icon"><Icon name={resource.icon} /></span><span><strong>{resource.title}</strong><small>{resource.description}</small></span><Icon name="arrow" size={18} /></button>)}</div>
          </section>
          <section className="promo-card">
            <div className="promo-copy"><h2>Haz más<br />con tu audio</h2><p>Descubre herramientas, efectos y mucho más.</p><button type="button">Explorar herramientas <Icon name="arrow" size={18} /></button></div>
            <div aria-hidden="true" className="microphone"><div className="mic-head"><span /><span /><span /><span /><span /></div><div className="mic-body" /><div className="mic-stand" /></div>
          </section>
        </aside>
      </div>
    </main>
  )
}
