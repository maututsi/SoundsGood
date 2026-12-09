import { Fragment } from 'react'

import { useT } from '../../data/preferences'
import type { Translate } from '../../i18n'
import { SHORTCUTS, type ShortcutKey } from '../../lib/shortcuts'
import styles from './Settings.module.css'

function keyLabel(key: ShortcutKey, t: Translate): string {
  if (key === 'ctrl') return t('keys.ctrl')
  if (key === 'shift') return t('keys.shift')
  if (key === 'space') return t('keys.space')
  if (key === 'esc') return t('keys.esc')
  return key
}

/** Configuración → Atajos del teclado: la misma tabla que usa el editor. */
export function ShortcutsList(): React.JSX.Element {
  const t = useT()
  return (
    <>
      <p className={styles.soon}>{t('shortcuts.intro')}</p>
      <dl className={styles.shortcuts}>
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.id} className={styles.row} data-testid={`shortcut-${shortcut.id}`}>
            <dt>{t(shortcut.description)}</dt>
            <dd className={styles.combos}>
              {shortcut.combos.map((combo, index) => (
                <Fragment key={combo.join('+')}>
                  {index > 0 && <span className={styles.description}>{t('shortcuts.or')}</span>}
                  <span className={styles.combo}>
                    {combo.map((key) => (
                      <kbd key={key} className={styles.key}>
                        {keyLabel(key, t)}
                      </kbd>
                    ))}
                  </span>
                </Fragment>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}
