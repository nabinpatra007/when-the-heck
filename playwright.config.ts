import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 120000,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4317',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
  },
  webServer: {
    command: 'npm start',
    env: {
      PORT: '4317',
      ACCOUNT_DB_PATH: ':memory:',
      EVENTS_PATH: process.env.EVENTS_PATH || '.local-data/test-events.json',
    },
    url: 'http://127.0.0.1:4317/health',
    reuseExistingServer: false,
  },
});
