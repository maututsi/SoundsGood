import { describe, expect, it, vi } from 'vitest'

import type { EngineProjectState } from '../../shared/engine'
import { createEngineController } from './engine-controller'
import type { EngineAddon } from './engine-service'

function state(length: number, tracks = 1): EngineProjectState {
  return {
    canUndo: false,
    canRedo: false,
    dirty: false,
    missingFiles: [],
    id: 'p1',
    sampleRate: 48000,
    length,
    sources: [],
    tracks: Array.from({ length: tracks }, (_, i) => ({
      id: `t${i}`,
      name: `pista ${i}`,
      muted: false,
      clips: []
    }))
  }
}

function setup(): {
  addon: EngineAddon
  projects: {
    folderOf: ReturnType<typeof vi.fn>
    updateDuration: ReturnType<typeof vi.fn>
    updateSummary: ReturnType<typeof vi.fn>
  }
  chooseAudioFiles: ReturnType<typeof vi.fn>
  controller: ReturnType<typeof createEngineController>
} {
  let imported = 0
  const addon = {
    openProject: vi.fn(() => state(0, imported)),
    importFile: vi.fn(async () => {
      imported++
      return state(96000 * imported, imported)
    }),
    setActiveProject: vi.fn(() => ({
      projectId: 'p1',
      playing: false,
      position: 0,
      length: 0,
      sampleRate: 48000
    })),
    getPeaks: vi.fn(async () => new Float32Array(4))
  } as unknown as EngineAddon
  const projects = {
    folderOf: vi.fn(async () => 'C:/Docs/SoundsGood/Demo.sgproj'),
    updateDuration: vi.fn(async () => undefined),
    updateSummary: vi.fn(async () => undefined)
  }
  const chooseAudioFiles = vi.fn(async () => [] as string[])
  const controller = createEngineController({
    addon: () => addon,
    projects,
    chooseAudioFiles,
    exportPath: vi.fn(
      async (folder: string, name: string, format: string) => `${folder}/${name}.${format}`
    )
  })
  return { addon, projects, chooseAudioFiles, controller }
}

describe('engine controller', () => {
  it('abre el proyecto en su carpeta', async () => {
    const { addon, controller } = setup()

    await controller.openProject('p1')
    expect(addon.openProject).toHaveBeenCalledWith('p1', 'C:/Docs/SoundsGood/Demo.sgproj')
  })

  it('importar abre el proyecto si hace falta y guarda la duración en segundos', async () => {
    const { addon, projects, controller } = setup()

    const result = await controller.importFile('p1', 'C:/audio/voz.wav')

    expect(addon.openProject).toHaveBeenCalled()
    expect(addon.importFile).toHaveBeenCalledWith('p1', 'C:/audio/voz.wav')
    expect(projects.updateDuration).toHaveBeenCalledWith('p1', 2)
    expect(result.tracks).toHaveLength(1)
  })

  it('si importar falla no toca la duración', async () => {
    const { addon, projects, controller } = setup()
    vi.mocked(addon.importFile).mockRejectedValueOnce(new Error('No se pudo abrir notas.txt'))

    await expect(controller.importFile('p1', 'C:/notas.txt')).rejects.toThrow('No se pudo abrir')
    expect(projects.updateDuration).not.toHaveBeenCalled()
  })

  it('elegir varios archivos los importa en orden y regresa el último estado', async () => {
    const { addon, chooseAudioFiles, controller } = setup()
    chooseAudioFiles.mockResolvedValueOnce(['C:/a.wav', 'C:/b.wav'])

    const result = await controller.chooseAndImport('p1')

    expect(vi.mocked(addon.importFile).mock.calls.map((call) => call[1])).toEqual([
      'C:/a.wav',
      'C:/b.wav'
    ])
    expect(result?.tracks).toHaveLength(2)
  })

  it('cancelar el diálogo no importa nada', async () => {
    const { addon, controller } = setup()

    expect(await controller.chooseAndImport('p1')).toBeNull()
    expect(addon.importFile).not.toHaveBeenCalled()
  })

  it('activar un proyecto lo abre primero', async () => {
    const { addon, controller } = setup()

    await controller.setActiveProject('p1')
    expect(addon.openProject).toHaveBeenCalledBefore(vi.mocked(addon.setActiveProject))
  })
})

