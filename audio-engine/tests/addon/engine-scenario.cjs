// Escenario completo del motor desde JS. Lo corren las pruebas en Node y dentro
// de electron.exe, e imprime un JSON con lo que pasó para que la prueba lo revise.
//
//   node engine-scenario.cjs <ruta del addon> <carpeta temporal>

const fs = require('fs')
const path = require('path')

const [addonPath, workDir] = process.argv.slice(2)
const addon = require(addonPath)

/** WAV estéreo de 16 bits con un seno de 440 Hz. */
function writeWav(file, seconds, sampleRate = 48000) {
  const frames = Math.round(seconds * sampleRate)
  const data = Buffer.alloc(frames * 4)
  for (let i = 0; i < frames; i++) {
    const value = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.5 * 32767)
    data.writeInt16LE(value, i * 4)
    data.writeInt16LE(value, i * 4 + 2)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(2, 22) // canales
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  fs.writeFileSync(file, Buffer.concat([header, data]))
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function main() {
  const result = {}
  const projectFolder = path.join(workDir, 'Demo.sgproj')
  const wav = path.join(workDir, 'voz de prueba.wav')
  writeWav(wav, 2)

  result.output = addon.startOutput(true)
  result.opened = await addon.openProject('p1', projectFolder)

  const imported = await addon.importFile('p1', wav)
  result.imported = imported
  result.copied = fs.existsSync(path.join(projectFolder, 'audio', 'voz de prueba.wav'))

  try {
    await addon.importFile('p1', path.join(workDir, 'no-existe.wav'))
    result.missingError = null
  } catch (error) {
    result.missingError = error.message
  }

  const peaks = await addon.getPeaks('p1', imported.sources[0].id, 960)
  result.peaks = { isFloat32Array: peaks instanceof Float32Array, length: peaks.length, max: Math.max(...peaks) }

  const events = []
  addon.onTransport((state) => events.push(state))
  addon.setActiveProject('p1')
  result.playing = addon.play()
  await sleep(400)
  result.afterPlay = addon.getTransport()
  result.paused = addon.pause()
  result.seeked = addon.seek(1.5)
  await sleep(100)
  result.events = {
    count: events.length,
    sawPlaying: events.some((e) => e.playing),
    last: events[events.length - 1]
  }

  const assert = require('node:assert/strict')
  const original = addon.getProject('p1')
  const clipId = original.tracks[0].clips[0].id
  const split = addon.execute('p1', { type: 'split_clip', clipId, at: 48000 })
  assert.equal(split.tracks[0].clips.length, 2)
  assert.equal(split.canUndo, true)
  assert.equal(addon.undo('p1').tracks[0].clips.length, 1)
  assert.deepEqual(addon.redo('p1'), split)
  const added = addon.execute('p1', { type: 'add_track', name: 'Otra' })
  const trackId = added.tracks[1].id
  const moved = addon.execute('p1', { type: 'move_clip', clipId, trackId, timelineStart: 96000 })
  assert.equal(moved.length, 144000)
  assert.equal(moved.tracks[1].clips[0].id, clipId)
  assert.equal(addon.execute('p1', { type: 'set_track_mute', trackId, muted: true }).tracks[1].muted, true)
  assert.throws(() => addon.execute('p1', { type: 'move_clip', clipId, trackId, timelineStart: NaN }))
  assert.throws(() => addon.execute('p1', { type: 'split_clip', clipId, at: 0 }))
  assert.throws(() => addon.execute('p1', { type: 'unknown' }))
  const removed = addon.execute('p1', { type: 'remove_track', trackId })
  assert.equal(removed.tracks.length, 1)
  addon.undo('p1')
  assert.equal(addon.getProject('p1').tracks.length, 2)
  await addon.openProject('p2', path.join(workDir, 'Segundo.sgproj'))
  assert.equal(addon.getProject('p2').canUndo, false)
  await addon.importFile('p1', wav)
  assert.equal(addon.getProject('p1').canUndo, false)
  assert.equal(addon.getProject('p1').canRedo, false)

  // Copiar un clip (la mitad derecha del corte, con -6 dB) de p1 y pegarlo en p2.
  assert.equal(addon.hasCopiedClip(), false)
  const half = addon.getProject('p1').tracks[0].clips[0]
  const gained = addon.execute('p1', { type: 'set_clip_gain', clipId: half.id, gainDb: -6 })
  addon.copyClip('p1', half.id)
  const pasted = await addon.pasteClip('p2', '', 'Pista 1', 24000)
  const pastedClip = pasted.tracks[0].clips[0]
  const again = await addon.pasteClip('p2', pasted.tracks[0].id, '', 192000)
  const undone = addon.undo('p2')
  const empty = addon.undo('p2')
  const sameProject = await addon.pasteClip('p1', gained.tracks[0].id, '', 0)
  let badStart = null
  try {
    await addon.pasteClip('p2', '', 'Pista 1', -1)
  } catch (error) {
    badStart = error.message
  }
  result.paste = {
    tracks: pasted.tracks.map((t) => t.name),
    clip: {
      timelineStart: pastedClip.timelineStart,
      sourceStart: pastedClip.sourceStart,
      length: pastedClip.length,
      gainDb: pastedClip.gainDb
    },
    newId: pastedClip.id !== half.id,
    files: fs.readdirSync(path.join(workDir, 'Segundo.sgproj', 'audio')),
    canUndo: pasted.canUndo,
    secondPaste: { clips: again.tracks[0].clips.length, sources: again.sources.length },
    undone: { clips: undone.tracks[0].clips.length, tracks: empty.tracks.length, sources: empty.sources.length },
    sameProjectSources: sameProject.sources.length === gained.sources.length,
    sameProjectClips: sameProject.tracks[0].clips.length,
    badStart
  }

  // Grabación con la entrada simulada → ¿Suena bien? → Usar / descartar.
  const recordingEvents = []
  addon.onRecording((state) => recordingEvents.push(state))
  const previewEvents = []
  addon.onPreview((state) => previewEvents.push(state))
  const tracksBefore = addon.getProject('p1').tracks.length

  result.input = addon.startRecording(true)
  await sleep(400)
  result.duringRecording = addon.getRecording()
  const take = addon.stopRecording()
  result.take = take
  result.afterRecording = addon.getRecording()
  try {
    addon.stopRecording()
    result.stopTwiceError = null
  } catch (error) {
    result.stopTwiceError = error.message
  }

  result.previewTake = await addon.previewTake(take.id)
  await sleep(200)
  result.previewAdvanced = addon.getPreview()
  result.previewPaused = addon.previewPause()
  result.previewSeeked = addon.previewSeek(0.1)

  // Una segunda toma que se descarta.
  addon.startRecording(true)
  await sleep(100)
  const discarded = addon.stopRecording()
  addon.discardTake(discarded.id)
  try {
    await addon.previewTake(discarded.id)
    result.discardedPreviewError = null
  } catch (error) {
    result.discardedPreviewError = error.message
  }

  const committed = await addon.commitTake('p1', take.id)
  result.committed = {
    tracks: committed.tracks.length - tracksBefore,
    lastTrack: committed.tracks[committed.tracks.length - 1].name,
    fileInProject: fs.existsSync(path.join(projectFolder, 'audio', 'Grabación.wav'))
  }
  try {
    await addon.commitTake('p1', take.id)
    result.commitTwiceError = null
  } catch (error) {
    result.commitTwiceError = error.message
  }

  // Vista previa de un archivo suelto (Elegir sonidos).
  result.previewFile = await addon.previewFile(wav)
  result.previewStopped = addon.previewStop()
  await sleep(100)
  result.recordingEvents = {
    count: recordingEvents.length,
    sawLevel: recordingEvents.some((e) => e.recording && e.level > 0)
  }
  result.previewEvents = {
    count: previewEvents.length,
    sawPlaying: previewEvents.some((e) => e.playing)
  }

  // Guardar, cerrar y volver a abrir (etapa 6).
  const beforeSave = addon.getProject('p1')
  const saved = addon.saveProject('p1')
  result.persistence = {
    dirtyBefore: beforeSave.dirty,
    dirtyAfter: saved.dirty,
    fileWritten: fs.existsSync(path.join(projectFolder, 'project.json'))
  }
  const mixPeaks = await addon.getMixPeaks('p1', 20)
  result.mixPeaks = { isFloat32Array: mixPeaks instanceof Float32Array, length: mixPeaks.length, max: Math.max(...mixPeaks) }
  addon.closeProject('p1')
  result.persistence.openAfterClose = addon.listOpenProjects()
  const reopened = await addon.openProject('p1', projectFolder)
  result.persistence.sameTracks =
    JSON.stringify(reopened.tracks) === JSON.stringify(beforeSave.tracks) &&
    JSON.stringify(reopened.sources) === JSON.stringify(beforeSave.sources)
  result.persistence.reopenedDirty = reopened.dirty
  result.persistence.missingFiles = reopened.missingFiles
  const brokenFolder = path.join(workDir, 'Roto.sgproj')
  fs.mkdirSync(brokenFolder)
  fs.writeFileSync(path.join(brokenFolder, 'project.json'), '{ roto')
  try {
    await addon.openProject('roto', brokenFolder)
    result.persistence.brokenError = null
  } catch (error) {
    result.persistence.brokenError = error.message
  }

  // Herramientas: comandos, deshacer y persistencia con el motor real.
  const toolFolder = path.join(workDir, 'Herramientas.sgproj')
  await addon.openProject('tools', toolFolder)
  const toolImported = await addon.importFile('tools', wav)
  const toolClip = toolImported.tracks[0].clips[0].id
  addon.execute('tools', { type: 'set_clip_gain', clipId: toolClip, gainDb: -6 })
  addon.execute('tools', { type: 'set_clip_fades', clipId: toolClip, fadeIn: 24000, fadeOut: 48000, smooth: true })
  assert.equal(addon.undo('tools').tracks[0].clips[0].fadeIn, 0)
  assert.equal(addon.redo('tools').tracks[0].clips[0].fadeIn, 24000)
  assert.throws(() => addon.execute('tools', { type: 'set_clip_gain', clipId: toolClip, gainDb: NaN }))
  const applied = await addon.executeAsync('tools', { type: 'set_clip_effects', clipId: toolClip, echo: 0.5, reverb: 0.4 })
  assert.equal(applied.tracks[0].clips[0].echo, 0.5)
  assert.equal((await addon.undoAsync('tools')).tracks[0].clips[0].echo, 0)
  assert.equal((await addon.redoAsync('tools')).tracks[0].clips[0].reverb, 0.4)
  const stale = addon.executeAsync('tools', { type: 'set_clip_effects', clipId: toolClip, echo: 0.8, reverb: 0.8 })
  const rejected = assert.rejects(stale, /cambió/)
  addon.execute('tools', { type: 'set_clip_gain', clipId: toolClip, gainDb: -6 })
  await rejected
  assert.equal(addon.getProject('tools').tracks[0].clips[0].echo, 0.5)
  const fast = await addon.executeAsync('tools', { type: 'set_clip_speed', clipId: toolClip, speed: 2 })
  assert.equal(fast.tracks[0].clips[0].speed, 2)
  assert.equal(fast.tracks[0].clips[0].length, toolImported.tracks[0].clips[0].length / 2)
  assert.equal((await addon.undoAsync('tools')).tracks[0].clips[0].speed, 1)
  await addon.redoAsync('tools')
  await addon.saveProject('tools', toolFolder)
  addon.closeProject('tools')
  const toolReopened = await addon.openProject('tools', toolFolder)
  assert.equal(toolReopened.tracks[0].clips[0].echo, 0.5)
  assert.equal(toolReopened.tracks[0].clips[0].reverb, 0.4)
  assert.equal(toolReopened.tracks[0].clips[0].gainDb, -6)
  assert.equal(toolReopened.tracks[0].clips[0].fadeOut, 24000)
  assert.equal(toolReopened.tracks[0].clips[0].speed, 2)

  // Exportar ("Compartir tu audio"): estimado, avance, archivo y cancelación.
  const exportDir = path.join(workDir, 'Exportados con ñ')
  const exportedWav = path.join(exportDir, 'Mezcla.wav')
  const progress = []
  result.export = {}
  result.export.estimate = await addon.estimateExport('tools', 'wav')
  const exported = await addon.exportProject(
    'tools',
    exportedWav,
    { format: 'wav', quality: 'light' },
    (fraction) => progress.push(fraction)
  )
  result.export.bytes = exported.bytes
  result.export.size = fs.statSync(exportedWav).size
  result.export.riff = fs.readFileSync(exportedWav).subarray(0, 4).toString('ascii')
  result.export.progressLast = progress.at(-1)
  result.export.progressSorted = progress.every((value, i) => i === 0 || value >= progress[i - 1])
  result.export.toolsLength = toolReopened.length

  // Un proyecto de 30 s para que la exportación dure lo suficiente para cancelarla.
  const longWav = path.join(workDir, 'larga.wav')
  writeWav(longWav, 30)
  await addon.openProject('long', path.join(workDir, 'Larga.sgproj'))
  await addon.importFile('long', longWav)
  const running = addon.exportProject('long', path.join(exportDir, 'Larga.ogg'), {
    format: 'ogg',
    quality: 'maximum'
  })
  try {
    await addon.exportProject('long', path.join(exportDir, 'Otra.wav'), {
      format: 'wav',
      quality: 'light'
    })
    result.export.concurrentError = null
  } catch (error) {
    result.export.concurrentError = error.message
  }
  result.export.cancelReturned = addon.cancelExport()
  try {
    await running
    result.export.cancelCode = null
  } catch (error) {
    result.export.cancelCode = error.code
  }
  result.export.leftovers = fs.readdirSync(exportDir).filter((name) => name.startsWith('Larga'))
  result.export.cancelWithoutExport = addon.cancelExport()
  try {
    await addon.exportProject('long', exportedWav, { format: 'mp3', quality: 'light' })
    result.export.badFormat = null
  } catch (error) {
    result.export.badFormat = error.message
  }

  addon.shutdown()
  try {
    addon.play()
    result.afterShutdownError = null
  } catch (error) {
    result.afterShutdownError = error.message
  }

  process.stdout.write(JSON.stringify(result))
}

main().catch((error) => {
  process.stderr.write(String(error && error.stack ? error.stack : error))
  process.exit(1)
})
