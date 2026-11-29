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

function checkScenario(result) {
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

  assert.match(result.afterShutdownError, /ya se cerró/)
}

test('el escenario completo funciona en Node', () => {
  checkScenario(runScenario(process.execPath))
})

test('el escenario completo funciona dentro de electron.exe', () => {
  checkScenario(runScenario(electronPath, { ELECTRON_RUN_AS_NODE: '1' }))
})
