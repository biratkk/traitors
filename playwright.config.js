import { defineConfig, devices } from '@playwright/test'

// Shared-game tests always use the isolated PGlite server in tests/support.
// No hosted Supabase URL or key is read, even when the checkout or CI supplies
// VITE_SUPABASE_* values. The ports can be overridden to run beside another
// local suite.
const appPort = Number(process.env.E2E_APP_PORT || 4176)
const dbPort = Number(process.env.E2E_DB_PORT || 54330)
const appUrl = `http://127.0.0.1:${appPort}`
const localDatabase = `http://127.0.0.1:${dbPort}`
const buildDir = process.env.E2E_BUILD_DIR || 'dist-e2e'

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: appUrl,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'firefox',
      testMatch: [
        'multiplayer.spec.js',
        'guided-ui.spec.js',
        'tv-player.spec.js',
        'tv-mission-pages.spec.js',
        'audio-assets.spec.js',
      ],
      use: { ...devices['Desktop Firefox'] },
    },
  ],
  webServer: [
    {
      command: 'node tests/support/pglite-server.cjs',
      env: { ...process.env, PGLITE_PORT: String(dbPort) },
      url: `${localDatabase}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command:
        `npm run build -- --outDir ${buildDir} && npm run preview -- --outDir ${buildDir} --host 127.0.0.1 --port ${appPort} --strictPort`,
      env: {
        ...process.env,
        VITE_E2E_LEGACY: 'true',
        VITE_SUPABASE_URL: localDatabase,
        VITE_SUPABASE_PUBLISHABLE_KEY: 'local-e2e-key',
      },
      url: appUrl,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
