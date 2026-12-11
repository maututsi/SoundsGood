import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'

import { startFakeApi, type FakeApi } from './fake-api'

const editorDir = resolve(__dirname, '..')

/** Carpetas temporales de cada prueba: nunca se tocan los proyectos reales. */
interface Sandbox {
  userData: string
  documents: string
  saveFolder: string
}

let sandbox: Sandbox
/**
 * API del backend para todas las pruebas: la falsa (fake-api.ts) o, con
 * SOUNDSGOOD_E2E_API_URL, el backend real (p. ej. el de Docker, http://localhost:3000).
 * Contra el real solo corren las pruebas que no dependen de la Biblioteca falsa.
 */
let api: FakeApi | null = null
const REAL_API_URL = process.env.SOUNDSGOOD_E2E_API_URL
let app: ElectronApplication
let window: Page

async function launch(): Promise<void> {
  // Si ELECTRON_RUN_AS_NODE quedara definida, Electron arrancaría como Node y no abriría ventana.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== 'ELECTRON_RUN_AS_NODE'
    )
  )
  env.SOUNDSGOOD_USER_DATA = sandbox.userData
  env.SOUNDSGOOD_DOCUMENTS = sandbox.documents
  // Salida de audio virtual: el transporte avanza sin sonar (y funciona en el CI, sin tarjeta de sonido).
  env.SOUNDSGOOD_AUDIO_DEVICE = 'virtual'
  // Entrada simulada: grabar produce un tono de 440 Hz en lugar de abrir el micrófono.
  env.SOUNDSGOOD_AUDIO_INPUT = 'simulated'
  env.SOUNDSGOOD_API_URL = REAL_API_URL ?? api!.url

  const executablePath = process.env.SOUNDSGOOD_E2E_EXECUTABLE
  app = await electron.launch({
    ...(executablePath ? { executablePath, args: [] } : { args: ['.'] }),
    cwd: editorDir,
    env
  })
  window = await app.firstWindow()
  await expect(window.getByRole('navigation', { name: 'Menú principal' })).toBeVisible()
}

test.beforeAll(async () => {
  if (!REAL_API_URL) api = await startFakeApi()
})

test.afterAll(async () => {
  await api?.close()
})

test.beforeEach(async () => {
  const root = mkdtempSync(join(tmpdir(), 'soundsgood-e2e-'))
  sandbox = {
    userData: join(root, 'userData'),
    documents: join(root, 'Documents'),
    saveFolder: join(root, 'Documents', 'SoundsGood')
  }
  await launch()
})

test.afterEach(async () => {
  await app.close()
  rmSync(join(sandbox.userData, '..'), { recursive: true, force: true })
})

/** WAV estéreo de 16 bits a 48 kHz con un seno de 440 Hz. */
function writeWav(file: string, seconds: number): void {
  const rate = 48000
  const frames = Math.round(seconds * rate)
  const data = Buffer.alloc(frames * 4)
  for (let i = 0; i < frames; i++) {
    const value = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 0.5 * 32767)
    data.writeInt16LE(value, i * 4)
    data.writeInt16LE(value, i * 4 + 2)
  }
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(2, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  writeFileSync(file, Buffer.concat([header, data]))
}

/** "Elige un sonido" → "Abrir desde tu computadora…" (con el diálogo del sistema simulado). */
async function importFromComputer(paths: string[]): Promise<void> {
  await mockOpenDialog(paths)
  await window.getByRole('button', { name: 'Elige un sonido' }).click()
  await window.getByRole('button', { name: 'Abrir desde tu computadora…' }).click()
}

/** Hace que el próximo diálogo de abrir archivos "elija" estas rutas. */
async function mockOpenDialog(paths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths
    })) as typeof dialog.showOpenDialog
  }, paths)
}

const heading = (name: string): Locator => window.getByRole('heading', { level: 1, name })
const menu = (): Locator => window.getByRole('navigation', { name: 'Menú principal' })
const tabs = (): Locator => window.getByRole('tablist', { name: 'Proyectos abiertos' })

test('la app abre en Inicio y el motor de audio responde', async () => {
  await expect(heading('¿Qué quieres crear hoy?')).toBeVisible()
  await expect(window.getByText('Aquí aparecerán los proyectos en los que trabajes.')).toBeVisible()
  await expect(window.getByRole('alert')).toHaveCount(0)

  await window.getByRole('link', { name: /Cuenta y configuración/ }).click()
  await window.getByRole('tab', { name: 'Audio y micrófono' }).click()
  await expect(window.getByTestId('engine-status')).toHaveText(
    /^\d+\.\d+\.\d+ · JUCE v\d+\.\d+\.\d+$/
  )
})

