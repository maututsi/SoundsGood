import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createProjectsService, type ProjectsService } from './projects-service'

const DAY = 24 * 60 * 60 * 1000

let root: string
let clock: Date
let ids: number
let service: ProjectsService

beforeEach(async () => {
  root = join(await mkdtemp(join(tmpdir(), 'soundsgood-')), 'SoundsGood')
  clock = new Date(2026, 8, 9, 12, 0, 0)
  ids = 0
  service = createProjectsService({
    root: () => root,
    now: () => clock,
    createId: () => `id-${++ids}`
  })
})

afterEach(async () => {
  await rm(join(root, '..'), { recursive: true, force: true })
})

const advance = (ms: number): void => {
  clock = new Date(clock.getTime() + ms)
}
const folders = async (dir = root): Promise<string[]> => (await readdir(dir)).sort()

describe('proyectos', () => {
  it('sin carpeta de guardado no hay proyectos', async () => {
    expect(await service.list()).toEqual([])
    expect(await service.listTrash()).toEqual([])
  })

  it('create arma la carpeta con meta.json y audio/, con nombres por defecto sin repetir', async () => {
    const first = await service.create()
    const second = await service.create()

    expect(first).toMatchObject({
      formatVersion: 1,
      id: 'id-1',
      name: 'Proyecto sin título',
      favorite: false,
      durationSeconds: 0,
      createdAt: clock.toISOString(),
      modifiedAt: clock.toISOString()
    })
    expect(second.name).toBe('Proyecto sin título 2')
    expect(await folders()).toEqual(['Proyecto sin título 2.sgproj', 'Proyecto sin título.sgproj'])
    expect(existsSync(join(root, 'Proyecto sin título.sgproj', 'audio'))).toBe(true)

    const meta = JSON.parse(
      await readFile(join(root, 'Proyecto sin título.sgproj', 'meta.json'), 'utf8')
    )
    expect(meta).toEqual(first)
  })

  it('list ordena del más reciente al más viejo', async () => {
    const a = await service.create()
    advance(DAY)
    const b = await service.create()
    advance(DAY)
    await service.rename(a.id, 'Editado al final')

    expect((await service.list()).map((project) => project.name)).toEqual([
      'Editado al final',
      b.name
    ])
  })

  it('rename cambia el nombre, la fecha y la carpeta', async () => {
    const project = await service.create()
    advance(60_000)
    const renamed = await service.rename(project.id, '  Episodio   1 ')

    expect(renamed.name).toBe('Episodio 1')
    expect(renamed.modifiedAt).toBe(clock.toISOString())
    expect(await folders()).toEqual(['Episodio 1.sgproj'])
    expect((await service.list())[0]).toEqual(renamed)
  })

  it('rename usa un nombre de carpeta válido y no pisa carpetas existentes', async () => {
    const a = await service.create()
    const b = await service.create()

    await service.rename(a.id, 'Entrevista: parte 1/2?')
    await service.rename(b.id, 'Entrevista parte 12')

    expect(await folders()).toEqual([
      'Entrevista parte 12 (2).sgproj',
      'Entrevista parte 12.sgproj'
    ])
    expect((await service.list()).map((project) => project.name).sort()).toEqual([
      'Entrevista parte 12',
      'Entrevista: parte 1/2?'
    ])
  })

  it('rename rechaza nombres vacíos o demasiado largos', async () => {
    const project = await service.create()

    await expect(service.rename(project.id, '   ')).rejects.toThrow('no puede quedar vacío')
    await expect(service.rename(project.id, 'x'.repeat(121))).rejects.toThrow('120 caracteres')
  })

  it('setFavorite se guarda en disco sin cambiar la fecha de modificación', async () => {
    const project = await service.create()
    advance(DAY)
    await service.setFavorite(project.id, true)

    const [stored] = await service.list()
    expect(stored.favorite).toBe(true)
    expect(stored.modifiedAt).toBe(project.modifiedAt)
  })

  it('folderOf da la carpeta actual aunque el proyecto se haya renombrado', async () => {
    const project = await service.create()
    expect(await service.folderOf(project.id)).toBe(join(root, 'Proyecto sin título.sgproj'))

    await service.rename(project.id, 'Entrevista')
    expect(await service.folderOf(project.id)).toBe(join(root, 'Entrevista.sgproj'))
  })

  it('updateDuration guarda la duración y la fecha de modificación', async () => {
    const project = await service.create()
    advance(60_000)

    const updated = await service.updateDuration(project.id, 125.5)

    expect(updated.durationSeconds).toBe(125.5)
    expect(updated.modifiedAt).toBe(clock.toISOString())
    expect((await service.list())[0]).toEqual(updated)
    await expect(service.updateDuration(project.id, -1)).rejects.toThrow('no es válida')
  })

  it('updateSummary guarda duración y picos de la miniatura sin cambiar la fecha', async () => {
    const project = await service.create()
    advance(60_000)

    const updated = await service.updateSummary(project.id, {
      durationSeconds: 3,
      peaks: [0, 0.12345, 1.5, -2]
    })

    expect(updated.durationSeconds).toBe(3)
    // Redondeados y dentro de 0 – 1.
    expect(updated.peaks).toEqual([0, 0.123, 1, 0])
    expect(updated.modifiedAt).toBe(project.modifiedAt)
    expect((await service.list())[0].peaks).toEqual([0, 0.123, 1, 0])
  })

  it('peaks dañados en meta.json se ignoran sin perder el proyecto', async () => {
    const project = await service.create()
    const metaPath = join(root, 'Proyecto sin título.sgproj', 'meta.json')
    const meta = JSON.parse(await readFile(metaPath, 'utf8'))
    await writeFile(metaPath, JSON.stringify({ ...meta, peaks: ['a', 2] }))

    const [listed] = await service.list()
    expect(listed.id).toBe(project.id)
    expect(listed.peaks).toBeUndefined()
  })

  it('un id desconocido da un error claro', async () => {
    await expect(service.setFavorite('no-existe', true)).rejects.toThrow(
      'No se encontró el proyecto'
    )
  })

  it('ignora carpetas sin .sgproj y meta.json dañados', async () => {
    await service.create()
    await mkdir(join(root, 'Otra carpeta'))
    await mkdir(join(root, 'Roto.sgproj'))
    await writeFile(join(root, 'Roto.sgproj', 'meta.json'), '{ esto no es json')
    await mkdir(join(root, 'Incompleto.sgproj'))
    await writeFile(join(root, 'Incompleto.sgproj', 'meta.json'), '{"formatVersion": 1}')

    expect((await service.list()).map((project) => project.name)).toEqual(['Proyecto sin título'])
  })
})

