import { ChevronRight, Headphones, LibraryBig, Pause, Play } from 'lucide-react'
import { useState } from 'react'

import { useAccount } from '../../data/account'
import { errorMessage } from '../../data/backend'
import {
  fromUserSound,
  useLibrary,
  useLibrarySearch,
  useMySounds,
  type SoundItem
} from '../../data/sounds'
import { useT } from '../../data/preferences'
import { usePreview, type Preview } from '../../engine/usePreview'
import { formatDuration } from '../../lib/format'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { Modal } from '../ui/Modal'
import { SearchInput } from '../ui/SearchInput'
import { SegmentedControl } from '../ui/SegmentedControl'
import styles from './ChooseSoundsDialog.module.css'

const PAGE_SIZE = 4

export interface ChooseSoundsDialogProps {
  open: boolean
  onClose: () => void
  /** "Usar": importa los archivos elegidos como pistas nuevas. */
  onUse: (paths: string[]) => void
  /** Abre el diálogo del sistema para elegir audios de la computadora. */
  onBrowse: () => void
}

/**
 * "Elegir sonidos": la Biblioteca (Freesound) y Tus audios, con vista previa
 * (▶) y selección múltiple. Al usar, los audios se bajan y se importan.
 */
export function ChooseSoundsDialog(props: ChooseSoundsDialogProps): React.JSX.Element | null {
  // Se monta solo mientras está abierto: al cerrar se detiene la vista previa.
  return props.open ? <Chooser {...props} /> : null
}

type Tab = 'library' | 'mine'

function matches(sound: SoundItem, query: string): boolean {
  const text = `${sound.title} ${sound.author ?? ''}`.toLocaleLowerCase('es-MX')
  return text.includes(query.trim().toLocaleLowerCase('es-MX'))
}

const localFile = (sound: SoundItem): Promise<string> =>
  window.sounds.localFile(sound.source, sound.id, sound.title)

function Chooser({ onClose, onUse, onBrowse }: ChooseSoundsDialogProps): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('library')
  const [query, setQuery] = useState('')
  /** Los elegidos, en el orden en que se eligieron. */
  const [selected, setSelected] = useState<SoundItem[]>([])
  const [downloading, setDownloading] = useState(false)
  const [useError, setUseError] = useState<string | null>(null)
  const preview = usePreview()
  const t = useT()

  function toggleSelected(sound: SoundItem): void {
    setSelected((current) =>
      current.some((item) => item.key === sound.key)
        ? current.filter((item) => item.key !== sound.key)
        : [...current, sound]
    )
  }

  async function use(): Promise<void> {
    setUseError(null)
    setDownloading(true)
    try {
      const paths: string[] = []
      for (const sound of selected) paths.push(await localFile(sound))
      onUse(paths)
      onClose()
    } catch (cause) {
      setUseError(errorMessage(cause))
      setDownloading(false)
    }
  }

  const shelf = {
    selected,
    onToggleSelected: toggleSelected,
    preview
  }

  return (
    <Modal open onClose={onClose} title={t('choose.title')} size="lg">
      <div className={styles.toolbar}>
        <SearchInput
          className={styles.search}
          value={query}
          onChange={setQuery}
          placeholder={t('sounds.search')}
        />
        <SegmentedControl
          label={t('choose.source')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'library', label: t('sounds.library'), icon: <LibraryBig size={18} /> },
            { value: 'mine', label: t('sounds.mine'), icon: <Headphones size={18} /> }
          ]}
        />
      </div>

      <div className={styles.body}>
        {tab === 'library' ? (
          <LibraryTab query={query} shelf={shelf} />
        ) : (
          <MineTab query={query} shelf={shelf} />
        )}
        {preview.error && (
          <p role="alert" className={styles.error}>
            {preview.error}
          </p>
        )}
        {useError && (
          <p role="alert" className={styles.error}>
            {useError}
          </p>
        )}
      </div>

      <div className={styles.footer}>
        <Button
          variant="link"
          onClick={() => {
            onClose()
            onBrowse()
          }}
        >
          {t('choose.browse')}
        </Button>
        <Button
          variant="gradient"
          size="lg"
          disabled={selected.length === 0 || downloading}
          onClick={() => void use()}
        >
          {downloading
            ? t('choose.downloading')
            : selected.length > 1
              ? t('choose.useCount', { count: selected.length })
              : t('record.use')}
        </Button>
      </div>
    </Modal>
  )
}

