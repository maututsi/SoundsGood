import { Icon } from './Icon'
import { WaveMark } from './WaveMark'

export type PageName = 'home' | 'projects'

type SidebarProps = {
  activePage: PageName
  onNavigate: (page: PageName) => void
}

export function Sidebar({ activePage, onNavigate }: SidebarProps): React.JSX.Element {
  return (
    <aside className="sidebar">
      <div className="brand">
        <WaveMark />
        <div><div className="brand-name">SoundsGood</div><div className="brand-subtitle">AUDIO EDITOR</div></div>
      </div>

      <nav aria-label="Navegación principal" className="sidebar-nav">
        <button className={`nav-item${activePage === 'home' ? ' active' : ''}`} onClick={() => onNavigate('home')} type="button"><Icon name="home" /><span>Inicio</span></button>
        <button className={`nav-item${activePage === 'projects' ? ' active' : ''}`} onClick={() => onNavigate('projects')} type="button"><Icon name="folder" /><span>Proyectos</span></button>
        <button className="nav-item" type="button"><Icon name="puzzle" /><span>Plugins</span></button>
        <button className="nav-item" type="button"><Icon name="settings" /><span>Configuración</span></button>
      </nav>

      <div className="sidebar-footer"><p>“Good sound<br />brings better ideas.”</p><span>v0.1.0</span></div>
    </aside>
  )
}
