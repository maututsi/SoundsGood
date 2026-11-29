import { ChevronRight, Headphones, LibraryBig, Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'

import type { ExampleSound } from '../../../../shared/engine'
import { errorMessage } from '../../data/backend'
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
 * "Elegir sonidos": la biblioteca (por ahora, sonidos locales de ejemplo) con
 * vista previa (▶) y selección múltiple.
 */
export function ChooseSoundsDialog(props: ChooseSoundsDialogProps): React.JSX.Element | null {
  // Se monta solo mientras está abierto: al cerrar se detiene la vista previa.
  return props.open ? <Chooser {...props} /> : null
}

type Tab = 'library' | 'mine'

function matches(sound: ExampleSound, query: string): boolean {
  const text = `${sound.title} ${sound.author}`.toLocaleLowerCase('es-MX')
  return text.includes(query.trim().toLocaleLowerCase('es-MX'))
}

function Chooser({ onClose, onUse, onBrowse }: ChooseSoundsDialogProps): React.JSX.Element {
  const [sounds, setSounds] = useState<ExampleSound[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('library')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const preview = usePreview()

  useEffect(() => {
    let cancelled = false
    window.engine.listExampleSounds().then(
      (list) => !cancelled && setSounds(list),
      (cause) => !cancelled && setLoadError(errorMessage(cause))
    )
    return () => {
      cancelled = true
    }
  }, [])

  const visible = (sounds ?? []).filter((sound) => matches(sound, query))
  const categories = [...new Set(visible.map((sound) => sound.category))]

  function toggleSelected(id: string): void {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    )
  }

  function use(): void {
    // En el orden en que se eligieron.
    const paths = selected
      .map((id) => sounds?.find((sound) => sound.id === id)?.path)
      .filter((path): path is string => path !== undefined)
    onUse(paths)
    onClose()
  }

  return (
    <Modal open onClose={onClose} title="Elegir sonidos" size="lg">
      <div className={styles.toolbar}>
        <SearchInput
          className={styles.search}
          value={query}
          onChange={setQuery}
          placeholder="Buscar audio"
        />
        <SegmentedControl
          label="Origen de los sonidos"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'library', label: 'Biblioteca', icon: <LibraryBig size={18} /> },
            { value: 'mine', label: 'Tus audios', icon: <Headphones size={18} /> }
          ]}
        />
      </div>

      <div className={styles.body}>
        {tab === 'library' ? (
          <>
            {loadError && (
              <p role="alert" className={styles.error}>
                {loadError}
              </p>
            )}
            {sounds === null && !loadError && <p className={styles.empty}>Cargando sonidos…</p>}
            {sounds !== null && visible.length === 0 && (
              <p className={styles.empty}>No hay sonidos que coincidan con “{query.trim()}”.</p>
            )}
            {categories.map((category) => (
              <PickerShelf
                key={category}
                title={category}
                sounds={visible.filter((sound) => sound.category === category)}
                selected={selected}
                onToggleSelected={toggleSelected}
                preview={preview}
              />
            ))}
          </>
        ) : (
          <>
            {/* Llegan con las cuentas y el backend (etapa 9). */}
            <PickerShelf
              title="Tus audios sin publicar"
              sounds={[]}
              selected={[]}
              onToggleSelected={() => undefined}
              preview={preview}
            />
            <PickerShelf
              title="Tus audios publicados"
              sounds={[]}
              selected={[]}
              onToggleSelected={() => undefined}
              preview={preview}
            />
          </>
        )}
        {preview.error && (
          <p role="alert" className={styles.error}>
            {preview.error}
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
          Abrir desde tu computadora…
        </Button>
        <Button variant="gradient" size="lg" disabled={selected.length === 0} onClick={use}>
          {selected.length > 1 ? `Usar (${selected.length})` : 'Usar'}
        </Button>
      </div>
    </Modal>
  )
}

interface PickerShelfProps {
  title: string
  sounds: ExampleSound[]
  selected: string[]
  onToggleSelected: (id: string) => void
  preview: Preview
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
        <p className={styles.empty}>Nada por aquí…</p>
      ) : (
        <div className={styles.shelfBody}>
          <ul className={styles.grid}>
            {items.map((sound) => {
              const playing = preview.isPlaying(sound.id)
              return (
                <li key={sound.id} className={styles.item}>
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
                    onClick={() =>
                      preview.toggle(sound.id, () => window.engine.previewFile(sound.path))
                    }
                  />
                  <div className={styles.text}>
                    <p className={styles.name}>{sound.title}</p>
                    <p className={styles.meta}>
                      {formatDuration(sound.durationSeconds)} • {sound.author}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    className={styles.check}
                    aria-label={`Elegir ${sound.title}`}
                    checked={selected.includes(sound.id)}
                    onChange={() => onToggleSelected(sound.id)}
                  />
                </li>
              )
            })}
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
