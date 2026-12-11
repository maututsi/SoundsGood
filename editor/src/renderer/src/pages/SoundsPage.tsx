import { ChevronLeft, Headphones, LibraryBig } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { PageHeader } from '../components/layout/PageHeader'
import { shelfHeadingId } from '../components/sounds/shelf-id'
import { SoundGrid, SoundShelf } from '../components/sounds/SoundShelf'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DropZone } from '../components/ui/DropZone'
import { IconButton } from '../components/ui/IconButton'
import { Modal } from '../components/ui/Modal'
import { SearchInput } from '../components/ui/SearchInput'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import type { MenuItem } from '../components/ui/Menu'
import { useAccount } from '../data/account'
import {
  fromUserSound,
  useLibrary,
  useLibrarySearch,
  useMySounds,
  type SoundGroup,
  type SoundItem
} from '../data/sounds'
import { usePreview } from '../engine/usePreview'
import { ACCOUNT_SECTION_PATH } from '../lib/routes'
import styles from './SoundsPage.module.css'

type Source = 'library' | 'mine'

const SOURCES = [
  {
    value: 'library' as const,
    label: 'Biblioteca',
    icon: <LibraryBig size={20} strokeWidth={1.75} />
  },
  { value: 'mine' as const, label: 'Tus audios', icon: <Headphones size={20} strokeWidth={1.75} /> }
]

function matchesSound(sound: SoundItem, query: string): boolean {
  const normalized = query.trim().toLocaleLowerCase('es-MX')
  if (!normalized) return true
  return [sound.title, sound.author ?? ''].some((text) =>
    text.toLocaleLowerCase('es-MX').includes(normalized)
  )
}

function Status({ children, error }: { children: string; error?: boolean }): React.JSX.Element {
  return (
    <p role={error ? 'alert' : 'status'} className={error ? styles.error : styles.status}>
      {children}
    </p>
  )
}

export function SoundsPage(): React.JSX.Element {
  const [source, setSource] = useState<Source>('library')
  const [query, setQuery] = useState('')
  const preview = usePreview()

  function togglePlay(sound: SoundItem): void {
    preview.toggle(sound.key, async () =>
      window.engine.previewFile(await window.sounds.localFile(sound.source, sound.id, sound.title))
    )
  }

  const shelfProps = {
    onTogglePlay: togglePlay,
    isPlaying: (sound: SoundItem) => preview.isPlaying(sound.key)
  }

  return (
    <>
      <PageHeader
        title="Sonidos"
        subtitle="Tus audios y una biblioteca libre de derechos para usar"
      />

      <Card className={styles.card}>
        {source === 'library' && <h2 className={styles.heading}>Explorar audios</h2>}

        <div className={styles.toolbar}>
          <SearchInput
            className={styles.search}
            value={query}
            onChange={setQuery}
            placeholder="Buscar audio"
          />
          <SegmentedControl label="Origen" options={SOURCES} value={source} onChange={setSource} />
        </div>

        {preview.error && <Status error>{preview.error}</Status>}

        {source === 'library' ? (
          <Library query={query} shelfProps={shelfProps} />
        ) : (
          <MySoundsSection query={query} shelfProps={shelfProps} />
        )}
      </Card>
    </>
  )
}

interface ShelfProps {
  onTogglePlay: (sound: SoundItem) => void
  isPlaying: (sound: SoundItem) => boolean
}

/** El menú "…" de un sonido de la Biblioteca: crédito y página en Freesound. */
function libraryMenu(sound: SoundItem): MenuItem[] {
  return sound.sourceUrl
    ? [{ label: 'Ver en Freesound', onSelect: () => window.open(sound.sourceUrl, '_blank') }]
    : []
}

/** Una sección de la Biblioteca completa, con el botón para regresar a todas. */
function CategoryView({
  category,
  onBack,
  shelfProps
}: {
  category: SoundGroup
  onBack: () => void
  shelfProps: ShelfProps
}): React.JSX.Element {
  const headingId = shelfHeadingId(category.title)
  return (
    <section aria-labelledby={headingId}>
      <div className={styles.categoryHeader}>
        <IconButton
          variant="orb"
          label="Regresar a Explorar audios"
          icon={<ChevronLeft size={22} />}
          onClick={onBack}
          autoFocus
        />
        <h3 id={headingId} className={styles.categoryTitle}>
          {category.title}
        </h3>
      </div>
      {category.sounds.length === 0 ? (
        <p className={styles.status}>Nada por aquí…</p>
      ) : (
        <SoundGrid sounds={category.sounds} menuItems={libraryMenu} {...shelfProps} />
      )}
    </section>
  )
}

/**
 * La Biblioteca: categorías de Freesound o, si hay texto, la búsqueda. La
 * flecha de una categoría la abre sola; entra desde la derecha y, al regresar,
 * las categorías entran desde la izquierda.
 */