it('edición, undo y redo actualizan la duración y devuelven el estado del motor', async () => {
  const { addon, projects, controller } = setup()
  const edited = { ...state(48000), canUndo: true }
  addon.execute = vi.fn(() => edited)
  addon.undo = vi.fn(() => state(96000))
  addon.redo = vi.fn(() => edited)
  const command = { type: 'remove_clip' as const, clipId: 'c1' }
  expect(await controller.execute('p1', command)).toEqual(edited)
  expect(addon.execute).toHaveBeenCalledWith('p1', command)
  expect(projects.updateDuration).toHaveBeenLastCalledWith('p1', 1)
  await controller.undo('p1')
  expect(projects.updateDuration).toHaveBeenLastCalledWith('p1', 2)
  await controller.redo('p1')
  expect(projects.updateDuration).toHaveBeenLastCalledWith('p1', 1)
})

describe('engine controller: grabación y vista previa', () => {
  function withRecording(simulatedInput?: boolean): {
    addon: EngineAddon
    projects: {
      folderOf: ReturnType<typeof vi.fn>
      updateDuration: ReturnType<typeof vi.fn>
      updateSummary: ReturnType<typeof vi.fn>
    }
    controller: ReturnType<typeof createEngineController>
  } {
    const preview = { playing: false, position: 0, length: 0, sampleRate: 48000 }
    const addon = {
      openProject: vi.fn(() => state(0, 0)),
      pause: vi.fn(),
      startRecording: vi.fn(() => ({
        deviceName: 'Micrófono',
        simulated: true,
        sampleRate: 48000,
        channels: 1
      })),
      stopRecording: vi.fn(() => ({ id: 'toma-1', length: 96000, sampleRate: 48000, channels: 1 })),
      discardTake: vi.fn(),
      commitTake: vi.fn(async () => state(144000, 1)),
      previewFile: vi.fn(async () => ({ ...preview, playing: true, length: 48000 })),
      previewTake: vi.fn(async () => ({ ...preview, playing: true, length: 96000 })),
      previewStop: vi.fn(() => preview)
    } as unknown as EngineAddon
    const projects = {
      folderOf: vi.fn(async () => 'C:/Docs/SoundsGood/Demo.sgproj'),
      updateDuration: vi.fn(async () => undefined),
      updateSummary: vi.fn(async () => undefined)
    }
    const controller = createEngineController({
      addon: () => addon,
      projects,
      chooseAudioFiles: vi.fn(async () => []),
      exportPath: vi.fn(
        async (folder: string, name: string, format: string) => `${folder}/${name}.${format}`
      ),
      simulatedInput
    })
    return { addon, projects, controller }
  }

  it('grabar pausa el proyecto y la vista previa, y usa el micrófono real por defecto', () => {
    const { addon, controller } = withRecording()

    controller.startRecording()

    expect(addon.pause).toHaveBeenCalled()
    expect(addon.previewStop).toHaveBeenCalled()
    expect(addon.startRecording).toHaveBeenCalledWith(false)
  })

  it('con la entrada simulada (pruebas) graba el tono', () => {
    const { addon, controller } = withRecording(true)

    controller.startRecording()
    expect(addon.startRecording).toHaveBeenCalledWith(true)
  })

  it('"Usar" abre el proyecto, agrega la toma y guarda la nueva duración', async () => {
    const { addon, projects, controller } = withRecording()

    const result = await controller.commitTake('p1', 'toma-1')

    expect(addon.openProject).toHaveBeenCalledWith('p1', 'C:/Docs/SoundsGood/Demo.sgproj')
    expect(addon.commitTake).toHaveBeenCalledWith('p1', 'toma-1')
    expect(projects.updateDuration).toHaveBeenCalledWith('p1', 3)
    expect(result.tracks).toHaveLength(1)
  })

  it('descartar detiene la vista previa antes de borrar la toma', () => {
    const { addon, controller } = withRecording()

    controller.discardTake('toma-1')

    expect(vi.mocked(addon.previewStop).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(addon.discardTake).mock.invocationCallOrder[0]
    )
    expect(addon.discardTake).toHaveBeenCalledWith('toma-1')
  })

  it('la vista previa pausa el proyecto para que no suenen los dos', async () => {
    const { addon, controller } = withRecording()

    expect((await controller.previewFile('C:/sonidos/click.wav')).playing).toBe(true)
    expect(addon.pause).toHaveBeenCalledTimes(1)
    expect((await controller.previewTake('toma-1')).length).toBe(96000)
    expect(addon.pause).toHaveBeenCalledTimes(2)
  })
})

