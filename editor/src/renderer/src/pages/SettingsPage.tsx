import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'

import { AccountPanel } from '../components/account/AccountPanel'

import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { SegmentedControl } from '../components/ui/SegmentedControl'
import { Select } from '../components/ui/Select'
import { Toggle } from '../components/ui/Toggle'
import { useAppData } from '../data/app-data'
import { useEngineStatus } from '../data/engine-status'
import type { Appearance } from '../data/types'
import styles from './SettingsPage.module.css'

type Section = 'general' | 'audio' | 'account' | 'shortcuts'

const SECTIONS: { value: Section; label: string }[] = [
  { value: 'general', label: 'General' },
  { value: 'audio', label: 'Audio y micrófono' },
  { value: 'account', label: 'Mi cuenta' },
  { value: 'shortcuts', label: 'Atajos del teclado' }
]

const APPEARANCES: { value: Appearance; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'auto', label: 'Automático' }
]

function Row({
  title,
  description,
  children
}: {
  title: string
  description: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className={styles.row}>
      <div>
        <p>{title}</p>
        <p className={styles.description}>{description}</p>
      </div>
      <div className={styles.control}>{children}</div>
    </div>
  )
}

function GeneralSettings(): React.JSX.Element {
  const { settings, saveFolderLabel, updateSettings, chooseSaveFolder } = useAppData()

  return (
    <>
      <Row title="Idioma" description="El idioma de los menús y los consejos.">
        <Select
          label="Idioma"
          value={settings.language}
          onChange={(language) => updateSettings({ language })}
          options={[{ value: 'es-MX', label: 'Español (México)' }]}
        />
      </Row>
      <Row title="Apariencia" description="Automático sigue la configuración del dispositivo.">
        <SegmentedControl
          label="Apariencia"
          variant="inset"
          options={APPEARANCES}
          value={settings.appearance}
          onChange={(appearance) => updateSettings({ appearance })}
        />
      </Row>
      <Row title="Carpeta de guardado" description={saveFolderLabel}>
        <Button size="sm" onClick={() => void chooseSaveFolder()}>
          Cambiar
        </Button>
      </Row>
      <Row
        title="Guardar los proyectos automáticamente"
        description="Guarda tus proyectos cada pocos segundos."
      >
        <Toggle
          label="Guardar los proyectos automáticamente"
          checked={settings.autosave}
          onChange={(autosave) => updateSettings({ autosave })}
        />
      </Row>
      <Row
        title="Consejos al pasar el cursor"
        description="Explica cada herramienta con palabras sencillas."
      >
        <Toggle
          label="Consejos al pasar el cursor"
          checked={settings.tooltips}
          onChange={(tooltips) => updateSettings({ tooltips })}
        />
      </Row>
    </>
  )
}

function AudioSettings(): React.JSX.Element {
  const engine = useEngineStatus()

  return (
    <>
      <Row
        title="Motor de audio"
        description="El componente que graba, reproduce y exporta tus audios."
      >
        {engine === null && <span className={styles.description}>Cargando…</span>}
        {engine?.available === true && (
          <span data-testid="engine-status">
            {engine.version.engine} · {engine.version.juce}
          </span>
        )}
        {engine?.available === false && <span className={styles.error}>No disponible</span>}
      </Row>
      <p className={styles.soon}>La elección de micrófono y bocinas estará disponible pronto.</p>
    </>
  )
}

function ComingSoon({ text }: { text: string }): React.JSX.Element {
  return <p className={styles.soon}>{text}</p>
}

export function SettingsPage(): React.JSX.Element {
  // ?seccion=mi-cuenta abre directo en Mi cuenta (p. ej. desde "Iniciar sesión" en Sonidos).
  const [params] = useSearchParams()
  const [section, setSection] = useState<Section>(
    params.get('seccion') === 'mi-cuenta' ? 'account' : 'general'
  )

  return (
    <>
      <PageHeader title="Cuenta y configuración" subtitle="Los cambios se guardan solos" />

      <div className={styles.layout}>
        <div
          role="tablist"
          aria-label="Secciones"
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
              {item.label}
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
          {section === 'shortcuts' && (
            <ComingSoon text="Aquí verás los atajos del teclado para editar más rápido." />
          )}
        </Card>
      </div>
    </>
  )
}