function Library({
  query,
  shelfProps
}: {
  query: string
  shelfProps: ShelfProps
}): React.JSX.Element {
  const library = useLibrary()
  const search = useLibrarySearch(query)
  const text = query.trim()
  const [openId, setOpenId] = useState<string | null>(null)
  const [direction, setDirection] = useState<'forward' | 'back' | null>(null)
  /** Al regresar, el foco vuelve a la flecha de la categoría que estaba abierta. */
  const returnTo = useRef<string | null>(null)

  useEffect(() => {
    if (openId !== null || returnTo.current === null) return
    document
      .querySelector<HTMLElement>(`[data-shelf-open="${CSS.escape(returnTo.current)}"]`)
      ?.focus()
    returnTo.current = null
  }, [openId])

  if (text) {
    if (search.error) return <Status error>{search.error}</Status>
    if (search.pending || !search.data) return <Status>Buscando en la biblioteca…</Status>
    return (
      <SoundShelf
        key={text}
        title="Resultados"
        sounds={search.data}
        emptyText={`Ningún audio coincide con “${text}”.`}
        menuItems={libraryMenu}
        {...shelfProps}
      />
    )
  }

  if (library.error)
    return (
      <div className={styles.problem}>
        <Status error>{library.error}</Status>
        <Button onClick={library.reload}>Reintentar</Button>
      </div>
    )
  if (!library.data) return <Status>Cargando la biblioteca…</Status>

  const opened = library.data.find((category) => category.id === openId)
  const slide =
    direction === 'forward'
      ? styles.slideForward
      : direction === 'back'
        ? styles.slideBack
        : undefined
  return (
    <>
      <div className={styles.viewport}>
        <div key={opened?.id ?? 'todas'} className={slide}>
          {opened ? (
            <CategoryView
              category={opened}
              shelfProps={shelfProps}
              onBack={() => {
                returnTo.current = opened.title
                setDirection('back')
                setOpenId(null)
              }}
            />
          ) : (
            library.data.map((category) => (
              <SoundShelf
                key={category.id}
                title={category.title}
                sounds={category.sounds}
                menuItems={libraryMenu}
                onOpen={() => {
                  setDirection('forward')
                  setOpenId(category.id)
                }}
                {...shelfProps}
              />
            ))
          )}
        </div>
      </div>
      <p className={styles.credit}>Sonidos de Freesound.org con licencia CC0 o CC BY.</p>
    </>
  )
}

/** Tus audios: sin publicar, publicados y la zona para subir. Pide sesión. */
function MySoundsSection({
  query,
  shelfProps
}: {
  query: string
  shelfProps: ShelfProps
}): React.JSX.Element {
  const { account, status } = useAccount()
  const mine = useMySounds(account?.id ?? null)
  const navigate = useNavigate()
  const [deleting, setDeleting] = useState<SoundItem | null>(null)

  if (status === 'loading') return <Status>Cargando…</Status>
  if (!account)
    return (
      <div className={styles.problem}>
        <p className={styles.status}>Inicia sesión para ver y subir tus audios.</p>
        <Button variant="primary" onClick={() => navigate(ACCOUNT_SECTION_PATH)}>
          Iniciar sesión
        </Button>
      </div>
    )

  const searching = query.trim().length > 0
  const noResults = searching ? `Ningún audio coincide con “${query.trim()}”.` : undefined
  const sounds = (mine.data ?? []).map(fromUserSound).filter((sound) => matchesSound(sound, query))

  const menu = (sound: SoundItem): MenuItem[] => [
    sound.published
      ? { label: 'Dejar de publicar', onSelect: () => void mine.setPublished(sound.id, false) }
      : { label: 'Publicar', onSelect: () => void mine.setPublished(sound.id, true) },
    { label: 'Eliminar', danger: true, onSelect: () => setDeleting(sound) }
  ]

  return (
    <>
      {mine.error ? (
        <div className={styles.problem}>
          <Status error>{mine.error}</Status>
          <Button onClick={mine.reload}>Reintentar</Button>
        </div>
      ) : !mine.data ? (
        <Status>Cargando tus audios…</Status>
      ) : (
        <>
          <SoundShelf
            title="Tus audios sin publicar"
            sounds={sounds.filter((sound) => !sound.published)}
            emptyText={noResults}
            menuItems={menu}
            {...shelfProps}
          />
          <SoundShelf
            title="Tus audios publicados"
            sounds={sounds.filter((sound) => sound.published)}
            emptyText={noResults}
            menuItems={menu}
            {...shelfProps}
          />
        </>
      )}

      {mine.actionError && <Status error>{mine.actionError}</Status>}

      <div className={styles.upload}>
        <DropZone
          text={mine.uploading ? 'Subiendo…' : 'Arrastra un audio para subirlo'}
          size="lg"
          label="Subir audios"
          onFiles={(files) =>
            void mine.upload(files.map((file) => window.engine.pathForFile(file)))
          }
          action={
            <Button
              variant="link"
              disabled={mine.uploading}
              onClick={() => void mine.chooseAndUpload()}
            >
              Elegir archivo
            </Button>
          }
        />
      </div>

      <Modal open={deleting !== null} onClose={() => setDeleting(null)} title="Eliminar audio">
        <p>¿Eliminar “{deleting?.title}” de tu cuenta? No se puede deshacer.</p>
        <div className={styles.dialogActions}>
          <Button onClick={() => setDeleting(null)}>Cancelar</Button>
          <Button
            variant="danger-outline"
            onClick={() => {
              if (deleting) void mine.remove(deleting.id)
              setDeleting(null)
            }}
          >
            Eliminar
          </Button>
        </div>
      </Modal>
    </>
  )
}
