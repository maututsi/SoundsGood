import { ChevronRight, EllipsisVertical, Pause, Play, SquarePlus } from 'lucide-react'
import { useState } from 'react'

import type { SoundItem } from '../../data/sounds'
import { formatDuration } from '../../lib/format'
import { IconButton } from '../ui/IconButton'
import { Menu, type MenuItem } from '../ui/Menu'
import { shelfHeadingId } from './shelf-id'
import styles from './SoundShelf.module.css'

const PAGE_SIZE = 4

export interface SoundShelfProps {
  title: string
  sounds: SoundItem[]
  /** Texto cuando la lista está vacía. */
  emptyText?: string
  /** ▶ / ⏸ de la vista previa. */
  onTogglePlay?: (sound: SoundItem) => void
  isPlaying?: (sound: SoundItem) => boolean
  /** Opciones del menú "…" de cada sonido (sin opciones no se muestra). */
  menuItems?: (sound: SoundItem) => MenuItem[]
}

export interface SoundGridProps {
  sounds: SoundItem[]
  /** ▶ / ⏸ de la vista previa. */
  onTogglePlay?: (sound: SoundItem) => void
  isPlaying?: (sound: SoundItem) => boolean
  /** Opciones del menú "…" de cada sonido (sin opciones no se muestra). */
  menuItems?: (sound: SoundItem) => MenuItem[]
}

/** Los sonidos en dos columnas: ▶, título, duración y autor, agregar y "…". */
export function SoundGrid({
  sounds,
  onTogglePlay,
  isPlaying = () => false,
  menuItems
}: SoundGridProps): React.JSX.Element {
  return (
    <ul className={styles.grid}>
      {sounds.map((sound) => {
        const playing = isPlaying(sound)
        const items = menuItems?.(sound) ?? []
        return (
          <li key={sound.key} className={styles.item}>
            <IconButton
              variant="ink"
              size="lg"
              label={playing ? `Pausar ${sound.title}` : `Escuchar ${sound.title}`}
              aria-pressed={playing}
              icon={
                playing ? (
                  <Pause size={18} fill="currentColor" strokeWidth={0} />
                ) : (
                  <Play size={18} fill="currentColor" />
                )
              }
              onClick={() => onTogglePlay?.(sound)}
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
            {items.length > 0 ? (
              <Menu
                label={`Más opciones de ${sound.title}`}
                icon={<EllipsisVertical size={22} />}
                items={items}
              />
            ) : (
              <IconButton
                variant="ghost"
                label={`Más opciones de ${sound.title}`}
                icon={<EllipsisVertical size={22} />}
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}

export interface SoundShelfProps extends SoundGridProps {
  title: string
  /** Texto cuando la lista está vacía. */
  emptyText?: string
  /**
   * Con esto la flecha abre la sección completa (Explorar audios) en lugar de
   * pasar de página, y se muestra aunque quepan todos.
   */
  onOpen?: () => void
}

/** Sección de sonidos en una cuadrícula de 2 × 2; la flecha pasa de página o abre la sección. */
export function SoundShelf({
  title,
  sounds,
  emptyText = 'Nada por aquí…',
  onOpen,
  ...gridProps
}: SoundShelfProps): React.JSX.Element {
  const [page, setPage] = useState(0)
  const pages = Math.max(1, Math.ceil(sounds.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = sounds.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
  const headingId = shelfHeadingId(title)

  return (
    <section className={styles.shelf} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.title}>
        {title}
      </h3>

      {sounds.length === 0 ? (
        <p className={styles.empty}>{emptyText}</p>
      ) : (
        <div className={styles.body}>
          <SoundGrid sounds={visible} {...gridProps} />
          {onOpen ? (
            <IconButton
              variant="orb"
              size="lg"
              label={`Ver todo en ${title}`}
              data-shelf-open={title}
              icon={<ChevronRight size={24} />}
              onClick={onOpen}
            />
          ) : (
            pages > 1 && (
              <IconButton
                variant="orb"
                size="lg"
                label={`Ver más de ${title}`}
                icon={<ChevronRight size={24} />}
                onClick={() => setPage((current + 1) % pages)}
              />
            )
          )}
        </div>
      )}
    </section>
  )
}
