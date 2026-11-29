import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { IconButton } from './IconButton'
import styles from './Menu.module.css'

export interface MenuItem {
  label: string
  onSelect: () => void
  danger?: boolean
}

export interface MenuProps {
  /** Texto del botón para lectores de pantalla. */
  label: string
  icon: ReactNode
  items: MenuItem[]
}

/**
 * Botón que abre una lista de acciones. Se navega con las flechas y se cierra
 * con Escape, al elegir una opción o al hacer clic fuera.
 */
export function Menu({ label, icon, items }: MenuProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (!open) return
    itemRefs.current[0]?.focus()

    function handleMouseDown(event: MouseEvent): void {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [open])

  function close(): void {
    setOpen(false)
    trigger.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent, index: number): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    itemRefs.current[(index + step + items.length) % items.length]?.focus()
  }

  return (
    <div ref={wrapper} className={styles.wrapper}>
      <IconButton
        ref={trigger}
        variant="ghost"
        label={label}
        icon={icon}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
      />
      {open && (
        <div id={menuId} role="menu" aria-label={label} className={styles.menu}>
          {items.map((item, index) => (
            <button
              key={item.label}
              ref={(element) => {
                itemRefs.current[index] = element
              }}
              type="button"
              role="menuitem"
              className={[styles.item, item.danger && styles.danger].filter(Boolean).join(' ')}
              onKeyDown={(event) => handleKeyDown(event, index)}
              onClick={() => {
                close()
                item.onSelect()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
