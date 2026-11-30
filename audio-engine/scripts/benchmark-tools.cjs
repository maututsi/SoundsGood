// Ejecutar manualmente: node audio-engine/scripts/benchmark-tools.cjs
// Usa proyectos temporales y el addon Release; no modifica proyectos del usuario.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { performance } = require('node:perf_hooks')
const addon = require(path.resolve(__dirname, '../build/Release/soundsgood-addon.node'))

function wav(file, seconds) {
  const rate = 48000, size = rate * seconds * 4
  const header = Buffer.alloc(44)
  header.write('RIFF'); header.writeUInt32LE(size + 36, 4); header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22)
  header.writeUInt32LE(rate, 24); header.writeUInt32LE(rate * 4, 28)
  header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34)
  header.write('data', 36); header.writeUInt32LE(size, 40)
  const chunk = Buffer.alloc(rate * 4)
  for (let i = 0; i < rate; i++) {
    chunk.writeInt16LE(Math.round(6000 * Math.sin(2 * Math.PI * 440 * i / rate)), i * 4)
    chunk.writeInt16LE(Math.round(6000 * Math.sin(2 * Math.PI * 660 * i / rate)), i * 4 + 2)
  }
  const fd = fs.openSync(file, 'w')
  try { fs.writeSync(fd, header); for (let i = 0; i < seconds; i++) fs.writeSync(fd, chunk) }
  finally { fs.closeSync(fd) }
}

async function run(seconds, tracks) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'soundsgood-tools-benchmark-'))
  const id = `benchmark-${seconds}-${tracks}`, folder = path.join(root, 'Project')
  const input = path.join(root, 'input.wav')
  wav(input, seconds)
  const timings = []
  let peakRss = 0, maxTimerDelay = 0, previous = performance.now(), ticks = 0
  const timer = setInterval(() => {
    const now = performance.now()
    maxTimerDelay = Math.max(maxTimerDelay, now - previous - 10)
    previous = now; ticks++
    peakRss = Math.max(peakRss, process.memoryUsage().rss)
  }, 10)
  async function time(label, work) {
    const start = performance.now()
    const result = await work()
    timings.push({ operation: label, ms: Math.round(performance.now() - start) })
    peakRss = Math.max(peakRss, process.memoryUsage().rss)
    return result
  }
  try {
    await addon.openProject(id, folder)
    let state
    for (let i = 0; i < tracks; i++) state = await time('import', () => addon.importFile(id, input))
    const clips = state.tracks.map(t => t.clips[0].id)
    for (const clipId of clips) {
      await time('speed-0.5', () => addon.executeAsync(id, { type: 'set_clip_speed', clipId, speed: 0.5 }))
      state = await time('echo-reverb', () => addon.executeAsync(id, { type: 'set_clip_effects', clipId, echo: 0.5, reverb: 0.4 }))
    }
    assert.equal(state.length, seconds * 2 * 48000)
    await time('gain', () => addon.executeAsync(id, { type: 'set_clip_gain', clipId: clips[0], gainDb: -6 }))
    await time('undo', () => addon.undoAsync(id))
    state = await time('redo', () => addon.redoAsync(id))
    await time('mix-peaks', () => addon.getMixPeaks(id, 60))
    addon.saveProject(id)
    addon.closeProject(id)
    const reopened = await time('reopen', () => addon.openProject(id, folder))
    assert.deepEqual(reopened.tracks, state.tracks)
    assert(ticks > 0, 'El trabajador debe ceder el hilo de JS')
    console.log(JSON.stringify({ secondsPerTrack: seconds, tracks, timings,
      peakRssMiB: Math.round(peakRss / 1048576), maxTimerDelayMs: Math.round(maxTimerDelay), ticks }))
  } finally {
    clearInterval(timer)
    if (addon.listOpenProjects().includes(id)) addon.closeProject(id)
    const resolved = path.resolve(root)
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()))
    assert(path.basename(resolved).startsWith('soundsgood-tools-benchmark-'))
    fs.rmSync(resolved, { recursive: true, force: true })
  }
}

;(async () => {
  try { await run(120, 3); await run(600, 1) }
  finally { addon.shutdown() }
})().catch(error => { console.error(error); process.exitCode = 1 })