interface ShelfState {
  selected: SoundItem[]
  onToggleSelected: (sound: SoundItem) => void
  preview: Preview
}

function Message({ children, error }: { children: string; error?: boolean }): React.JSX.Element {
  return (
    <p role={error ? 'alert' : 'status'} className={error ? styles.error : styles.empty}>
      {children}
    </p>
  )
}

function LibraryTab({ query, shelf }: { query: string; shelf: ShelfState }): React.JSX.Element {
  const library = useLibrary()
  const search = useLibrarySearch(query)
  const text = query.trim()
  const t = useT()

  if (text) {
    if (search.error) return <Message error>{search.error}</Message>
    if (search.pending || !search.data) return <Message>{t('sounds.searching')}</Message>
    if (search.data.length === 0) return <Message>{t('choose.noMatch', { query: text })}</Message>
    return <PickerShelf key={text} title={t('sounds.results')} sounds={search.data} {...shelf} />
  }

  if (library.error)
    return (
      <>
        <Message error>{library.error}</Message>
        <Button onClick={library.reload}>{t('common.retry')}</Button>
      </>
    )
  if (!library.data) return <Message>{t('choose.loading')}</Message>
  return (
    <>
      {library.data.map((category) => (
        <PickerShelf key={category.id} title={category.title} sounds={category.sounds} {...shelf} />
      ))}
    </>
  )
}

function MineTab({ query, shelf }: { query: string; shelf: ShelfState }): React.JSX.Element {
  const { account, status } = useAccount()
  const mine = useMySounds(account?.id ?? null)
  const t = useT()

  if (status === 'loading') return <Message>{t('common.loading')}</Message>
  if (!account) return <Message>{t('choose.signIn')}</Message>
  if (mine.error) return <Message error>{mine.error}</Message>
  if (!mine.data) return <Message>{t('sounds.loadingMine')}</Message>

  const sounds = mine.data.map(fromUserSound).filter((sound) => matches(sound, query))
  return (
    <>
      <PickerShelf
        title={t('sounds.unpublished')}
        sounds={sounds.filter((sound) => !sound.published)}
        {...shelf}
      />
      <PickerShelf
        title={t('sounds.published')}
        sounds={sounds.filter((sound) => sound.published)}
        {...shelf}
      />
    </>
  )
}

interface PickerShelfProps extends ShelfState {
  title: string
  sounds: SoundItem[]
}

/** Sección de sonidos en una cuadrícula de 2 × 2 que se pagina con la flecha. */
function PickerShelf({
  title,
  sounds,
  selected,
  onToggleSelected,
  preview
}: PickerShelfProps): React.JSX.Element {
  const [page, setPage] = useState(0)
  const t = useT()
  const pages = Math.max(1, Math.ceil(sounds.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const items = sounds.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)
  const headingId = `picker-${title.replace(/\s+/g, '-').toLocaleLowerCase('es-MX')}`

  return (
    <section className={styles.shelf} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.title}>
        {title}
      </h3>
      {sounds.length === 0 ? (
        <p className={styles.empty}>{t('sounds.nothingHere')}</p>
      ) : (
        <div className={styles.shelfBody}>
          <ul className={styles.grid}>
            {items.map((sound) => {
              const playing = preview.isPlaying(sound.key)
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
                    onClick={() =>
                      preview.toggle(sound.key, async () =>
                        window.engine.previewFile(await localFile(sound))
                      )
                    }
                  />
                  <div className={styles.text}>
                    <p className={styles.name}>{sound.title}</p>
                    <p className={styles.meta}>
                      {formatDuration(sound.durationSeconds)}
                      {sound.author && ` • ${sound.author}`}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.check}
                    aria-label={t('choose.pick', { title: sound.title })}
                    checked={selected.some((item) => item.key === sound.key)}
                    onChange={() => onToggleSelected(sound)}
                  />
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
