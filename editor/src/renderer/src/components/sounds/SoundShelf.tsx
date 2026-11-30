import { ChevronRight, EllipsisVertical, Pause, Play, SquarePlus } from 'lucide-react'
import { useState } from 'react'

import { useT } from '../../data/preferences'
import type { SoundItem } from '../../data/sounds'
import { formatDuration } from '../../lib/format'
import { IconButton } from '../ui/IconButton'
import { Menu, type MenuItem } from '../ui/Menu'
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

/** Sección de sonidos en una cuadrícula de 2 × 2 que se pagina con la flecha. */
export function SoundShelf({
  title,
  sounds,
  emptyText,
  onTogglePlay,
  isPlaying = () => false,
  menuItems
}: SoundShelfProps): React.JSX.Element {
  const [page, setPage] = useState(0)
  const t = useT()
  emptyText ??= t('sounds.nothingHere')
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
            {visible.map((sound) => {
              const playing = isPlaying(sound)
              const items = menuItems?.(sound) ?? []
              return (
                <li key={sound.key} className={styles.item}>
                  <IconButton
                    variant="ink"
                    size="lg"
                    label={
                      playing
                        ? t('sounds.pause', { title: sound.title })
                        : t('sounds.listen', { title: sound.title })
                    }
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
                    label={t('sounds.addToProject', { title: sound.title })}
                    icon={<SquarePlus size={24} strokeWidth={1.5} />}
                  />
                  {items.length > 0 ? (
                    <Menu
                      label={t('projects.more', { name: sound.title })}
                      icon={<EllipsisVertical size={22} />}
                      items={items}
                    />
                  ) : (
                    <IconButton
                      variant="ghost"
                      label={t('projects.more', { name: sound.title })}
                      icon={<EllipsisVertical size={22} />}
                    />
                  )}
                </li>
              )
            })}
          </ul>
          {pages > 1 && (
            <IconButton
              variant="orb"
              size="lg"
              label={t('sounds.seeMore', { title })}
              icon={<ChevronRight size={24} />}
              onClick={() => setPage((current + 1) % pages)}
            />
          )}
        </div>
      )}
    </section>
  )
}
