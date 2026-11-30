import { defineConfig } from 'vitest/config'

// Las pruebas usan la base soundsgood_test y MinIO de docker-compose.yml
// (docker compose up -d db storage). Corren en serie porque comparten la base.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000
  }
})
