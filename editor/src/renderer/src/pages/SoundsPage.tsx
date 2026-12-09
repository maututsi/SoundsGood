import { Headphones, LibraryBig } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { PageHeader } from '../components/layout/PageHeader'
import { SoundShelf } from '../components/sounds/SoundShelf'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { DropZone } from '../components/ui/DropZone'
import { Modal } from '../components/ui/Modal'
import { SearchInput } from '../components/ui/SearchInput'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import type { MenuItem } from '../components/ui/Menu'
import { useAccount } from '../data/account'
import { useT } from '../data/preferences'
import type { Translate } from '../i18n'
import {
  fromUserSound,
  useLibrary,
  useLibrarySearch,
  useMySounds,
  type SoundItem
} from '../data/sounds'
import { usePreview } from '../engine/usePreview'
import { ACCOUNT_SECTION_PATH } from '../lib/routes'
import styles from './SoundsPage.module.css'

type Source = 'library' | 'mine'

const SOURCES = [
  {
    value: 'library' as const,
    label: 'sounds.library' as const,
    icon: <LibraryBig size={20} strokeWidth={1.75} />
  },
  {
    value: 'mine' as const,
    label: 'sounds.mine' as const,
    icon: <Headphones size={20} strokeWidth={1.75} />
  }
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
  const t = useT()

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
      <PageHeader title={t('sounds.title')} subtitle={t('sounds.subtitle')} />

      <Card className={styles.card}>
        {source === 'library' && <h2 className={styles.heading}>{t('sounds.explore')}</h2>}

        <div className={styles.toolbar}>
          <SearchInput
            className={styles.search}
            value={query}
            onChange={setQuery}
            placeholder={t('sounds.search')}
          />
          <SegmentedControl
            label={t('sounds.source')}
            options={SOURCES.map((option) => ({ ...option, label: t(option.label) }))}
            value={source}
            onChange={setSource}
          />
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
function libraryMenu(sound: SoundItem, t: Translate): MenuItem[] {
  return sound.sourceUrl
    ? [{ label: t('sounds.freesound'), onSelect: () => window.open(sound.sourceUrl, '_blank') }]
    : []
}

/** La Biblioteca: categorías de Freesound o, si hay texto, la búsqueda. */
function Library({
  query,
  shelfProps
}: {
  query: string
  shelfProps: ShelfProps
}): React.JSX.Element {
  const library = useLibrary()
  const t = useT()
  const menuItems = (sound: SoundItem): MenuItem[] => libraryMenu(sound, t)
  const search = useLibrarySearch(query)
  const text = query.trim()

  if (text) {
    if (search.error) return <Status error>{search.error}</Status>
    if (search.pending || !search.data) return <Status>{t('sounds.searching')}</Status>
    return (
      <SoundShelf
        key={text}
        title={t('sounds.results')}
        sounds={search.data}
        emptyText={t('sounds.noMatch', { query: text })}
        menuItems={menuItems}
        {...shelfProps}
      />
    )
  }

  if (library.error)
    return (
      <div className={styles.problem}>
        <Status error>{library.error}</Status>
        <Button onClick={library.reload}>{t('common.retry')}</Button>
      </div>
    )
  if (!library.data) return <Status>{t('sounds.loadingLibrary')}</Status>
  return (
    <>
      {library.data.map((category) => (
        <SoundShelf
          key={category.id}
          title={category.title}
          sounds={category.sounds}
          menuItems={menuItems}
          {...shelfProps}
        />
      ))}
      <p className={styles.credit}>{t('sounds.credit')}</p>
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
  const t = useT()

  if (status === 'loading') return <Status>{t('common.loading')}</Status>
  if (!account)
    return (
      <div className={styles.problem}>
        <p className={styles.status}>{t('account.signInIntro')}</p>
        <Button variant="primary" onClick={() => navigate(ACCOUNT_SECTION_PATH)}>
          {t('nav.signIn')}
        </Button>
      </div>
    )

  const searching = query.trim().length > 0
  const noResults = searching ? t('sounds.noMatch', { query: query.trim() }) : undefined
  const sounds = (mine.data ?? []).map(fromUserSound).filter((sound) => matchesSound(sound, query))

  const menu = (sound: SoundItem): MenuItem[] => [
    sound.published
      ? { label: t('sounds.unpublish'), onSelect: () => void mine.setPublished(sound.id, false) }
      : { label: t('sounds.publish'), onSelect: () => void mine.setPublished(sound.id, true) },
    { label: t('sounds.delete'), danger: true, onSelect: () => setDeleting(sound) }
  ]

  return (
    <>
      {mine.error ? (
        <div className={styles.problem}>
          <Status error>{mine.error}</Status>
          <Button onClick={mine.reload}>{t('common.retry')}</Button>
        </div>
      ) : !mine.data ? (
        <Status>{t('sounds.loadingMine')}</Status>
      ) : (
        <>
          <SoundShelf
            title={t('sounds.unpublished')}
            sounds={sounds.filter((sound) => !sound.published)}
            emptyText={noResults}
            menuItems={menu}
            {...shelfProps}
          />
          <SoundShelf
            title={t('sounds.published')}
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
          text={mine.uploading ? t('sounds.uploading') : t('sounds.dropToUpload')}
          size="lg"
          label={t('sounds.upload')}
          onFiles={(files) =>
            void mine.upload(files.map((file) => window.engine.pathForFile(file)))
          }
          action={
            <Button
              variant="link"
              disabled={mine.uploading}
              onClick={() => void mine.chooseAndUpload()}
            >
              {t('sounds.chooseFile')}
            </Button>
          }
        />
      </div>

      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={t('sounds.deleteTitle')}
      >
        <p>{t('sounds.deleteText', { title: deleting?.title ?? '' })}</p>
        <div className={styles.dialogActions}>
          <Button onClick={() => setDeleting(null)}>{t('common.cancel')}</Button>
          <Button
            variant="danger-outline"
            onClick={() => {
              if (deleting) void mine.remove(deleting.id)
              setDeleting(null)
            }}
          >
            {t('sounds.delete')}
          </Button>
        </div>
      </Modal>
    </>
  )
}
