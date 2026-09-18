import { useState } from 'react'
import { Sidebar, type PageName } from './components/Sidebar'
import { HomePage } from './pages/HomePage'
import { ProjectsPage } from './pages/ProjectsPage'

function App(): React.JSX.Element {
  const [activePage, setActivePage] = useState<PageName>('home')

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={setActivePage} />
      {activePage === 'home'
        ? <HomePage onOpenProjects={() => setActivePage('projects')} />
        : <ProjectsPage />}
    </div>
  )
}

export default App
