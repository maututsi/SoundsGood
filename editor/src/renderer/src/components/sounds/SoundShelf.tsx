import { ChevronRight, EllipsisVertical, Play, SquarePlus } from 'lucide-react'
import { useState } from 'react'

import type { Sound } from '../../data/types'
import { formatDuration } from '../../lib/format'
import { IconButton } from '../ui/IconButton'
import styles from './SoundShelf.module.css'

const PAGE_SIZE = 4

export interface SoundShelfProps {
  title: string
  sounds: Sound[]
  /** Texto cuando la lista está vacía. */
  emptyText?: string
}

/** Sección de sonidos en una cuadrícula de 2 × 2 que se pagina con la flecha. */
export function SoundShelf({
  title,
  sounds,
  emptyText = 'Nada por aquí…'
}: SoundShelfProps): React.JSX.Element {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(sounds.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = sounds.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
  const headingId = `shelf-${title.replace(/\s+/g, '-').toLocaleLowerCase('es-MX')}`

  return (
    <section className={styles.shelf} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.title}>
        {title}
      </h3>

      {sounds.length === 0 ? (
        <p className={styles.empty}>{emptyText}</p>
      ) : (
        <div className={styles.body}>
          <ul className={styles.grid}>
            {visible.map((sound) => (
              <li key={sound.id} className={styles.item}>
                <IconButton
                  variant="ink"
                  size="lg"
                  label={`Escuchar ${sound.title}`}
                  icon={<Play size={18} fill="currentColor" />}
                />
                <div className={styles.text}>
                  <p className={styles.name}>{sound.title}</p>
                  <p className={styles.meta}>
                    {formatDuration(sound.durationSeconds)}
                    {sound.author && ` • ${sound.author}`}
                  </p>
                </div>
                <IconButton
                  variant="ghost"
                  label={`Agregar ${sound.title} al proyecto`}
                  icon={<SquarePlus size={24} strokeWidth={1.5} />}
                />
                <IconButton
                  variant="ghost"
                  label={`Más opciones de ${sound.title}`}
                  icon={<EllipsisVertical size={22} />}
                />
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <IconButton
              variant="orb"
              size="lg"
              label={`Ver más de ${title}`}
              icon={<ChevronRight size={24} />}
              onClick={() => setPage((current + 1) % pages)}
            />
          )}
        </div>
      )}
    </section>
  )
}
