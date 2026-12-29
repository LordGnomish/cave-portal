import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    browserName: 'chromium',
    serviceWorkers: 'block',
    screenshot: 'off',
    trace: 'off',
    video: 'off'
  },
  webServer: {
    command: 'python3 -I deployment/headers.py generate build build/headers.json && python3 -I deployment/headers.py serve build build/headers.json',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 15000
  }
});
