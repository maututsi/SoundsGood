import { Outlet } from 'react-router'

import { useEngineStatus } from '../../data/engine-status'
import { ProjectTabs } from './ProjectTabs'
import { Sidebar } from './Sidebar'
import styles from './AppLayout.module.css'

/** Armazón de la app: barra de título con pestañas, menú lateral y contenido. */
export function AppLayout(): React.JSX.Element {
  const engine = useEngineStatus()

  return (
    <div className={styles.app}>
      <header className={styles.titlebar}>
        <ProjectTabs />
      </header>
      <Sidebar />
      <main className={styles.content}>
        {engine?.available === false && (
          <p role="alert" className={styles.engineError}>
            {engine.error}
          </p>
        )}
        <Outlet />
      </main>
    </div>
  )
}
