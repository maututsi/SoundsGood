import { useMemo, useState, type ReactNode } from 'react'

import { ClipClipboardContext, type CopiedClip } from './clip-clipboard'

export function ClipClipboardProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [copied, setCopied] = useState<CopiedClip | null>(null)
  const value = useMemo(() => ({ copied, setCopied }), [copied])
  return <ClipClipboardContext.Provider value={value}>{children}</ClipClipboardContext.Provider>
}
