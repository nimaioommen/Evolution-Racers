import { defineConfig, devices } from '@playwright/test';

const url = 'http://localhost:4173/Evolution-Racers/';

/** Browser tests against the production build. Run `npm run build` first. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  use: { baseURL: url },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /phone/ },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: /phone/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: /phone/ },
    { name: 'phone', use: { ...devices['iPhone 13'] }, testMatch: /phone/ },
  ],
  webServer: { command: 'npm run preview -- --port 4173 --strictPort', url, reuseExistingServer: !process.env.CI },
});