test('se puede recorrer todo el menú lateral', async () => {
  for (const [link, title] of [
    ['Proyectos', 'Mis Proyectos'],
    ['Sonidos', 'Sonidos'],
    ['Papelera', 'Papelera'],
    ['Inicio', '¿Qué quieres crear hoy?']
  ]) {
    await menu().getByRole('link', { name: link }).click()
    await expect(heading(title)).toBeVisible()
    await expect(menu().getByRole('link', { name: link })).toHaveAttribute('aria-current', 'page')
  }
})

test('crear un proyecto lo guarda en disco y lo abre en una pestaña', async () => {
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await expect(heading('Proyecto sin título')).toBeVisible()
  await expect(tabs().getByRole('tab', { name: 'Proyecto sin título' })).toHaveAttribute(
    'aria-selected',
    'true'
  )
  expect(existsSync(join(sandbox.saveFolder, 'Proyecto sin título.sgproj', 'meta.json'))).toBe(true)

  await tabs().getByRole('button', { name: 'Cerrar Proyecto sin título' }).click()
  await expect(heading('¿Qué quieres crear hoy?')).toBeVisible()
})

test('proyecto: crear → Inicio → papelera → restaurar', async () => {
  // Crear desde la pestaña + y verlo en Recientes.
  await window.getByRole('button', { name: 'Nuevo proyecto' }).click()
  await expect(heading('Proyecto sin título')).toBeVisible()
  await menu().getByRole('link', { name: 'Inicio' }).click()
  const recent = window.getByRole('region', { name: 'Recientes' })
  await expect(recent.getByRole('button', { name: /Proyecto sin título/ })).toBeVisible()

  // Mandarlo a la papelera desde Mis proyectos.
  await menu().getByRole('link', { name: 'Proyectos' }).click()
  await window.getByRole('button', { name: 'Más opciones de Proyecto sin título' }).click()
  await window.getByRole('menuitem', { name: 'Mover a la papelera' }).click()
  await expect(
    window.getByText('Todavía no tienes proyectos. Empieza uno desde Inicio.')
  ).toBeVisible()
  await expect(tabs().getByRole('tab')).toHaveCount(0)
  await expect
    .poll(() => readdirSync(join(sandbox.saveFolder, '.trash')))
    .toEqual(['Proyecto sin título.sgproj'])

  // Restaurarlo desde la Papelera.
  await menu().getByRole('link', { name: 'Papelera' }).click()
  await expect(window.getByRole('row', { name: /Proyecto sin título/ })).toContainText('30 días')
  await window.getByRole('button', { name: 'Restaurar Proyecto sin título' }).click()
  await expect(window.getByText('La papelera está vacía.')).toBeVisible()

  await menu().getByRole('link', { name: 'Proyectos' }).click()
  await expect(window.getByRole('button', { name: 'Abrir Proyecto sin título' })).toBeVisible()
  expect(existsSync(join(sandbox.saveFolder, 'Proyecto sin título.sgproj'))).toBe(true)
})

test('los cambios siguen ahí al volver a abrir la app', async () => {
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await expect(heading('Proyecto sin título')).toBeVisible()

  await menu().getByRole('link', { name: 'Proyectos' }).click()
  await window.getByRole('button', { name: 'Más opciones de Proyecto sin título' }).click()
  await window.getByRole('menuitem', { name: 'Renombrar' }).click()
  await window.getByRole('textbox', { name: 'Nombre' }).fill('Mi podcast')
  await window.getByRole('button', { name: 'Guardar' }).click()
  await window.getByRole('button', { name: 'Agregar Mi podcast a favoritos' }).click()

  await window.getByRole('link', { name: /Cuenta y configuración/ }).click()
  // Sin sesión, el enlace abre Mi cuenta; la configuración está en General.
  await window.getByRole('tab', { name: 'General' }).click()
  await window.getByRole('switch', { name: 'Consejos al pasar el cursor' }).click()
  await expect(window.getByRole('switch', { name: 'Consejos al pasar el cursor' })).toHaveAttribute(
    'aria-checked',
    'false'
  )
  await expect.poll(() => existsSync(join(sandbox.saveFolder, 'Mi podcast.sgproj'))).toBe(true)

  await app.close()
  await launch()

  await menu().getByRole('link', { name: 'Proyectos' }).click()
  await window.getByRole('radio', { name: 'Favoritos' }).click()
  await expect(window.getByRole('button', { name: 'Abrir Mi podcast' })).toBeVisible()

  await window.getByRole('link', { name: /Cuenta y configuración/ }).click()
  await window.getByRole('tab', { name: 'General' }).click()
  await expect(window.getByRole('switch', { name: 'Consejos al pasar el cursor' })).toHaveAttribute(
    'aria-checked',
    'false'
  )
})

