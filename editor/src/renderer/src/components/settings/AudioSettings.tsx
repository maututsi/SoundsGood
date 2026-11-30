import { useCallback, useEffect, useState } from 'react'

import type { AudioDevices } from '../../../../shared/engine'
import { useAppData } from '../../data/app-data'
import { errorMessage } from '../../data/backend'
import { useEngineStatus } from '../../data/engine-status'
import { useT } from '../../data/preferences'
import type { Translate } from '../../i18n'
import { Button } from '../ui/Button'
import { Select } from '../ui/Select'
import styles from './Settings.module.css'
import { SettingsRow } from './SettingsRow'

type DeviceKind = 'output' | 'input'

function deviceOptions(
  names: string[],
  defaultName: string,
  t: Translate
): { value: string; label: string }[] {
  return [
    {
      value: '',
      label: defaultName ? t('audio.defaultNamed', { name: defaultName }) : t('audio.default')
    },
    ...names.map((name) => ({ value: name, label: name }))
  ]
}

/** Configuración → Audio y micrófono: el motor, la salida y el micrófono. */
export function AudioSettings(): React.JSX.Element {
  const engine = useEngineStatus()
  const { settings, updateSettings } = useAppData()
  const [devices, setDevices] = useState<AudioDevices | null>(null)
  const [error, setError] = useState<string | null>(null)
  const available = engine?.available === true
  const t = useT()

  const load = useCallback(() => {
    window.engine.listDevices().then(setDevices, (cause) => setError(errorMessage(cause)))
  }, [])

  useEffect(() => {
    if (available) load()
  }, [available, load])

  async function choose(kind: DeviceKind, name: string): Promise<void> {
    setError(null)
    try {
      if (kind === 'output') await window.engine.setOutputDevice(name)
      else await window.engine.setInputDevice(name)
      setDevices((current) => current && { ...current, [kind]: name })
      updateSettings(kind === 'output' ? { outputDevice: name } : { inputDevice: name })
    } catch (cause) {
      setError(errorMessage(cause))
      load()
    }
  }

  /** Aviso si lo guardado ya no está conectado (el motor usa el predeterminado). */
  function missing(saved: string, names: string[]): string | null {
    return saved !== '' && !names.includes(saved) ? t('audio.disconnected', { name: saved }) : null
  }

  return (
    <>
      <SettingsRow title={t('audio.engine')} description={t('audio.engineHint')}>
        {engine === null && <span className={styles.description}>{t('common.loading')}</span>}
        {engine?.available === true && (
          <span data-testid="engine-status">
            {engine.version.engine} · {engine.version.juce}
          </span>
        )}
        {engine?.available === false && (
          <span className={styles.error}>{t('audio.unavailable')}</span>
        )}
      </SettingsRow>

      {available && devices && (
        <>
          <SettingsRow
            title={t('audio.output')}
            description={
              missing(settings.outputDevice, devices.outputs) ??
              (devices.outputs.length === 0 ? t('audio.noOutputs') : t('audio.outputHint'))
            }
          >
            <Select
              label={t('audio.output')}
              value={devices.output}
              disabled={devices.outputs.length === 0}
              options={deviceOptions(devices.outputs, devices.defaultOutput, t)}
              onChange={(name) => void choose('output', name)}
            />
          </SettingsRow>
          <SettingsRow
            title={t('audio.input')}
            description={
              missing(settings.inputDevice, devices.inputs) ??
              (devices.inputs.length === 0 ? t('audio.noInputs') : t('audio.inputHint'))
            }
          >
            <Select
              label={t('audio.input')}
              value={devices.input}
              disabled={devices.inputs.length === 0}
              options={deviceOptions(devices.inputs, devices.defaultInput, t)}
              onChange={(name) => void choose('input', name)}
            />
          </SettingsRow>
          <SettingsRow title={t('audio.rescan')} description={t('audio.rescanHint')}>
            <Button
              size="sm"
              onClick={() => {
                setError(null)
                load()
              }}
            >
              {t('audio.rescanButton')}
            </Button>
          </SettingsRow>
        </>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </>
  )
}
