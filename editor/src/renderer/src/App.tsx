type IconName =
  | 'home'
  | 'folder'
  | 'grid'
  | 'puzzle'
  | 'settings'
  | 'plus'
  | 'book'
  | 'play'
  | 'help'
  | 'arrow'

type IconProps = {
  name: IconName
  size?: number
}

function Icon({ name, size = 22 }: IconProps): React.JSX.Element {
  const paths: Record<IconName, React.JSX.Element> = {
    home: <><path d="M3 11.5 12 4l9 7.5" /><path d="M5.5 10.5V21h13V10.5M9.5 21v-6h5v6" /></>,
    folder: <path d="M3 6.5h6l2 2h10v10.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    puzzle: <path d="M9 3h6v4a2.5 2.5 0 1 0 4 2h2v6h-4a2.5 2.5 0 1 1-2 4v2H9v-4a2.5 2.5 0 1 1-4-2H3V9h4a2.5 2.5 0 1 1 2-4Z" />,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    book: <><path d="M4 5.5A3.5 3.5 0 0 1 7.5 4H11v16H7.5A3.5 3.5 0 0 0 4 21.5Z" /><path d="M20 5.5A3.5 3.5 0 0 0 16.5 4H13v16h3.5a3.5 3.5 0 0 1 3.5 1.5Z" /></>,
    play: <><circle cx="12" cy="12" r="9" /><path d="m10 8 6 4-6 4Z" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.8 9a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.2.9-1.2 1.8M12 17h.01" /></>,
    arrow: <><path d="M5 12h14M14 7l5 5-5 5" /></>
  }

  return (
    <svg aria-hidden="true" className="icon" fill="none" height={size} viewBox="0 0 24 24" width={size}>
      <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
        {paths[name]}
      </g>
    </svg>
  )
}

const projects = [
  { name: 'Podcast Episodio 12', path: 'SoundsGood / Podcast_Episodio_12', date: 'Hoy, 10:24', duration: '12:34' },
  { name: 'Canción Demo', path: 'SoundsGood / Cancion_Demo', date: 'Ayer, 18:17', duration: '03:21' },
  { name: 'Entrevista Lucas', path: 'SoundsGood / Entrevista_Lucas', date: '12 abr 2025', duration: '45:10' },
  { name: 'FX Sonidos', path: 'SoundsGood / FX_Sonidos', date: '10 abr 2025', duration: '08:05' },
  { name: 'Proyecto Final', path: 'SoundsGood / Proyecto_Final', date: '3 abr 2025', duration: '27:48' }
]

const resources: { icon: IconName; title: string; description: string }[] = [
  { icon: 'book', title: 'Guía rápida', description: 'Aprende lo esencial' },
  { icon: 'play', title: 'Tutoriales', description: 'Desde lo básico hasta lo avanzado' },
  { icon: 'grid', title: 'Plantillas', description: 'Proyectos preconfigurados' },
  { icon: 'help', title: 'Soporte', description: '¿Necesitas ayuda?' }
]

function WaveMark(): React.JSX.Element {
  const bars = [18, 34, 52, 68, 44, 76, 58, 36, 22]

  return (
    <div aria-hidden="true" className="wave-mark">
      {bars.map((height, index) => <span key={index} style={{ height }} />)}
    </div>
  )
}

function App(): React.JSX.Element {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <WaveMark />
          <div>
            <div className="brand-name">SoundsGood</div>
            <div className="brand-subtitle">AUDIO EDITOR</div>
          </div>
        </div>

        <nav aria-label="Navegación principal" className="sidebar-nav">
          <button className="nav-item active" type="button"><Icon name="home" /><span>Inicio</span></button>
          <button className="nav-item" type="button"><Icon name="folder" /><span>Proyectos</span></button>
          <button className="nav-item" type="button"><Icon name="grid" /><span>Plantillas</span></button>
          <button className="nav-item" type="button"><Icon name="puzzle" /><span>Plugins</span></button>
          <button className="nav-item" type="button"><Icon name="settings" /><span>Configuración</span></button>
        </nav>

        <div className="sidebar-footer">
          <p>“Good sound<br />brings better ideas.”</p>
          <span>v0.1.0</span>
        </div>
      </aside>

      <main className="main-content">
        <section className="hero">
          <div className="hero-copy">
            <h1>Bienvenido a <strong>SoundsGood</strong></h1>
            <p>Edita. Crea. Suena mejor.</p>
          </div>
          <div aria-hidden="true" className="hero-wave">
            <svg preserveAspectRatio="none" viewBox="0 0 720 180">
              <defs>
                <linearGradient id="waveGradient" x1="0" x2="1">
                  <stop offset="0" stopColor="#2563eb" stopOpacity="0" />
                  <stop offset="0.42" stopColor="#38bdf8" />
                  <stop offset="0.72" stopColor="#2563eb" />
                  <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M0 90h75l8-10 8 20 8-42 9 65 9-92 9 122 9-76 9 37 9-17 9-7h40l9-15 9 38 9-74 9 112 9-136 9 158 9-105 9 65 9-32 9 12 9-30 9 50 9-88 9 126 9-105 9 76 9-33 9 10 9-54 9 81 9-112 9 140 9-83 9 51 9-17 9 26 9-45 9 62 9-35 9 14h95" />
            </svg>
          </div>
          <span className="hero-slogan">TU SONIDO,<br />SIN LÍMITES.</span>
        </section>

        <div className="dashboard-grid">
          <div className="dashboard-primary">
            <section aria-label="Acciones del proyecto" className="quick-actions">
              <button className="action-card action-card-primary" type="button">
                <span className="action-icon"><Icon name="plus" size={30} /></span>
                <span className="action-copy"><strong>Nuevo proyecto</strong><small>Comienza a crear algo increíble</small></span>
                <Icon name="arrow" />
              </button>

              <button className="action-card action-card-secondary" type="button">
                <span className="action-icon"><Icon name="folder" size={32} /></span>
                <span className="action-copy"><strong>Abrir proyecto</strong><small>Continúa donde lo dejaste</small></span>
                <Icon name="arrow" />
              </button>
            </section>

            <section className="recent-projects">
              <div className="section-heading">
                <h2>Proyectos recientes</h2>
                <button type="button">Ver todos</button>
              </div>

              <div className="project-list">
                {projects.map((project) => (
                  <button className="project-row" key={project.name} type="button">
                    <span aria-hidden="true" className="project-wave"><WaveMark /></span>
                    <span className="project-info"><strong>{project.name}</strong><small>{project.path}</small></span>
                    <span className="project-date">{project.date}</span>
                    <span className="project-duration">{project.duration}</span>
                    <span aria-label="Más opciones" className="project-menu">•••</span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          <aside className="right-rail">
            <section className="resources-card">
              <h2>Recursos</h2>
              <div className="resource-list">
                {resources.map((resource) => (
                  <button className="resource-row" key={resource.title} type="button">
                    <span className="resource-icon"><Icon name={resource.icon} /></span>
                    <span><strong>{resource.title}</strong><small>{resource.description}</small></span>
                    <Icon name="arrow" size={18} />
                  </button>
                ))}
              </div>
            </section>

            <section className="promo-card">
              <div className="promo-copy">
                <h2>Haz más<br />con tu audio</h2>
                <p>Descubre herramientas, efectos y mucho más.</p>
                <button type="button">Explorar herramientas <Icon name="arrow" size={18} /></button>
              </div>
              <div aria-hidden="true" className="microphone">
                <div className="mic-head"><span /><span /><span /><span /><span /></div>
                <div className="mic-body" />
                <div className="mic-stand" />
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}

export default App
