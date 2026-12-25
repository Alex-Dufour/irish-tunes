import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: { ...devices['iPhone 15'], baseURL: 'http://localhost:4173', locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block' },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: true },
})