describe('engine controller: guardar y cerrar', () => {
  function withSaving(): {
    addon: EngineAddon
    projects: {
      folderOf: ReturnType<typeof vi.fn>
      updateDuration: ReturnType<typeof vi.fn>
      updateSummary: ReturnType<typeof vi.fn>
    }
    controller: ReturnType<typeof createEngineController>
    open: Set<string>
    dirty: Set<string>
  } {
    const open = new Set<string>(['p1'])
    const dirty = new Set<string>(['p1'])
    const addon = {
      openProject: vi.fn(async (id: string) => {
        open.add(id)
        return state(0)
      }),
      listOpenProjects: vi.fn(() => [...open]),
      getProject: vi.fn((id: string) => ({ ...state(96000), dirty: dirty.has(id) })),
      saveProject: vi.fn((id: string) => {
        dirty.delete(id)
        return state(144000)
      }),
      getMixPeaks: vi.fn(async () => new Float32Array([0, 0.5, 1])),
      closeProject: vi.fn((id: string) => {
        open.delete(id)
      })
    } as unknown as EngineAddon
    const projects = {
      folderOf: vi.fn(async (id: string) => {
        if (id === 'borrado') throw new Error('No se encontró el proyecto.')
        return `C:/Docs/SoundsGood/${id}.sgproj`
      }),
      updateDuration: vi.fn(async () => undefined),
      updateSummary: vi.fn(async () => undefined)
    }
    const controller = createEngineController({
      addon: () => addon,
      projects,
      chooseAudioFiles: vi.fn(async () => []),
      exportPath: vi.fn(
        async (folder: string, name: string, format: string) => `${folder}/${name}.${format}`
      )
    })
    return { addon, projects, controller, open, dirty }
  }

  it('guardar escribe en la carpeta actual y actualiza duración y miniatura', async () => {
    const { addon, projects, controller } = withSaving()

    const saved = await controller.saveProject('p1')

    expect(addon.saveProject).toHaveBeenCalledWith('p1', 'C:/Docs/SoundsGood/p1.sgproj')
    expect(addon.getMixPeaks).toHaveBeenCalledWith('p1', 60)
    expect(projects.updateSummary).toHaveBeenCalledWith('p1', {
      durationSeconds: 3,
      peaks: [0, 0.5, 1]
    })
    expect(saved?.length).toBe(144000)
  })

  it('con onlyIfDirty no guarda si no hay cambios', async () => {
    const { addon, controller, dirty } = withSaving()
    dirty.clear()

    expect(await controller.saveProject('p1', { onlyIfDirty: true })).toBeNull()
    expect(addon.saveProject).not.toHaveBeenCalled()
  })

  it('guardar un proyecto que no está abierto no lo abre', async () => {
    const { addon, controller } = withSaving()

    expect(await controller.saveProject('otro')).toBeNull()
    expect(addon.openProject).not.toHaveBeenCalled()
    expect(addon.saveProject).not.toHaveBeenCalled()
  })

  it('cerrar guarda los cambios y quita el proyecto del motor', async () => {
    const { addon, controller, open } = withSaving()

    await controller.closeProject('p1')

    expect(addon.saveProject).toHaveBeenCalledWith('p1', 'C:/Docs/SoundsGood/p1.sgproj')
    expect(vi.mocked(addon.saveProject).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(addon.closeProject).mock.invocationCallOrder[0]
    )
    expect(open.has('p1')).toBe(false)
  })

  it('cerrar un proyecto que ya no existe lo quita sin guardar', async () => {
    const { addon, controller, open } = withSaving()
    open.add('borrado')

    await controller.closeProject('borrado')

    expect(addon.saveProject).not.toHaveBeenCalled()
    expect(addon.closeProject).toHaveBeenCalledWith('borrado')
  })

  it('si guardar falla al cerrar, el proyecto se queda abierto', async () => {
    const { addon, controller, open } = withSaving()
    vi.mocked(addon.saveProject).mockImplementationOnce(() => {
      throw new Error('Disco lleno')
    })

    await expect(controller.closeProject('p1')).rejects.toThrow('Disco lleno')
    expect(open.has('p1')).toBe(true)
    expect(addon.closeProject).not.toHaveBeenCalled()
  })

  it('al salir guarda todos los proyectos con cambios aunque uno falle', async () => {
    const { addon, controller, open, dirty } = withSaving()
    open.add('p2')
    open.add('p3')
    dirty.add('p3')
    const log = vi.fn()
    const quitting = createEngineController({
      addon: () => addon,
      projects: {
        folderOf: vi.fn(async (id: string) => {
          if (id === 'p1') throw new Error('Sin permiso')
          return `C:/Docs/${id}.sgproj`
        }),
        updateDuration: vi.fn(async () => undefined),
        updateSummary: vi.fn(async () => undefined)
      },
      chooseAudioFiles: vi.fn(async () => []),
      exportPath: vi.fn(
        async (folder: string, name: string, format: string) => `${folder}/${name}.${format}`
      ),
      log
    })
    void controller

    await quitting.saveAll()

    expect(addon.saveProject).toHaveBeenCalledTimes(1)
    expect(addon.saveProject).toHaveBeenCalledWith('p3', 'C:/Docs/p3.sgproj')
    expect(log).toHaveBeenCalledWith(expect.stringContaining('Sin permiso'))
  })
})

