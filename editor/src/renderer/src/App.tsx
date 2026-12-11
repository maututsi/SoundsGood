import type { ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router'

import { AppLayout } from './components/layout/AppLayout'
import { AccountProvider } from './data/AccountContext'
import { AppDataProvider } from './data/AppDataContext'
import { ClipClipboardProvider } from './data/ClipClipboardContext'
import { createIpcBackend, type DataBackend } from './data/backend'
import { EngineStatusProvider } from './data/EngineStatusContext'
import { OpenProjectsProvider } from './data/OpenProjectsContext'
import type { AppData } from './data/types'
import { HomePage } from './pages/HomePage'
import { ExportPage } from './pages/ExportPage'
import { ProjectPage } from './pages/ProjectPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { SettingsPage } from './pages/SettingsPage'
import { SoundsPage } from './pages/SoundsPage'
import { TrashPage } from './pages/TrashPage'

export function AppRoutes(): React.JSX.Element {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="proyectos" element={<ProjectsPage />} />
        <Route path="sonidos" element={<SoundsPage />} />
        <Route path="papelera" element={<TrashPage />} />
        <Route path="cuenta" element={<SettingsPage />} />
        <Route path="proyecto/:projectId" element={<ProjectPage />} />
        <Route path="proyecto/:projectId/exportar" element={<ExportPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

/** Estado compartido de la app. Las pruebas lo usan con datos propios. */
export function AppProviders({
  backend,
  initialData,
  initialOpenProjectIds,
  children
}: {
  backend: DataBackend
  initialData?: AppData
  initialOpenProjectIds?: string[]
  children: ReactNode
}): React.JSX.Element {
  return (
    <EngineStatusProvider>
      <AccountProvider>
        <AppDataProvider backend={backend} initialData={initialData}>
          <OpenProjectsProvider initialProjectIds={initialOpenProjectIds}>
            <ClipClipboardProvider>{children}</ClipClipboardProvider>
          </OpenProjectsProvider>
        </AppDataProvider>
      </AccountProvider>
    </EngineStatusProvider>
  )
}

// Proyectos, papelera y configuración se leen del disco a través del proceso principal.
const backend = createIpcBackend()

function App(): React.JSX.Element {
  // HashRouter funciona al cargar la app desde file:// en producción.
  return (
    <HashRouter>
      <AppProviders backend={backend}>
        <AppRoutes />
      </AppProviders>
    </HashRouter>
  )
}

export default App
