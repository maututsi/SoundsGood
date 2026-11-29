import { Folder, Music4, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Modal } from '../components/ui/Modal'
import { useAppData } from '../data/app-data'
import { daysUntilPurge } from '../../../shared/projects'
import { formatDeletedDate, formatDuration } from '../lib/format'
import styles from './TrashPage.module.css'

/** A partir de cuántos días restantes se marca en rojo. */
const URGENT_DAYS = 5

const KIND_LABEL = { project: 'Proyecto', sound: 'Sonido' } as const

export function TrashPage({ now = new Date() }: { now?: Date }): React.JSX.Element {
  const { trash, trashRetentionDays, restoreFromTrash, deleteForever, emptyTrash } = useAppData()
  const [confirmingEmpty, setConfirmingEmpty] = useState(false)

  return (
    <>
      <PageHeader
        title="Papelera"
        subtitle={`Lo que borras se queda aquí durante ${trashRetentionDays} días. Puedes recuperarlo cuando quieras.`}
        actions={
          <Button
            variant="danger-outline"
            size="lg"
            icon={<Trash2 size={22} />}
            disabled={trash.length === 0}
            onClick={() => setConfirmingEmpty(true)}
          >
            Vaciar papelera
          </Button>
        }
      />

      <Card className={styles.card}>
        {trash.length === 0 ? (
          <p className={styles.empty}>La papelera está vacía.</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Nombre</th>
                <th scope="col">Borrado</th>
                <th scope="col">Se elimina en</th>
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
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
                            {KIND_LABEL[item.kind]} · {formatDuration(item.durationSeconds)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className={styles.muted}>{formatDeletedDate(item.deletedAt, now)}</td>
                    <td className={days <= URGENT_DAYS ? styles.urgent : styles.muted}>
                      {days === 1 ? '1 día' : `${days} días`}
                    </td>
                    <td>
                      <div className={styles.actions}>
                        <Button
                          aria-label={`Restaurar ${item.name}`}
                          onClick={() => restoreFromTrash(item.id)}
                        >
                          Restaurar
                        </Button>
                        <Button
                          variant="danger-link"
                          aria-label={`Eliminar ${item.name} para siempre`}
                          onClick={() => deleteForever(item.id)}
                        >
                          Eliminar para siempre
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
        title="¿Vaciar la papelera?"
        description={`Se eliminarán para siempre ${trash.length === 1 ? '1 elemento' : `${trash.length} elementos`}. Esto no se puede deshacer.`}
      >
        <div className={styles.confirmActions}>
          <Button onClick={() => setConfirmingEmpty(false)}>Cancelar</Button>
          <Button
            variant="danger-outline"
            onClick={() => {
              emptyTrash()
              setConfirmingEmpty(false)
            }}
          >
            Vaciar papelera
          </Button>
        </div>
      </Modal>
    </>
  )
}