it('cerrar espera la edición pendiente y guarda su resultado antes de cerrar', async () => {
  const { addon, controller } = setup()
  let finish!: (value: EngineProjectState) => void
  const pending = new Promise<EngineProjectState>((resolve) => {
    finish = resolve
  })
  addon.executeAsync = vi.fn(() => pending)
  addon.listOpenProjects = vi.fn(() => ['p1'])
  addon.getProject = vi.fn(() => ({ ...state(96000), dirty: true }))
  addon.saveProject = vi.fn(() => state(96000))
  addon.getMixPeaks = vi.fn(async () => new Float32Array(60))
  addon.closeProject = vi.fn()
  const editing = controller.execute('p1', { type: 'set_clip_speed', clipId: 'c1', speed: 0.5 })
  await vi.waitFor(() => expect(addon.executeAsync).toHaveBeenCalledOnce())
  const closing = controller.closeProject('p1')
  await Promise.resolve()
  expect(addon.saveProject).not.toHaveBeenCalled()
  expect(addon.closeProject).not.toHaveBeenCalled()
  finish({ ...state(96000), dirty: true })
  await Promise.all([editing, closing])
  expect(addon.saveProject).toHaveBeenCalledOnce()
  expect(addon.closeProject).toHaveBeenCalledOnce()
  expect(addon.saveProject).toHaveBeenCalledBefore(vi.mocked(addon.closeProject))
})

it('un fallo de edición no bloquea la siguiente edición en cola', async () => {
  const { addon, controller } = setup()
  addon.executeAsync = vi
    .fn()
    .mockRejectedValueOnce(new Error('Falló DSP'))
    .mockResolvedValueOnce(state(48000))
  const first = controller.execute('p1', { type: 'set_clip_speed', clipId: 'c1', speed: 0.5 })
  const rejected = expect(first).rejects.toThrow('Falló DSP')
  const second = controller.execute('p1', { type: 'set_clip_speed', clipId: 'c1', speed: 2 })
  await rejected
  expect(await second).toEqual(state(48000))
})

it('copiar espera la edición pendiente; pegar va en la cola y guarda la nueva duración', async () => {
  const { addon, projects, controller } = setup()
  let finish!: (value: EngineProjectState) => void
  addon.executeAsync = vi.fn(
    () =>
      new Promise<EngineProjectState>((resolve) => {
        finish = resolve
      })
  )
  addon.copyClip = vi.fn()
  addon.pasteClip = vi.fn(async () => state(144000, 2))
  const editing = controller.execute('p1', { type: 'set_clip_gain', clipId: 'c1', gainDb: -6 })
  await vi.waitFor(() => expect(addon.executeAsync).toHaveBeenCalledOnce())
  const copying = controller.copyClip('p1', 'c1')
  await Promise.resolve()
  expect(addon.copyClip).not.toHaveBeenCalled()
  finish(state(96000))
  await Promise.all([editing, copying])
  expect(addon.copyClip).toHaveBeenCalledWith('p1', 'c1')

  const pasted = await controller.pasteClip('p2', {
    trackId: null,
    trackName: 'Pista 1',
    timelineStart: 4800
  })
  expect(addon.pasteClip).toHaveBeenCalledWith('p2', '', 'Pista 1', 4800)
  expect(projects.updateDuration).toHaveBeenLastCalledWith('p2', 3)
  expect(pasted.tracks).toHaveLength(2)
  await controller.pasteClip('p2', { trackId: 't0', trackName: 'Pista 3', timelineStart: 0 })
  expect(addon.pasteClip).toHaveBeenLastCalledWith('p2', 't0', 'Pista 3', 0)
})

