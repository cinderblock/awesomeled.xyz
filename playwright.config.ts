import { defineConfig, devices } from '@playwright/test';

// Parallel worktrees each run their own dev server: set E2E_PORT to a port
// nobody else uses, or the tests silently reuse another checkout's server.
// strictPort makes a collision fail loudly instead of drifting to a new port.
const PORT = Number(process.env.E2E_PORT) || 5173;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  // `open: 'never'`: by default a failed local run opens the HTML report in a
  // browser window, on top of whatever the person at the machine is doing.
  // The report is still written (playwright-report/); `bunx playwright
  // show-report` opens it on purpose. `list` prints each test as it finishes.
  reporter: [['list'], ['html', { open: 'never' }]],
  // The dev server compiles a page when it is first opened, which can take
  // longer than the usual 5 seconds on a busy machine.
  expect: { timeout: 15_000 },
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    // Visual mode for debugging: headed with slowMo, so it opens windows on
    // the desktop. Opt-in only (`bun run test:e2e:visual`), never part of a
    // bare `playwright test` run.
    ...(process.env.E2E_VISUAL
      ? [
          {
            name: 'visual',
            use: {
              ...devices['Desktop Chrome'],
              headless: false,
              launchOptions: {
                slowMo: 34,
              },
            },
          },
        ]
      : []),
  ],
  webServer: {
    command: `bun run dev --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
