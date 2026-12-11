import { createContext, useContext } from 'react'

/** El clip copiado con Ctrl+C. Su audio y sus ajustes los guarda el motor. */
export interface CopiedClip {
  projectId: string
  clipId: string
}

export interface ClipClipboardValue {
  /** null si todavía no se copió nada. Sigue copiado al cambiar o cerrar pestañas. */
  copied: CopiedClip | null
  setCopied: (clip: CopiedClip) => void
}

export const ClipClipboardContext = createContext<ClipClipboardValue | null>(null)

export function useClipClipboard(): ClipClipboardValue {
  const value = useContext(ClipClipboardContext)
  if (!value) throw new Error('useClipClipboard debe usarse dentro de <ClipClipboardProvider>')
  return value
}