describe('papelera', () => {
  it('moveToTrash lo saca de la lista y lo mueve a .trash/ con la fecha', async () => {
    const project = await service.create()
    advance(DAY)
    await service.moveToTrash(project.id)

    expect(await service.list()).toEqual([])
    expect(await service.listTrash()).toEqual([
      {
        id: project.id,
        name: project.name,
        kind: 'project',
        durationSeconds: 0,
        deletedAt: clock.toISOString()
      }
    ])
    expect(await folders(join(root, '.trash'))).toEqual(['Proyecto sin título.sgproj'])
  })

  it('dos proyectos con el mismo nombre de carpeta pueden estar en la papelera', async () => {
    const a = await service.create()
    await service.moveToTrash(a.id)
    const b = await service.create()
    await service.moveToTrash(b.id)

    expect(await folders(join(root, '.trash'))).toEqual([
      'Proyecto sin título (2).sgproj',
      'Proyecto sin título.sgproj'
    ])
    expect(await service.listTrash()).toHaveLength(2)
  })

  it('restore lo regresa sin trashedAt y sin pisar otro proyecto con el mismo nombre', async () => {
    const a = await service.create()
    await service.moveToTrash(a.id)
    await service.create() // ocupa "Proyecto sin título.sgproj"

    const restored = await service.restore(a.id)

    expect(restored.trashedAt).toBeUndefined()
    expect(await service.listTrash()).toEqual([])
    expect(await folders()).toEqual([
      '.trash',
      'Proyecto sin título (2).sgproj',
      'Proyecto sin título.sgproj'
    ])
    expect((await service.list()).map((project) => project.id).sort()).toEqual(['id-1', 'id-2'])
  })

  it('deleteForever borra solo ese proyecto', async () => {
    const a = await service.create()
    const b = await service.create()
    await service.moveToTrash(a.id)
    await service.moveToTrash(b.id)

    await service.deleteForever(a.id)

    expect((await service.listTrash()).map((entry) => entry.id)).toEqual([b.id])
  })

  it('deleteForever no toca proyectos que no están en la papelera', async () => {
    const project = await service.create()
    await expect(service.deleteForever(project.id)).rejects.toThrow('No se encontró el proyecto')
    expect(await service.list()).toHaveLength(1)
  })

  it('emptyTrash borra todo lo de la papelera y nada más', async () => {
    const a = await service.create()
    await service.create()
    await service.moveToTrash(a.id)

    await service.emptyTrash()

    expect(await service.listTrash()).toEqual([])
    expect(await service.list()).toHaveLength(1)
  })

  it('purgeExpired borra lo que cumplió 30 días y conserva lo demás', async () => {
    const old = await service.create()
    const recent = await service.create()
    await service.moveToTrash(old.id)
    advance(2 * DAY)
    await service.moveToTrash(recent.id)

    advance(27 * DAY) // old: 29 días, recent: 27 días
    expect(await service.purgeExpired()).toBe(0)

    advance(DAY) // old: 30 días
    expect(await service.purgeExpired()).toBe(1)
    expect((await service.listTrash()).map((entry) => entry.id)).toEqual([recent.id])
  })

  it('la carpeta de guardado se lee en cada operación', async () => {
    await service.create()
    const first = root
    root = join(first, '..', 'Otra')

    expect(await service.list()).toEqual([])
    await service.create()
    expect(await service.list()).toHaveLength(1)
    expect(existsSync(join(first, 'Proyecto sin título.sgproj'))).toBe(true)
  })
})
