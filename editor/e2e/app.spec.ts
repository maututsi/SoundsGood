import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { resolve } from 'path'

const editorDir = resolve(__dirname, '..')

let app: ElectronApplication
let window: Page

test.beforeEach(async () => {
  // Si ELECTRON_RUN_AS_NODE quedara definida, Electron arrancaría como Node y no abriría ventana.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== 'ELECTRON_RUN_AS_NODE'
    )
  )
  app = await electron.launch({ args: ['.'], cwd: editorDir, env })
  window = await app.firstWindow()
})

test.afterEach(async () => {
  await app.close()
})

test('la app abre en Inicio y el motor de audio responde', async () => {
  await expect(
    window.getByRole('heading', { level: 1, name: '¿Qué quieres crear hoy?' })
  ).toBeVisible()
  await expect(window.getByRole('alert')).toHaveCount(0)

  await window.getByRole('link', { name: /Cuenta y configuración/ }).click()
  await window.getByRole('tab', { name: 'Audio y micrófono' }).click()
  await expect(window.getByTestId('engine-status')).toHaveText(
    /^\d+\.\d+\.\d+ · JUCE v\d+\.\d+\.\d+$/
  )
})

test('se puede recorrer todo el menú lateral', async () => {
  const menu = window.getByRole('navigation', { name: 'Menú principal' })

  for (const [link, heading] of [
    ['Proyectos', 'Mis Proyectos'],
    ['Sonidos', 'Sonidos'],
    ['Papelera', 'Papelera'],
    ['Inicio', '¿Qué quieres crear hoy?']
  ]) {
    await menu.getByRole('link', { name: link }).click()
    await expect(window.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expect(menu.getByRole('link', { name: link })).toHaveAttribute('aria-current', 'page')
  }
})

test('crear un proyecto lo abre en una pestaña y al cerrarla pasa a la pestaña vecina', async () => {
  const tabs = window.getByRole('tablist', { name: 'Proyectos abiertos' })

  await window.getByRole('button', { name: /Empezar un proyecto/ }).click()
  await expect(window.getByRole('heading', { level: 1, name: 'Proyecto sin título' })).toBeVisible()
  await expect(tabs.getByRole('tab', { name: 'Proyecto sin título' })).toHaveAttribute(
    'aria-selected',
    'true'
  )

  await tabs.getByRole('button', { name: 'Cerrar Proyecto sin título' }).click()
  await expect(tabs.getByRole('tab', { name: 'Proyecto sin título' })).toHaveCount(0)
  await expect(window.getByRole('heading', { level: 1, name: 'Episodio 2' })).toBeVisible()
})
