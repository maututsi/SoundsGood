// Tipos y canales de IPC del motor de audio, compartidos entre el proceso
// principal, el preload y el renderer.

export interface EngineVersion {
  /** Versión del motor (project() en audio-engine/CMakeLists.txt), p. ej. "0.1.0". */
  engine: string
  /** Versión de JUCE, p. ej. "JUCE v9.0.3". */
  juce: string
}

export type EngineStatus =
  { available: true; version: EngineVersion } | { available: false; error: string }

export const ENGINE_CHANNELS = {
  status: 'engine:status'
} as const

/** API del motor que el preload expone en `window.engine`. */
export interface EngineBridge {
  getStatus(): Promise<EngineStatus>
}
