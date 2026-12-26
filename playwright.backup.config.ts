import { defineConfig, devices } from '@playwright/test';
import { siteBase } from './scripts/site-base';

// Tests in e2e-backup/ run against a build for the GitHub Pages backup, which
// lives in a folder of its host:
//
//   SITE_BASE=/awesomeled.xyz/ bun run build
//   SITE_BASE=/awesomeled.xyz/ bun run test:backup
//
// E2E_BACKUP_PORT keeps parallel checkouts on one machine apart.
const PORT = Number(process.env.E2E_BACKUP_PORT) || 4174;
const ORIGIN = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e-backup',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: 'list',
  use: {
    baseURL: ORIGIN,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'bun scripts/serve-build.ts',
    env: { PORT: String(PORT), SITE_BASE: siteBase() },
    url: ORIGIN + siteBase(),
    reuseExistingServer: !process.env.CI,
  },
});
