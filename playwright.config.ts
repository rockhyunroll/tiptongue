import { defineConfig, devices } from '@playwright/test';

// Most tests start as a learner who has finished setup (Phase 5): `setup` goes through it once in the real UI,
// with the default choices, and saves that browser state. Setup tests themselves start from a blank browser.
const onboarded = 'playwright/.auth/onboarded.json';

// The submission build leaves the video experiments out (D-058); their tests run against a second build with
// VITE_VIDEOS=1 on another port.
const VIDEO_SPECS = /(clips|lessons)\.spec\.ts/;
const videosURL = 'http://localhost:4174';
const videosOnboarded = 'playwright/.auth/onboarded-videos.json';

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: 'http://localhost:4173' },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/, use: devices['Desktop Chrome'] },
    { name: 'desktop', testIgnore: VIDEO_SPECS, use: { ...devices['Desktop Chrome'], storageState: onboarded }, dependencies: ['setup'] },
    { name: 'mobile', testIgnore: VIDEO_SPECS, use: { ...devices['Pixel 7'], storageState: onboarded }, dependencies: ['setup'] },
    { name: 'setup-videos', testMatch: /.*\.setup\.ts/, use: { ...devices['Desktop Chrome'], baseURL: videosURL } },
    {
      name: 'videos-desktop',
      testMatch: VIDEO_SPECS,
      use: { ...devices['Desktop Chrome'], baseURL: videosURL, storageState: videosOnboarded },
      dependencies: ['setup-videos'],
    },
    {
      name: 'videos-mobile',
      testMatch: VIDEO_SPECS,
      use: { ...devices['Pixel 7'], baseURL: videosURL, storageState: videosOnboarded },
      dependencies: ['setup-videos'],
    },
  ],
  webServer: [
    {
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: false,
      env: { VITE_SAMPLE: '1' },
    },
    {
      command: 'npx vite build --outDir dist-videos && npx vite preview --outDir dist-videos --port 4174 --strictPort --bypass-lock',
      url: videosURL,
      reuseExistingServer: false,
      env: { VITE_SAMPLE: '1', VITE_VIDEOS: '1' },
    },
  ],
});
