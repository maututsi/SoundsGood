import { defineConfig } from '@playwright/test'

// Pruebas de punta a punta contra la app de Electron ya compilada (out/).
// Usa `npm run test:e2e`, que compila el motor y la app antes de correrlas.
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  workers: 1,
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure'
  }
})
