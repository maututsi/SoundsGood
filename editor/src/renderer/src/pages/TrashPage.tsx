import { Folder, Music4, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'
import { useAppData } from '../data/app-data'
import { useT } from '../data/preferences'
import { daysUntilPurge } from '../../../shared/projects'
import { formatDeletedDate, formatDuration } from '../lib/format'
import styles from './TrashPage.module.css'

/** A partir de cuántos días restantes se marca en rojo. */
const URGENT_DAYS = 5

const KIND_LABEL = { project: 'trash.project', sound: 'trash.sound' } as const

export function TrashPage({ now = new Date() }: { now?: Date }): React.JSX.Element {
  const { trash, trashRetentionDays, restoreFromTrash, deleteForever, emptyTrash } = useAppData()
  const [confirmingEmpty, setConfirmingEmpty] = useState(false)
  const t = useT()

  return (
    <>
      <PageHeader
        title={t('trash.title')}
        subtitle={t('trash.subtitle', { days: trashRetentionDays })}
        actions={
          <Button
            variant="danger-outline"
            size="lg"
            icon={<Trash2 size={22} />}
            disabled={trash.length === 0}
            onClick={() => setConfirmingEmpty(true)}
          >
            {t('trash.empty')}
          </Button>
        }
      />

      <Card className={styles.card}>
        {trash.length === 0 ? (
          <p className={styles.empty}>{t('trash.isEmpty')}</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t('trash.name')}</th>
                <th scope="col">{t('trash.deleted')}</th>
                <th scope="col">{t('trash.purgedIn')}</th>
                <th scope="col">
                  <span className="visually-hidden">{t('trash.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {trash.map((item) => {
                const days = daysUntilPurge(item.deletedAt, trashRetentionDays, now)
                const Icon = item.kind === 'project' ? Folder : Music4
                return (
                  <tr key={item.id}>
                    <td>
                      <div className={styles.name}>
                        <Icon size={34} strokeWidth={1.4} aria-hidden="true" />
                        <div>
                          <p>{item.name}</p>
                          <p className={styles.meta}>
                            {t(KIND_LABEL[item.kind])} · {formatDuration(item.durationSeconds)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className={styles.muted}>{formatDeletedDate(item.deletedAt, now, t)}</td>
                    <td className={days <= URGENT_DAYS ? styles.urgent : styles.muted}>
                      {t('trash.days', { count: days })}
                    </td>
                    <td>
                      <div className={styles.actions}>
                        <Button
                          aria-label={t('trash.restoreItem', { name: item.name })}
                          onClick={() => restoreFromTrash(item.id)}
                        >
                          {t('trash.restore')}
                        </Button>
                        <Button
                          variant="danger-link"
                          aria-label={t('trash.deleteItem', { name: item.name })}
                          onClick={() => deleteForever(item.id)}
                        >
                          {t('trash.deleteForever')}
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Modal
        open={confirmingEmpty}
        onClose={() => setConfirmingEmpty(false)}
        title={t('trash.confirmTitle')}
        description={t('trash.confirmText', { count: trash.length })}
      >
        <div className={styles.confirmActions}>
          <Button onClick={() => setConfirmingEmpty(false)}>{t('common.cancel')}</Button>
          <Button
            variant="danger-outline"
            onClick={() => {
              emptyTrash()
              setConfirmingEmpty(false)
            }}
          >
            {t('trash.empty')}
          </Button>
        </div>
      </Modal>
    </>
  )
}
