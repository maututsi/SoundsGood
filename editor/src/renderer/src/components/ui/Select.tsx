import { ChevronDown } from 'lucide-react'

import styles from './Select.module.css'

export interface SelectOption<T extends string> {
  value: T
  label: string
}

export interface SelectProps<T extends string> {
  /** Texto para lectores de pantalla. */
  label: string
  options: SelectOption<T>[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  className?: string
}

/** Lista desplegable nativa con el estilo de los mockups. */
export function Select<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  className
}: SelectProps<T>): React.JSX.Element {
  return (
    <span className={[styles.wrapper, className].filter(Boolean).join(' ')}>
      <select
        className={styles.select}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className={styles.chevron} size={18} aria-hidden="true" />
    </span>
  )
}
