// Corre engine-scenario.cjs en Node y dentro de electron.exe y revisa el resultado:
// abrir proyecto, importar, picos, reproducir con la salida virtual y notificaciones.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const engineDir = resolve(here, '..', '..')
const buildDir = process.env.SOUNDSGOOD_ENGINE_BUILD_DIR ?? resolve(engineDir, 'build')
const addonPath = resolve(process.env.SOUNDSGOOD_ADDON ?? resolve(buildDir, 'Release', 'soundsgood-addon.node'))
const scenario = join(here, 'engine-scenario.cjs')
const electronPath = createRequire(resolve(engineDir, '..', 'editor', 'package.json'))('electron')

function runScenario(executable, env = {}) {
  const workDir = mkdtempSync(join(tmpdir(), 'soundsgood-addon-'))
  try {
    const output = execFileSync(executable, [scenario, addonPath, workDir], {
      env: { ...process.env, ...env },
      encoding: 'utf8',
      timeout: 30_000
    })
    return JSON.parse(output)
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

function checkExport(result) {
  const exported = result.export
  // 16 bits estéreo: 4 bytes por sample, más el encabezado; el estimado de WAV es exacto.
  assert.equal(exported.riff, 'RIFF')
  assert.equal(exported.bytes, exported.size)
  assert.ok(Math.abs(exported.estimate.light - exported.size) <= 100)
  assert.ok(Math.abs(exported.size - 44 - exported.toolsLength * 4) <= 100)
  assert.ok(exported.estimate.light < exported.estimate.recommended)
  assert.ok(exported.estimate.recommended < exported.estimate.maximum)
  assert.equal(exported.progressLast, 1)
  assert.equal(exported.progressSorted, true)
  // Solo una exportación a la vez; cancelar rechaza con un código y no deja archivos.
  assert.match(exported.concurrentError, /en curso/)
  assert.equal(exported.cancelReturned, true)
  assert.equal(exported.cancelCode, 'EXPORT_CANCELLED')
  assert.deepEqual(exported.leftovers, [])
  assert.equal(exported.cancelWithoutExport, false)
  assert.match(exported.badFormat, /wav, flac u ogg/)
}

function checkDevices(devices) {
  const { list } = devices
  assert.ok(Array.isArray(list.outputs) && list.outputs.every((name) => typeof name === 'string' && name !== ''))
  assert.ok(Array.isArray(list.inputs) && list.inputs.every((name) => typeof name === 'string' && name !== ''))
  // El predeterminado es uno de la lista (o vacío si no hay ninguno).
  assert.ok(list.defaultOutput === '' || list.outputs.includes(list.defaultOutput))
  assert.ok(list.defaultInput === '' || list.inputs.includes(list.defaultInput))
  // Al empezar se usan los predeterminados.
  assert.equal(list.output, '')
  assert.equal(list.input, '')
  assert.match(devices.missingOutputError, /No se encontró la salida de audio "Bocina que no existe 123"/)
  assert.match(devices.missingInputError, /No se encontró el micrófono "Micrófono que no existe 123"/)
  assert.match(devices.badArgumentError, /deviceName/)
  assert.equal(devices.defaultOutput.virtualDevice, true)
  assert.equal(devices.defaultInputError, null)
  if (devices.chosen) assert.equal(devices.chosen.input, devices.chosen.expected)
}

function checkScenario(result) {
  checkExport(result)
  checkDevices(result.devices)
  // Salida virtual (pedida a propósito para que la prueba no dependa de la tarjeta de sonido).
  assert.equal(result.output.virtualDevice, true)

  // Proyecto vacío → una pista con el archivo importado (2 s a 48 kHz).
  assert.deepEqual(result.opened.tracks, [])
  assert.equal(result.imported.sampleRate, 48000)
  assert.equal(result.imported.length, 96000)
  assert.equal(result.imported.tracks.length, 1)
  assert.equal(result.imported.tracks[0].name, 'voz de prueba.wav')
  assert.equal(result.imported.tracks[0].clips[0].length, 96000)
  assert.equal(result.imported.sources[0].channels, 2)
  assert.equal(result.copied, true)
  assert.match(result.missingError, /No se encontró el archivo no-existe\.wav/)

  // Picos: 96 000 / 960 = 100 bloques × (mín, máx); el seno llega a ~0.5.
  assert.equal(result.peaks.isFloat32Array, true)
  assert.equal(result.peaks.length, 200)
  assert.ok(result.peaks.max > 0.45 && result.peaks.max < 0.55)

  // Reproducir avanza el transporte; pausar y buscar responden al instante.
  assert.equal(result.playing.playing, true)
  assert.equal(result.playing.projectId, 'p1')
  assert.ok(result.afterPlay.position > 4800, `posición ${result.afterPlay.position}`)
  assert.equal(result.paused.playing, false)
  assert.equal(result.seeked.position, 72000)

  // Las notificaciones llegaron desde el hilo del motor, incluyendo el seek final.
  assert.ok(result.events.count >= 3, `eventos: ${result.events.count}`)
  assert.equal(result.events.sawPlaying, true)
  assert.equal(result.events.last.position, 72000)

  // Grabar con la entrada simulada: el nivel y el tiempo avanzan.
  assert.equal(result.input.simulated, true)
  assert.equal(result.duringRecording.recording, true)
  assert.ok(result.duringRecording.level > 0.05, `nivel ${result.duringRecording.level}`)
  assert.ok(result.duringRecording.position > 4800, `grabado ${result.duringRecording.position}`)
  assert.equal(result.afterRecording.recording, false)
  assert.match(result.take.id, /^toma-/)
  assert.ok(result.take.length >= result.duringRecording.position)
  assert.equal(result.take.sampleRate, 48000)
  assert.match(result.stopTwiceError, /No se está grabando/)

  // ¿Suena bien?: la vista previa de la toma empieza sola y avanza.
  assert.equal(result.previewTake.playing, true)
  assert.equal(result.previewTake.length, result.take.length)
  assert.ok(result.previewAdvanced.position > 0)
  assert.equal(result.previewPaused.playing, false)
  assert.equal(result.previewSeeked.position, 4800)
  assert.match(result.discardedPreviewError, /No se encontró la grabación/)

  // Usar: una pista nueva y el archivo dentro de audio/ del proyecto.
  assert.deepEqual(result.committed, { tracks: 1, lastTrack: 'Grabación', fileInProject: true })
  assert.match(result.commitTwiceError, /No se encontró la grabación/)

  // Vista previa de un archivo suelto.
  assert.equal(result.previewFile.playing, true)
  assert.equal(result.previewFile.length, 96000)
  assert.equal(result.previewStopped.length, 0)

  assert.equal(result.recordingEvents.sawLevel, true)
  assert.equal(result.previewEvents.sawPlaying, true)

  // Guardar → cerrar → abrir da el mismo proyecto (etapa 6).
  assert.deepEqual(result.persistence, {
    dirtyBefore: true,
    dirtyAfter: false,
    fileWritten: true,
    openAfterClose: ['p2'],
    sameTracks: true,
    reopenedDirty: false,
    missingFiles: [],
    brokenError: result.persistence.brokenError
  })
  assert.match(result.persistence.brokenError, /El archivo project\.json está dañado/)
  assert.equal(result.mixPeaks.isFloat32Array, true)
  assert.equal(result.mixPeaks.length, 20)
  assert.ok(result.mixPeaks.max > 0.4 && result.mixPeaks.max <= 1, `máx ${result.mixPeaks.max}`)

  assert.match(result.afterShutdownError, /ya se cerró/)
}

test('el escenario completo funciona en Node', () => {
  checkScenario(runScenario(process.execPath))
})

test('el escenario completo funciona dentro de electron.exe', () => {
  checkScenario(runScenario(electronPath, { ELECTRON_RUN_AS_NODE: '1' }))
})
