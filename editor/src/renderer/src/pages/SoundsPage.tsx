import { Headphones, LibraryBig } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '../components/layout/PageHeader'
import { SoundShelf } from '../components/sounds/SoundShelf'
import { Card } from '../components/ui/Card'
import { DropZone } from '../components/ui/DropZone'
import { SearchInput } from '../components/ui/SearchInput'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { useAppData } from '../data/app-data'
import type { Sound } from '../data/types'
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

function matchesSound(sound: Sound, query: string): boolean {
  const normalized = query.trim().toLocaleLowerCase('es-MX')
  if (!normalized) return true
  return [sound.title, sound.author ?? ''].some((text) =>
    text.toLocaleLowerCase('es-MX').includes(normalized)
  )
}

export function SoundsPage(): React.JSX.Element {
  const { library, userSounds } = useAppData()
  const [source, setSource] = useState<Source>('library')
  const [query, setQuery] = useState('')

  const filter = (sounds: Sound[]): Sound[] => sounds.filter((sound) => matchesSound(sound, query))
  const searching = query.trim().length > 0
  const noResults = searching ? `Ningún audio coincide con “${query.trim()}”.` : undefined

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

        {source === 'library' ? (
          library.map((category) => (
            <SoundShelf
              key={category.id}
              title={category.title}
              sounds={filter(category.sounds)}
              emptyText={noResults}
            />
          ))
        ) : (
          <>
            <SoundShelf
              title="Tus audios sin publicar"
              sounds={filter(userSounds.unpublished)}
              emptyText={noResults}
            />
            <SoundShelf
              title="Tus audios publicados"
              sounds={filter(userSounds.published)}
              emptyText={noResults}
            />
            <div className={styles.upload}>
              <DropZone text="Arrastra un audio para subirlo" size="lg" />
            </div>
          </>
        )}
      </Card>
    </>
  )
}