test('importar un audio lo muestra en la línea de tiempo y se puede reproducir', async () => {
  const wav = join(sandbox.userData, '..', 'entrevista.wav')
  writeWav(wav, 3)

  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await expect(heading('Proyecto sin título')).toBeVisible()

  await importFromComputer([wav])

  const track = window.getByRole('group', { name: 'Pista entrevista.wav' })
  await expect(track.getByTestId('clip')).toContainText('entrevista.wav')
  await expect(window.getByText('/ 0:03')).toBeVisible()
  expect(
    existsSync(join(sandbox.saveFolder, 'Proyecto sin título.sgproj', 'audio', 'entrevista.wav'))
  ).toBe(true)

  // El carril de la pista se ve (fondo y borde) y va de lado a lado; el clip queda dentro, con aire arriba y abajo.
  const lane = await track.evaluate((element) => {
    const style = getComputedStyle(element)
    return { background: style.backgroundColor, border: style.boxShadow }
  })
  expect(lane.background).not.toBe('rgba(0, 0, 0, 0)')
  expect(lane.border).toContain('inset')
  const laneBox = (await track.boundingBox())!
  const clipBox = (await track.getByTestId('clip').boundingBox())!
  const rulerBox = (await window.getByTestId('ruler').boundingBox())!
  expect(laneBox.width).toBeGreaterThan(clipBox.width * 2)
  expect(laneBox.x + laneBox.width).toBeCloseTo(rulerBox.x + rulerBox.width, 0)
  expect(clipBox.y).toBeGreaterThan(laneBox.y)
  expect(clipBox.y + clipBox.height).toBeLessThan(laneBox.y + laneBox.height)
  // Debajo de la última pista hay aire antes de la zona "Arrastra un audio aquí…".
  const dropBox = (await window
    .getByText('Arrastra un audio aquí para sumarlo como pista o')
    .locator('xpath=../..')
    .boundingBox())!
  expect(dropBox.y - (laneBox.y + laneBox.height)).toBeGreaterThanOrEqual(40)

  // El motor real avanza el cursor con la salida virtual.
  const position = window.getByTestId('transport-position')
  await expect(position).toHaveText('0:00')
  await window.getByRole('button', { name: 'Reproducir' }).click()
  await expect(position).toHaveText('0:01', { timeout: 5000 })
  await window.getByRole('button', { name: 'Pausar' }).click()
  await expect(window.getByRole('button', { name: 'Reproducir' })).toBeVisible()

  // La duración quedó guardada: Inicio la muestra.
  await menu().getByRole('link', { name: 'Inicio' }).click()
  await expect(
    window.getByRole('region', { name: 'Recientes' }).getByText(/0:03 • Modificado/)
  ).toBeVisible()
})

test('cursor: se arrastra desde la bolita y el motor lo sigue', async () => {
  const wav = join(sandbox.userData, '..', 'cursor.wav')
  writeWav(wav, 3)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  await expect(window.getByTestId('clip')).toHaveCount(1)
  const position = window.getByTestId('transport-position')
  await expect(position).toHaveText('0:00')

  // El clip de 3 s mide 3 s en pantalla: arrastrar la bolita a 2/3 del clip deja el cursor en 0:02.
  const clip = (await window.getByTestId('clip').boundingBox())!
  const handle = (await window.getByTestId('playhead-handle').boundingBox())!
  await window.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await window.mouse.down()
  const targetX = clip.x + (clip.width * 2.2) / 3
  await window.mouse.move(targetX, handle.y + 40, { steps: 8 })
  // Mientras se arrastra, la línea ya va con el puntero.
  await expect
    .poll(async () => {
      const line = (await window.getByTestId('playhead').boundingBox())!
      return Math.abs(line.x + line.width / 2 - targetX)
    })
    .toBeLessThan(3)
  await window.mouse.up()
  await expect(position).toHaveText('0:02')
})

test('clips: pegar encima de otro clip lo pone después, sin encimarlos', async () => {
  const wav = join(sandbox.userData, '..', 'encimar.wav')
  writeWav(wav, 2)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  const track = window.getByRole('group', { name: 'Pista encimar.wav' })
  await expect(track.getByTestId('clip')).toHaveCount(1)

  // Con el cursor en 0:00, pegar en la misma pista caería encima del clip: el motor lo acomoda después.
  await track.getByTestId('clip').click()
  await window.keyboard.press('Control+c')
  // Copiar le pide el clip al motor (asíncrono); sin ninguna señal en pantalla, se espera un momento.
  await window.waitForTimeout(500)
  await window.keyboard.press('Control+v')
  await expect(track.getByTestId('clip')).toHaveCount(2)
  await expect(window.getByText('/ 0:04')).toBeVisible()
  const [first, second] = await Promise.all(
    [0, 1].map(async (i) => (await track.getByTestId('clip').nth(i).boundingBox())!)
  )
  expect(second.x).toBeGreaterThanOrEqual(first.x + first.width - 1)
})