describe('engine controller: exportar', () => {
  const request = {
    projectId: 'p1',
    fileName: 'Episodio 1',
    folder: 'C:/Exportados',
    format: 'flac' as const,
    quality: 'recommended' as const
  }

  function withExport(length = 96000): ReturnType<typeof setup> {
    const context = setup()
    context.addon.openProject = vi.fn(async () => state(length))
    context.addon.exportProject = vi.fn(async (_id, _path, _options, onProgress) => {
      onProgress?.(0.5)
      onProgress?.(1)
      return { bytes: 1234 }
    })
    context.addon.estimateExport = vi.fn(async () => ({ light: 1, recommended: 2, maximum: 3 }))
    context.addon.cancelExport = vi.fn(() => true)
    return context
  }

  it('exporta a la ruta libre que elige exportPath y avisa el avance', async () => {
    const { addon, controller } = withExport()
    const progress: number[] = []

    const result = await controller.exportProject(request, (fraction) => progress.push(fraction))

    expect(result).toEqual({ status: 'done', path: 'C:/Exportados/Episodio 1.flac', bytes: 1234 })
    expect(addon.openProject).toHaveBeenCalledWith('p1', 'C:/Docs/SoundsGood/Demo.sgproj')
    expect(addon.exportProject).toHaveBeenCalledWith(
      'p1',
      'C:/Exportados/Episodio 1.flac',
      { format: 'flac', quality: 'recommended' },
      expect.any(Function)
    )
    expect(progress).toEqual([0.5, 1])
  })

  it('espera a que termine la edición pendiente antes de exportar', async () => {
    const { addon, controller } = withExport()
    let finish!: (value: EngineProjectState) => void
    addon.executeAsync = vi.fn(
      () =>
        new Promise<EngineProjectState>((resolve) => {
          finish = resolve
        })
    )
    const editing = controller.execute('p1', { type: 'set_clip_gain', clipId: 'c1', gainDb: -6 })
    await vi.waitFor(() => expect(addon.executeAsync).toHaveBeenCalledOnce())

    const exporting = controller.exportProject(request)
    await Promise.resolve()
    expect(addon.exportProject).not.toHaveBeenCalled()

    finish(state(96000))
    await Promise.all([editing, exporting])
    expect(addon.exportProject).toHaveBeenCalledOnce()
  })

  it('cancelar no es un error: regresa status canceled', async () => {
    const { addon, controller } = withExport()
    addon.exportProject = vi.fn(async () => {
      throw Object.assign(new Error('Se canceló la exportación.'), { code: 'EXPORT_CANCELLED' })
    })

    expect(await controller.exportProject(request)).toEqual({ status: 'canceled' })
    expect(controller.cancelExport()).toBe(true)
  })

  it('otros errores del motor se propagan', async () => {
    const { addon, controller } = withExport()
    addon.exportProject = vi.fn(async () => {
      throw new Error('No se pudo crear el archivo.')
    })

    await expect(controller.exportProject(request)).rejects.toThrow('No se pudo crear el archivo.')
  })

  it('sin nombre o con el proyecto vacío no llama al motor', async () => {
    const { addon, controller } = withExport(0)

    await expect(controller.exportProject({ ...request, fileName: '   ' })).rejects.toThrow(
      'Escribe un nombre'
    )
    await expect(controller.exportProject(request)).rejects.toThrow('El proyecto está vacío')
    expect(addon.exportProject).not.toHaveBeenCalled()
  })

  it('el estimado abre el proyecto y pide los tamaños del formato', async () => {
    const { addon, controller } = withExport()

    expect(await controller.estimateExport('p1', 'ogg')).toEqual({
      light: 1,
      recommended: 2,
      maximum: 3
    })
    expect(addon.openProject).toHaveBeenCalled()
    expect(addon.estimateExport).toHaveBeenCalledWith('p1', 'ogg')
  })
})
