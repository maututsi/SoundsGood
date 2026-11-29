import { useEffect, useState } from 'react'

import type { EngineStatus } from '../../shared/engine'

// Pantalla provisional de la etapa 0: confirma que el motor de C++ responde.
// La interfaz de los mockups llega en la etapa 1.
function App(): React.JSX.Element {
  const [status, setStatus] = useState<EngineStatus | null>(null)

  useEffect(() => {
    window.engine
      .getStatus()
      .then(setStatus)
      .catch((error: unknown) => setStatus({ available: false, error: String(error) }))
  }, [])

  return (
    <main className="app">
      <h1>Sounds Good</h1>
      {status === null && <p>Cargando el motor de audio…</p>}
      {status?.available === true && (
        <p data-testid="engine-status">
          Motor de audio {status.version.engine} · {status.version.juce}
        </p>
      )}
      {status?.available === false && (
        <p role="alert" className="error">
          {status.error}
        </p>
      )}
    </main>
  )
}

export default App
