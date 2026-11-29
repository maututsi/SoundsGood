import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve } from 'path'

const editorDir = resolve(__dirname, '..')

/** Carpetas temporales de cada prueba: nunca se tocan los proyectos reales. */
interface Sandbox {
  userData: string
  documents: string
  saveFolder: string
}

let sandbox: Sandbox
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

  app = await electron.launch({ args: ['.'], cwd: editorDir, env })
  window = await app.firstWindow()
  await expect(window.getByRole('navigation', { name: 'Menú principal' })).toBeVisible()
}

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

  await mockOpenDialog([wav])
  await window.getByRole('button', { name: 'Elige un sonido' }).click()

  const track = window.getByRole('group', { name: 'Pista entrevista.wav' })
  await expect(track.getByTestId('clip')).toContainText('entrevista.wav')
  await expect(window.getByText('/ 0:03')).toBeVisible()
  expect(
    existsSync(join(sandbox.saveFolder, 'Proyecto sin título.sgproj', 'audio', 'entrevista.wav'))
  ).toBe(true)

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
