import { useRef, useState, type FormEvent, type RefObject } from 'react'

import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { useT } from '../../data/preferences'
import styles from './RenameDialog.module.css'

export interface RenameDialogProps {
  open: boolean
  currentName: string
  onClose: () => void
  /** Guarda el nombre; si lanza un error, su mensaje se muestra en el diálogo. */
  onRename: (name: string) => Promise<void>
}

export function RenameDialog({
  open,
  currentName,
  onClose,
  onRename
}: RenameDialogProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null)
  const t = useT()

  return (
    <Modal open={open} onClose={onClose} title={t('rename.title')} initialFocusRef={inputRef}>
      {/* El formulario se monta de nuevo en cada apertura con el nombre actual. */}
      {open && (
        <RenameForm
          inputRef={inputRef}
          currentName={currentName}
          onClose={onClose}
          onRename={onRename}
        />
      )}
    </Modal>
  )
}

function RenameForm({
  inputRef,
  currentName,
  onClose,
  onRename
}: Omit<RenameDialogProps, 'open'> & {
  inputRef: RefObject<HTMLInputElement | null>
}): React.JSX.Element {
  const [name, setName] = useState(currentName)
  const t = useT()
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (name.trim() === currentName) {
      onClose()
      return
    }
    setSaving(true)
    try {
      await onRename(name)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setSaving(false)
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <label className={styles.label}>
        {t('rename.name')}
        <input
          ref={inputRef}
          className={styles.input}
          value={name}
          maxLength={120}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setName(event.target.value)
            setError(null)
          }}
          aria-invalid={error !== null}
          aria-describedby={error ? 'rename-error' : undefined}
        />
      </label>
      {error && (
        <p id="rename-error" role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="submit" variant="gradient" disabled={saving || name.trim() === ''}>
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
