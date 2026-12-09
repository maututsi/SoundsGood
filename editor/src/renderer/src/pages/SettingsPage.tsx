import { useState } from 'react'
import { useSearchParams } from 'react-router'

import { AccountPanel } from '../components/account/AccountPanel'
import { PageHeader } from '../components/layout/PageHeader'
import { AudioSettings } from '../components/settings/AudioSettings'
import { GeneralSettings } from '../components/settings/GeneralSettings'
import { ShortcutsList } from '../components/settings/ShortcutsList'
import { Card } from '../components/ui/Card'
import { useT } from '../data/preferences'
import type { MessageKey } from '../i18n'
import styles from './SettingsPage.module.css'

type Section = 'general' | 'audio' | 'account' | 'shortcuts'

const SECTIONS: { value: Section; label: MessageKey }[] = [
  { value: 'general', label: 'settings.general' },
  { value: 'audio', label: 'settings.audio' },
  { value: 'account', label: 'settings.account' },
  { value: 'shortcuts', label: 'settings.shortcuts' }
]

export function SettingsPage(): React.JSX.Element {
  // ?seccion=mi-cuenta abre directo en Mi cuenta (p. ej. desde "Iniciar sesión" en Sonidos).
  const [params] = useSearchParams()
  const [section, setSection] = useState<Section>(
    params.get('seccion') === 'mi-cuenta' ? 'account' : 'general'
  )
  const t = useT()

  return (
    <>
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className={styles.layout}>
        <div
          role="tablist"
          aria-label={t('settings.sections')}
          aria-orientation="vertical"
          className={styles.sections}
        >
          {SECTIONS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              id={`tab-${item.value}`}
              aria-selected={item.value === section}
              aria-controls="settings-panel"
              className={[styles.section, item.value === section && styles.current]
                .filter(Boolean)
                .join(' ')}
              onClick={() => setSection(item.value)}
            >
              {t(item.label)}
            </button>
          ))}
        </div>

        <Card
          id="settings-panel"
          role="tabpanel"
          aria-labelledby={`tab-${section}`}
          className={styles.panel}
          padding="md"
        >
          {section === 'general' && <GeneralSettings />}
          {section === 'audio' && <AudioSettings />}
          {section === 'account' && <AccountPanel />}
          {section === 'shortcuts' && <ShortcutsList />}
        </Card>
      </div>
    </>
  )
}
