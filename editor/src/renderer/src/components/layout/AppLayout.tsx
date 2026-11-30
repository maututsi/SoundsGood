import { X } from 'lucide-react'
import { Outlet } from 'react-router'

import { useAppData } from '../../data/app-data'
import { useEngineStatus } from '../../data/engine-status'
import { useT } from '../../data/preferences'
import { ProjectTabs } from './ProjectTabs'
import { Sidebar } from './Sidebar'
import styles from './AppLayout.module.css'

/** Armazón de la app: barra de título con pestañas, menú lateral y contenido. */
export function AppLayout(): React.JSX.Element {
  const engine = useEngineStatus()
  const { error, dismissError } = useAppData()
  const t = useT()

  return (
    <div className={styles.app}>
      <header className={styles.titlebar}>
        <ProjectTabs />
      </header>
      <Sidebar />
      <main className={styles.content}>
        {engine?.available === false && (
          <p role="alert" className={styles.alert}>
            {engine.error}
          </p>
        )}
        {error && (
          <div role="alert" className={styles.alert}>
            <p>{t('app.saveFailed', { error })}</p>
            <button
              type="button"
              className={styles.dismiss}
              aria-label={t('common.dismiss')}
              onClick={dismissError}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  )
}
