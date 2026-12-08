import { defineConfig, devices } from '@playwright/test';

// Most tests start as a learner who has finished setup (Phase 5): `setup` goes through it once in the real UI,
// with the default choices, and saves that browser state. Setup tests themselves start from a blank browser.
const onboarded = 'playwright/.auth/onboarded.json';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/, use: devices['Desktop Chrome'] },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], storageState: onboarded }, dependencies: ['setup'] },
    { name: 'mobile', use: { ...devices['Pixel 7'], storageState: onboarded }, dependencies: ['setup'] },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    env: { VITE_SAMPLE: '1' },
  },
});
