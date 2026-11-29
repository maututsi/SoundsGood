import { _electron as electron, expect, test } from '@playwright/test'
import { resolve } from 'path'

const editorDir = resolve(__dirname, '..')

test('la app abre y muestra la versión del motor de audio', async () => {
  // Si ELECTRON_RUN_AS_NODE quedara definida, Electron arrancaría como Node y no abriría ventana.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== 'ELECTRON_RUN_AS_NODE'
    )
  )

  const app = await electron.launch({ args: ['.'], cwd: editorDir, env })

  try {
    const window = await app.firstWindow()

    await expect(window.getByRole('heading', { name: 'Sounds Good' })).toBeVisible()
    await expect(window.getByTestId('engine-status')).toHaveText(
      /^Motor de audio \d+\.\d+\.\d+ · JUCE v\d+\.\d+\.\d+$/
    )
  } finally {
    await app.close()
  }
})