test('edición: cortar, deshacer, rehacer, silenciar y borrar', async () => {
  const wav = join(sandbox.userData, '..', 'edicion.wav')
  writeWav(wav, 3)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  const background = (): Promise<string> =>
    window.getByTestId('clip').evaluate((element) => getComputedStyle(element).backgroundImage)
  expect(await background()).toBe('none')
  await window.getByTestId('clip').click()
  // Seleccionado: el degradado de la miniatura de un proyecto con el cursor encima.
  await expect(window.getByTestId('clip')).toHaveAttribute('aria-pressed', 'true')
  expect(await background()).toContain('linear-gradient')
  await window.evaluate(() =>
    (globalThis as unknown as { engine: { seek(seconds: number): Promise<unknown> } }).engine.seek(
      1
    )
  )
  await window.getByRole('button', { name: 'Cortar', exact: true }).click()
  await expect(window.getByTestId('clip')).toHaveCount(2)
  await window.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(window.getByTestId('clip')).toHaveCount(1)
  await window.keyboard.press('Control+y')
  await expect(window.getByTestId('clip')).toHaveCount(2)
  await window.getByRole('button', { name: 'Silenciar edicion.wav' }).click()
  await expect(window.getByRole('button', { name: 'Silenciar edicion.wav' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await window.getByTestId('clip').first().click()
  await window.getByRole('button', { name: 'Borrar clip' }).click()
  await expect(window.getByTestId('clip')).toHaveCount(1)
  await window.keyboard.press('Control+z')
  await expect(window.getByTestId('clip')).toHaveCount(2)
})

test('copiar y pegar: un clip se pega en otro proyecto con su audio y se puede deshacer', async () => {
  const wav = join(sandbox.userData, '..', 'copiar.wav')
  writeWav(wav, 2)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  await window.getByTestId('clip').click()
  await window.keyboard.press('Control+c')

  await window.getByRole('button', { name: 'Nuevo proyecto' }).click()
  await expect(heading('Proyecto sin título 2')).toBeVisible()
  await expect(window.getByTestId('clip')).toHaveCount(0)
  await window.keyboard.press('Control+v')

  const track = window.getByRole('group', { name: 'Pista Pista 1' })
  await expect(track.getByTestId('clip')).toContainText('copiar.wav')
  await expect(window.getByText('/ 0:02')).toBeVisible()
  expect(
    existsSync(join(sandbox.saveFolder, 'Proyecto sin título 2.sgproj', 'audio', 'copiar.wav'))
  ).toBe(true)

  await window.keyboard.press('Control+z')
  await expect(window.getByTestId('clip')).toHaveCount(0)
})

test('edición: zoom, scroll y arrastre entre pistas conservan la posición', async () => {
  const wav = join(sandbox.userData, '..', 'mover.wav')
  writeWav(wav, 3)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  await expect(window.getByTestId('clip')).toHaveCount(1)
  await window.getByRole('button', { name: 'Agregar pista' }).click()
  const lane = window.getByRole('group', { name: 'Pista Pista 2' })
  await expect(lane).toBeVisible()
  // Las lupas: + hasta el zoom máximo (8×).
  const zoomIn = window.getByRole('button', { name: 'Acercar' })
  while (await zoomIn.isEnabled()) await zoomIn.click()
  await expect(window.getByRole('button', { name: 'Alejar' })).toBeEnabled()
  const clip = window.getByTestId('clip')
  const source = await clip.boundingBox()
  const target = await lane.boundingBox()
  if (!source || !target) throw Error('No se encontró el clip o la pista')
  await window.mouse.move(source.x + 10, source.y + 10)
  await window.mouse.down()
  await window.mouse.move(source.x + 30, source.y + 15, { steps: 5 })
  await window.mouse.move(source.x + 120, target.y + 25, { steps: 10 })
  await window.mouse.up()
  await expect(lane.getByTestId('clip')).toHaveCount(1)
  await expect(
    window.getByRole('group', { name: 'Pista mover.wav' }).getByTestId('clip')
  ).toHaveCount(0)
  const scrolled = await lane.evaluate((element) => {
    let ancestor = element.parentElement
    while (ancestor && getComputedStyle(ancestor).overflowX !== 'auto')
      ancestor = ancestor.parentElement
    if (!ancestor) return false
    ancestor.scrollLeft = 200
    return ancestor.scrollLeft > 0
  })
  expect(scrolled).toBe(true)
  await window.keyboard.press('Control+z')
  await expect(
    window.getByRole('group', { name: 'Pista mover.wav' }).getByTestId('clip')
  ).toHaveCount(1)
})

test('grabar: Grabar audio → Grabando → ¿Suena bien? → Usar', async () => {
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await expect(heading('Proyecto sin título')).toBeVisible()

  await window.getByRole('button', { name: 'Grabar una pista' }).click()
  await expect(window.getByRole('dialog', { name: 'Grabar audio' })).toBeVisible()
  await window.getByRole('button', { name: 'Comenzar a grabar' }).click()

  // El motor graba la entrada simulada: el cronómetro avanza y el anillo reacciona al tono.
  await expect(window.getByRole('dialog', { name: 'Grabando audio' })).toBeVisible()
  await expect(window.getByRole('timer')).toHaveText('0:01', { timeout: 5000 })
  await expect
    .poll(async () => Number(await window.getByTestId('level-ring').getAttribute('data-level')))
    .toBeGreaterThan(0.2)
  await window.getByRole('button', { name: 'Detener la grabación' }).click()

  // ¿Suena bien?: la toma se reproduce sola y dura lo que se grabó.
  await expect(window.getByRole('dialog', { name: '¿Suena bien?' })).toBeVisible()
  await expect(window.getByTestId('preview-time')).toHaveText(/ \/ 0:0[12]$/)
  await expect(window.getByRole('button', { name: 'Pausar' })).toBeVisible()

  await window.getByRole('button', { name: 'Usar', exact: true }).click()
  await expect(window.getByRole('dialog')).toHaveCount(0)
  const track = window.getByRole('group', { name: 'Pista Grabación' })
  await expect(track.getByTestId('clip')).toBeVisible()
  expect(
    existsSync(join(sandbox.saveFolder, 'Proyecto sin título.sgproj', 'audio', 'Grabación.wav'))
  ).toBe(true)
  await expect(window.getByText(/\/ 0:0[12]$/)).toBeVisible()
})

test('grabar: descartar y regrabar no deja nada en el proyecto', async () => {
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await window.getByRole('button', { name: 'Grabar una pista' }).click()
  await window.getByRole('button', { name: 'Comenzar a grabar' }).click()
  await expect(window.getByRole('timer')).toHaveText('0:00')
  await window.getByRole('button', { name: 'Detener la grabación' }).click()
  await expect(window.getByRole('dialog', { name: '¿Suena bien?' })).toBeVisible()

  await window.getByRole('button', { name: 'descartar y regrabar' }).click()
  await expect(window.getByRole('dialog', { name: 'Grabar audio' })).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(window.getByRole('dialog')).toHaveCount(0)

  await expect(window.getByTestId('clip')).toHaveCount(0)
  // La carpeta audio/ del proyecto sigue vacía: la toma nunca llegó ahí.
  expect(readdirSync(join(sandbox.saveFolder, 'Proyecto sin título.sgproj', 'audio'))).toEqual([])
})

test('elegir sonidos: escuchar la Biblioteca y usar varios', async () => {
  test.skip(api === null, 'Usa la Biblioteca del servidor falso')
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await window.getByRole('button', { name: 'Elige un sonido' }).click()
  const chooser = window.getByRole('dialog', { name: 'Elegir sonidos' })
  await expect(chooser.getByRole('region', { name: 'Efectos' })).toBeVisible()

  // La barra de arriba cabe en el modal: "Tus audios" no pasa del margen derecho (donde acaba "Usar").
  const mine = await chooser.getByRole('radio', { name: 'Tus audios' }).boundingBox()
  const use = await chooser.getByRole('button', { name: 'Usar' }).boundingBox()
  expect(mine!.x + mine!.width).toBeLessThanOrEqual(use!.x + use!.width + 1)

  // ▶ baja el audio del servidor y suena en el motor real; al terminar (1.5 s) regresa a ▶.
  await chooser.getByRole('button', { name: 'Escuchar Campanita' }).click()
  await expect(chooser.getByRole('button', { name: 'Pausar Campanita' })).toBeVisible()
  await expect(chooser.getByRole('button', { name: 'Escuchar Campanita' })).toBeVisible({
    timeout: 5000
  })

  await chooser.getByRole('checkbox', { name: 'Elegir Click' }).check()
  await chooser.getByRole('checkbox', { name: 'Elegir Piano tranquilo' }).check()
  await chooser.getByRole('button', { name: 'Usar (2)' }).click()

  // Las pistas se llaman como el sonido.
  await expect(window.getByRole('group', { name: 'Pista Click.wav' })).toBeVisible()
  await expect(window.getByRole('group', { name: 'Pista Piano tranquilo.wav' })).toBeVisible()
  const audio = join(sandbox.saveFolder, 'Proyecto sin título.sgproj', 'audio')
  expect(existsSync(join(audio, 'Click.wav'))).toBe(true)
  expect(existsSync(join(audio, 'Piano tranquilo.wav'))).toBe(true)
  await expect(window.getByText('/ 0:02')).toBeVisible()
  expect(api?.requests).toContain('GET /library/sounds/504/audio')
})

test('cuenta: crear, subir a Tus audios, publicar y seguir con sesión al reabrir', async () => {
  const email = `ana-${Date.now()}@ejemplo.com`

  // Sin sesión, la barra lateral invita a iniciarla.
  await window.getByRole('link', { name: /Iniciar sesión/ }).click()
  await window.getByRole('button', { name: 'Crear una cuenta' }).click()
  const form = window.getByRole('form', { name: 'Crear cuenta' })
  await form.getByLabel('Nombre').fill('Ana López')
  await form.getByLabel('Correo').fill(email)
  await form.getByLabel('Contraseña').fill('secreto123')
  await form.getByRole('button', { name: 'Crear cuenta' }).click()
  await expect(window.getByRole('form', { name: 'Tu cuenta' })).toContainText(email)
  await expect(window.getByRole('link', { name: /Ana López/ })).toBeVisible()

  // La Biblioteca viene del servidor.
  await menu().getByRole('link', { name: 'Sonidos' }).click()
  if (api)
    await expect(
      window.getByRole('region', { name: 'En tendencia' }).getByText('Campanita')
    ).toBeVisible()

  // Subir un audio con "Elegir archivo" (diálogo simulado).
  const wav = join(sandbox.userData, '..', 'Saludo.wav')
  writeWav(wav, 1)
  await window.getByRole('radio', { name: 'Tus audios' }).click()
  await mockOpenDialog([wav])
  await window.getByRole('button', { name: 'Elegir archivo' }).click()
  const unpublished = window.getByRole('region', { name: 'Tus audios sin publicar' })
  await expect(unpublished.getByText('Saludo')).toBeVisible()
  if (api) expect(api.sounds().map((sound) => sound.fileName)).toContain('Saludo.wav')

  // Escucharlo lo baja del servidor y suena en el motor.
  await unpublished.getByRole('button', { name: 'Escuchar Saludo' }).click()
  await expect(unpublished.getByRole('button', { name: 'Pausar Saludo' })).toBeVisible()

  await unpublished.getByRole('button', { name: 'Más opciones de Saludo' }).click()
  await window.getByRole('menuitem', { name: 'Publicar' }).click()
  await expect(
    window.getByRole('region', { name: 'Tus audios publicados' }).getByText('Saludo')
  ).toBeVisible()

  // La sesión se guarda (cifrada) y sigue al volver a abrir la app.
  await app.close()
  await launch()
  await expect(window.getByRole('link', { name: /Ana López/ })).toBeVisible()
  await menu().getByRole('link', { name: 'Sonidos' }).click()
  await window.getByRole('radio', { name: 'Tus audios' }).click()
  await expect(
    window.getByRole('region', { name: 'Tus audios publicados' }).getByText('Saludo')
  ).toBeVisible()
  expect(readFileSync(join(sandbox.userData, 'sesion.json'), 'utf8')).toContain('"encrypted"')

  // Cerrar sesión.
  await window.getByRole('link', { name: /Ana López/ }).click()
  await window.getByRole('tab', { name: 'Mi cuenta' }).click()
  await window.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(window.getByRole('link', { name: /Iniciar sesión/ })).toBeVisible()
})

/** Abre un proyecto desde Mis proyectos (como al volver a abrir la app). */
async function openFromProjects(name: string): Promise<void> {
  await menu().getByRole('link', { name: 'Proyectos' }).click()
  await window.getByRole('button', { name: `Abrir ${name}` }).click()
  await expect(heading(name)).toBeVisible()
}

test('guardar: cerrar la pestaña guarda y el proyecto se vuelve a abrir tal cual', async () => {
  const wav = join(sandbox.userData, '..', 'guardar.wav')
  writeWav(wav, 3)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  await window.getByTestId('clip').click()
  await window.evaluate(() =>
    (globalThis as unknown as { engine: { seek(seconds: number): Promise<unknown> } }).engine.seek(
      1
    )
  )
  await window.getByRole('button', { name: 'Cortar', exact: true }).click()
  await expect(window.getByTestId('clip')).toHaveCount(2)
  await window.getByRole('button', { name: 'Silenciar guardar.wav' }).click()
  await expect(window.getByTestId('save-status')).toHaveText('Cambios sin guardar')

  await tabs().getByRole('button', { name: 'Cerrar Proyecto sin título' }).click()
  const projectJson = join(sandbox.saveFolder, 'Proyecto sin título.sgproj', 'project.json')
  await expect.poll(() => existsSync(projectJson)).toBe(true)

  // Reiniciar la app y abrir el proyecto: mismas pistas, clips y silencio.
  await app.close()
  await launch()
  await openFromProjects('Proyecto sin título')
  await expect(window.getByTestId('clip')).toHaveCount(2)
  await expect(window.getByRole('button', { name: 'Silenciar guardar.wav' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(window.getByText('/ 0:03')).toBeVisible()
  await expect(window.getByTestId('save-status')).toHaveText('Guardado')
})

test('guardar: al cerrar la app se guardan los cambios pendientes', async () => {
  const wav = join(sandbox.userData, '..', 'salir.wav')
  writeWav(wav, 2)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  await expect(window.getByTestId('clip')).toHaveCount(1)

  await app.close()
  await launch()
  await openFromProjects('Proyecto sin título')
  await expect(
    window.getByRole('group', { name: 'Pista salir.wav' }).getByTestId('clip')
  ).toHaveCount(1)
})

test('miniatura: al volver a Inicio, meta.json tiene la duración y los picos de la mezcla', async () => {
  const wav = join(sandbox.userData, '..', 'miniatura.wav')
  writeWav(wav, 2)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  await expect(window.getByTestId('clip')).toHaveCount(1)

  await menu().getByRole('link', { name: 'Inicio' }).click()
  await expect(
    window.getByRole('region', { name: 'Recientes' }).getByText(/0:02 • Modificado/)
  ).toBeVisible()
  const metaPath = join(sandbox.saveFolder, 'Proyecto sin título.sgproj', 'meta.json')
  await expect
    .poll(() => (JSON.parse(readFileSync(metaPath, 'utf8')) as { peaks?: number[] }).peaks?.length)
    .toBe(60)
  const peaks = (JSON.parse(readFileSync(metaPath, 'utf8')) as { peaks: number[] }).peaks
  // El seno de prueba tiene amplitud 0.5.
  expect(Math.max(...peaks)).toBeGreaterThan(0.45)
  expect(Math.max(...peaks)).toBeLessThan(0.55)
})

test('pestañas: cada proyecto conserva su estado y solo suena el activo', async () => {
  const wav = join(sandbox.userData, '..', 'pestanas.wav')
  writeWav(wav, 3)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  await expect(window.getByTestId('clip')).toHaveCount(1)
  await window.evaluate(() =>
    (globalThis as unknown as { engine: { seek(seconds: number): Promise<unknown> } }).engine.seek(
      1.5
    )
  )
  await expect(window.getByTestId('transport-position')).toHaveText('0:01')
  await window.getByRole('button', { name: 'Reproducir' }).click()

  // Un segundo proyecto en otra pestaña: vacío, y el primero deja de sonar.
  await window.getByRole('button', { name: 'Nuevo proyecto' }).click()
  await expect(heading('Proyecto sin título 2')).toBeVisible()
  await expect(window.getByTestId('clip')).toHaveCount(0)
  // Si el primero siguiera sonando, en 2 s llegaría al final (0:03).
  await window.waitForTimeout(2000)

  // De regreso, el primero sigue con su clip, en pausa y con el cursor donde quedó.
  await tabs().getByRole('tab', { name: 'Proyecto sin título', exact: true }).click()
  await expect(window.getByTestId('clip')).toHaveCount(1)
  await expect(window.getByRole('button', { name: 'Reproducir' })).toBeVisible()
  await expect(window.getByTestId('transport-position')).toHaveText(/^0:0[12]$/)
})

/** Abre una herramienta de la barra de íconos si está cerrada. */
async function openTool(name: string): Promise<void> {
  const button = window.getByRole('toolbar', { name: 'Herramientas' }).getByRole('button', {
    name,
    exact: true
  })
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
}

test('herramientas: volumen, fades y efectos se deshacen y se guardan al reabrir', async () => {
  const wav = join(sandbox.userData, '..', 'herramientas.wav')
  writeWav(wav, 3)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await mockOpenDialog([wav])
  await window.getByRole('button', { name: 'Elige un sonido' }).click()
  await window.getByRole('button', { name: 'Abrir desde tu computadora…' }).click()
  await window.getByTestId('clip').click()
  await openTool('Volumen')
  await window.getByLabel('Volumen (dB)').fill('-6')
  await window.getByRole('button', { name: 'Aplicar volumen', exact: true }).click()
  await expect(window.getByTestId('save-status')).toHaveText('Cambios sin guardar')
  await window.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(window.getByLabel('Volumen (dB)')).toHaveValue('0')
  await window.getByRole('button', { name: 'Rehacer', exact: true }).click()
  await expect(window.getByLabel('Volumen (dB)')).toHaveValue('-6')
  await openTool('Desvanecer')
  await window.getByLabel('Entrada (s)').fill('0.5')
  await window.getByLabel('Salida (s)').fill('1')
  await window.getByLabel('Curva').selectOption('smooth')
  await window.getByRole('button', { name: 'Aplicar desvanecimientos', exact: true }).click()
  await openTool('Efectos')
  await window.getByLabel('Eco (%)').fill('50')
  await window.getByLabel('Reverberación (%)').fill('40')
  await window.getByRole('button', { name: 'Aplicar efectos', exact: true }).click()
  await expect(window.getByRole('button', { name: 'Deshacer', exact: true })).toBeEnabled()
  await window.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(window.getByLabel('Eco (%)')).toHaveValue('0')
  await window.getByRole('button', { name: 'Rehacer', exact: true }).click()
  await expect(window.getByLabel('Eco (%)')).toHaveValue('50')
  await openTool('Velocidad')
  await window.getByLabel('Velocidad (×)').fill('2')
  await window.getByRole('button', { name: 'Aplicar velocidad', exact: true }).click()
  await expect(window.getByLabel('Velocidad (×)')).toHaveValue('2')
  await openTool('Desvanecer')
  await expect(window.getByLabel('Salida (s)')).toHaveValue('0.5')
  await openTool('Velocidad')
  await window.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(window.getByLabel('Velocidad (×)')).toHaveValue('1')
  await window.getByRole('button', { name: 'Rehacer', exact: true }).click()
  await expect(window.getByLabel('Velocidad (×)')).toHaveValue('2')
  await window.getByRole('button', { name: 'Cerrar Proyecto sin título' }).click()
  await menu().getByRole('link', { name: 'Proyectos', exact: true }).click()
  await window.getByRole('button', { name: 'Abrir Proyecto sin título' }).click()
  await window.getByTestId('clip').click()
  await openTool('Volumen')
  await expect(window.getByLabel('Volumen (dB)')).toHaveValue('-6')
  await openTool('Desvanecer')
  await expect(window.getByLabel('Entrada (s)')).toHaveValue('0.25')
  await expect(window.getByLabel('Salida (s)')).toHaveValue('0.5')
  await expect(window.getByLabel('Curva')).toHaveValue('smooth')
  await openTool('Efectos')
  await expect(window.getByLabel('Eco (%)')).toHaveValue('50')
  await expect(window.getByLabel('Reverberación (%)')).toHaveValue('40')
  await window.screenshot({ path: 'test-results/herramientas-etapa7.png' })
  await openTool('Velocidad')
  await expect(window.getByLabel('Velocidad (×)')).toHaveValue('2')
})

test('exportar: Compartir tu audio guarda la mezcla en WAV, FLAC y OGG sin pisar archivos', async () => {
  const wav = join(sandbox.userData, '..', 'exportar.wav')
  writeWav(wav, 3)
  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await importFromComputer([wav])
  await expect(window.getByTestId('clip')).toHaveCount(1)

  const saveFolder = join(sandbox.documents, 'SoundsGood')
  /** Abre Compartir tu audio, exporta y, desde el modal de "¡Listo!", regresa al editor. */
  async function exportAs(
    expected: string,
    options: { format?: string; folder?: string; screenshot?: boolean } = {}
  ): Promise<void> {
    await window.getByRole('button', { name: 'Exportar', exact: true }).click()
    await expect(heading('Compartir tu audio')).toBeVisible()
    await expect(window.getByText('Documentos > SoundsGood')).toBeVisible()
    await expect(window.getByTestId('size-recommended')).toHaveText(/≈ \d/)
    await window.getByLabel('Nombre del archivo').fill('Mi mezcla')
    if (options.folder) {
      await mockOpenDialog([options.folder])
      await window.getByRole('button', { name: 'Cambiar' }).click()
      await expect(window.getByText(options.folder)).toBeVisible()
    }
    if (options.format)
      await window.getByRole('combobox', { name: 'Formato de salida' }).selectOption(options.format)
    await window.getByRole('button', { name: 'Exportar ahora' }).click()

    const done = window.getByRole('dialog', { name: '¡Listo!' })
    await expect(done.getByRole('status')).toContainText(`Se guardó ${expected}`)
    if (options.screenshot) await window.screenshot({ path: 'test-results/exportar-etapa8.png' })
    await done.getByRole('button', { name: 'Volver al editor' }).click()
    await expect(window.getByRole('dialog')).toHaveCount(0)
    await expect(window.getByTestId('clip')).toHaveCount(1)
  }

  // WAV Recomendada: 24 bits estéreo, 3 s.
  await exportAs('Mi mezcla.wav', { screenshot: true })
  const first = readFileSync(join(saveFolder, 'Mi mezcla.wav'))
  expect(first.subarray(0, 4).toString('ascii')).toBe('RIFF')
  expect(Math.abs(first.length - 44 - 3 * 48000 * 2 * 3)).toBeLessThan(100)

  // Con el mismo nombre otra vez: no pisa el anterior.
  await exportAs('Mi mezcla (2).wav')
  expect(existsSync(join(saveFolder, 'Mi mezcla.wav'))).toBe(true)

  // FLAC y OGG en otra carpeta (que todavía no existe).
  const other = join(sandbox.userData, '..', 'Exportados')
  for (const [format, signature] of [
    ['flac', 'fLaC'],
    ['ogg', 'OggS']
  ]) {
    await exportAs(`Mi mezcla.${format}`, { format, folder: other })
    const file = readFileSync(join(other, `Mi mezcla.${format}`))
    expect(file.subarray(0, 4).toString('ascii')).toBe(signature)
  }
  expect(readdirSync(other).sort()).toEqual(['Mi mezcla.flac', 'Mi mezcla.ogg'])
})
