import { Search } from 'lucide-react'
import type { InputHTMLAttributes } from 'react'

import { useT } from '../../data/preferences'
import styles from './SearchInput.module.css'

export interface SearchInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'onChange' | 'type'
> {
  value: string
  onChange: (value: string) => void
  /** Texto para lectores de pantalla; por defecto se usa el placeholder. */
  label?: string
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  className,
  ...rest
}: SearchInputProps): React.JSX.Element {
  const t = useT()
  placeholder ??= t('common.search')
  return (
    <label className={['iridescent', styles.field, className].filter(Boolean).join(' ')}>
      <Search className={styles.icon} size={22} strokeWidth={1.75} aria-hidden="true" />
      <input
        type="search"
        className={styles.input}
        value={value}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        onChange={(event) => onChange(event.target.value)}
        {...rest}
      />
    </label>
  )
}
