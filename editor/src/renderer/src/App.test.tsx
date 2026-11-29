import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EngineStatus } from '../../shared/engine'
import App from './App'

function mockEngine(getStatus: () => Promise<EngineStatus>): void {
  vi.stubGlobal('engine', { getStatus })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('App', () => {
  it('muestra la versión del motor cuando está disponible', async () => {
    mockEngine(() =>
      Promise.resolve({ available: true, version: { engine: '0.1.0', juce: 'JUCE v9.0.3' } })
    )
    render(<App />)

    expect(await screen.findByTestId('engine-status')).toHaveTextContent(
      'Motor de audio 0.1.0 · JUCE v9.0.3'
    )
  })

  it('muestra el error cuando el motor no cargó', async () => {
    mockEngine(() => Promise.resolve({ available: false, error: 'No se encontró el motor' }))
    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontró el motor')
  })

  it('muestra un error si falla la llamada por IPC', async () => {
    mockEngine(() => Promise.reject(new Error('IPC caído')))
    render(<App />)

    expect(await screen.findByRole('alert')).toHaveTextContent('IPC caído')
  })
})
