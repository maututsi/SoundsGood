import { useRef, type KeyboardEvent, type ReactNode } from 'react'

import styles from './SegmentedControl.module.css'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
}

export interface SegmentedControlProps<T extends string> {
  /** Nombre del grupo para lectores de pantalla. */
  label: string
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  /**
   * pills: botones separados, el activo en negro (Biblioteca / Tus audios, Todos / Favoritos).
   * inset: riel gris con la opción activa en blanco (Claro / Oscuro / Automático).
   */
  variant?: 'pills' | 'inset'
  className?: string
}

/** Grupo de opciones excluyentes. Se navega con las flechas, como un radio group. */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  variant = 'pills',
  className
}: SegmentedControlProps<T>): React.JSX.Element {
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  function handleKeyDown(event: KeyboardEvent, index: number): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = (index + step + options.length) % options.length
    onChange(options[next].value)
    buttons.current[next]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={[styles.group, styles[variant], className].filter(Boolean).join(' ')}
    >
      {options.map((option, index) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttons.current[index] = element
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className={[styles.option, selected && styles.selected].filter(Boolean).join(' ')}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {option.icon && (
              <span className={styles.icon} aria-hidden="true">
                {option.icon}
              </span>
            )}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
