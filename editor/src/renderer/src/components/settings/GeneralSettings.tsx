import { useAppData } from '../../data/app-data'
import { useT } from '../../data/preferences'
import type { Appearance } from '../../data/types'
import { LANGUAGE_NAMES, type Language, type MessageKey } from '../../i18n'
import { Button } from '../ui/Button'
import { SegmentedControl } from '../ui/SegmentedControl'
import { Select } from '../ui/Select'
import { Toggle } from '../ui/Toggle'
import { SettingsRow } from './SettingsRow'

const APPEARANCES: { value: Appearance; label: MessageKey }[] = [
  { value: 'light', label: 'settings.light' },
  { value: 'dark', label: 'settings.dark' },
  { value: 'auto', label: 'settings.auto' }
]

const LANGUAGE_OPTIONS = (Object.keys(LANGUAGE_NAMES) as Language[]).map((value) => ({
  value,
  label: LANGUAGE_NAMES[value]
}))

/** Configuración → General. */
export function GeneralSettings(): React.JSX.Element {
  const { settings, saveFolderLabel, updateSettings, chooseSaveFolder } = useAppData()
  const t = useT()

  return (
    <>
      <SettingsRow title={t('settings.language')} description={t('settings.languageHint')}>
        <Select
          label={t('settings.language')}
          value={settings.language}
          onChange={(language) => updateSettings({ language })}
          options={LANGUAGE_OPTIONS}
        />
      </SettingsRow>
      <SettingsRow title={t('settings.appearance')} description={t('settings.appearanceHint')}>
        <SegmentedControl
          label={t('settings.appearance')}
          variant="inset"
          options={APPEARANCES.map((option) => ({ ...option, label: t(option.label) }))}
          value={settings.appearance}
          onChange={(appearance) => updateSettings({ appearance })}
        />
      </SettingsRow>
      <SettingsRow title={t('settings.saveFolder')} description={saveFolderLabel}>
        <Button size="sm" onClick={() => void chooseSaveFolder()}>
          {t('common.change')}
        </Button>
      </SettingsRow>
      <SettingsRow title={t('settings.autosave')} description={t('settings.autosaveHint')}>
        <Toggle
          label={t('settings.autosave')}
          checked={settings.autosave}
          onChange={(autosave) => updateSettings({ autosave })}
        />
      </SettingsRow>
      <SettingsRow title={t('settings.tooltips')} description={t('settings.tooltipsHint')}>
        <Toggle
          label={t('settings.tooltips')}
          checked={settings.tooltips}
          onChange={(tooltips) => updateSettings({ tooltips })}
        />
      </SettingsRow>
    </>
  )
}
