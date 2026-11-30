import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useAppData } from './app-data'
import { AppDataProvider } from './AppDataContext'
import { createIpcBackend, errorMessage } from './backend'
import { createMemoryBackend } from './memory-backend'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('errorMessage', () => {
  it('quita el prefijo que agrega Electron a los errores del proceso principal', () => {
    const ipcError = new Error(
      "Error invoking remote method 'projects:rename': Error: El nombre del proyecto no puede quedar vacío."
    )
    expect(errorMessage(ipcError)).toBe('El nombre del proyecto no puede quedar vacío.')
    expect(errorMessage(new Error('Disco lleno'))).toBe('Disco lleno')
    expect(errorMessage('texto')).toBe('texto')
  })
})

describe('createIpcBackend', () => {
  it('convierte las fechas ISO del proceso principal en Date', async () => {
    vi.stubGlobal('projects', {
      list: () =>
        Promise.resolve([
          {
            formatVersion: 1,
            id: 'a',
            name: 'Demo',
            createdAt: '2026-09-01T10:00:00.000Z',
            modifiedAt: '2026-09-02T10:00:00.000Z',
            favorite: true,
            durationSeconds: 12
          }
        ]),
      listTrash: () =>
        Promise.resolve([
          {
            id: 'b',
            name: 'Vieja',
            kind: 'project',
            durationSeconds: 3,
            deletedAt: '2026-09-03T00:00:00.000Z'
          }
        ])
    })
    const backend = createIpcBackend()

    const [project] = await backend.listProjects()
    expect(project).toEqual({
      id: 'a',
      name: 'Demo',
      durationSeconds: 12,
      modifiedAt: new Date('2026-09-02T10:00:00.000Z'),
      favorite: true,
      shared: false
    })
    const [item] = await backend.listTrash()
    expect(item.deletedAt).toEqual(new Date('2026-09-03T00:00:00.000Z'))
  })

  it('limpia los mensajes de error', async () => {
    vi.stubGlobal('projects', {
      create: () =>
        Promise.reject(
          new Error("Error invoking remote method 'projects:create': Error: Disco lleno")
        )
    })
    await expect(createIpcBackend().createProject()).rejects.toThrow(/^Disco lleno$/)
  })
})

function ProjectNames(): React.JSX.Element {
  const { projects, saveFolderLabel } = useAppData()
  return (
    <p>
      {saveFolderLabel} | {projects.map((project) => project.name).join(', ')}
    </p>
  )
}

describe('AppDataProvider', () => {
  it('sin datos iniciales los lee del backend y mientras tanto no muestra nada', async () => {
    const backend = createMemoryBackend({
      projects: [
        {
          id: 'a',
          name: 'Desde disco',
          durationSeconds: 0,
          modifiedAt: new Date(),
          favorite: false,
          shared: false
        }
      ],
      trash: [],
      settingsState: {
        settings: {
          language: 'es-MX',
          appearance: 'auto',
          saveFolder: 'C:\\Docs\\SoundsGood',
          autosave: true,
          tooltips: true,
          outputDevice: '',
          inputDevice: ''
        },
        saveFolderLabel: 'Documentos > SoundsGood'
      }
    })

    const { container } = render(
      <AppDataProvider backend={backend}>
        <ProjectNames />
      </AppDataProvider>
    )
    expect(container).toBeEmptyDOMElement()

    expect(await screen.findByText(/Desde disco/)).toHaveTextContent(
      'Documentos > SoundsGood | Desde disco'
    )
  })

  it('si no puede leer el disco lo explica', async () => {
    const backend = {
      ...createMemoryBackend({
        projects: [],
        trash: [],
        settingsState: {
          settings: {
            language: 'es-MX',
            appearance: 'auto',
            saveFolder: 'C:\\x',
            autosave: true,
            tooltips: true,
            outputDevice: '',
            inputDevice: ''
          },
          saveFolderLabel: 'x'
        }
      }),
      listProjects: () => Promise.reject(new Error('Permiso denegado'))
    }

    render(
      <AppDataProvider backend={backend}>
        <ProjectNames />
      </AppDataProvider>
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar tus proyectos: Permiso denegado'
    )
  })
})
