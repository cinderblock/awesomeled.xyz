import { defineConfig, devices } from '@playwright/test';

// Parallel worktrees each run their own dev server: set E2E_PORT to a port
// nobody else uses, or the tests silently reuse another checkout's server.
// strictPort makes a collision fail loudly instead of drifting to a new port.
const PORT = Number(process.env.E2E_PORT) || 5173;
const BASE_URL = `http://localhost:${PORT}`;

// The dev server is what a run starts by itself: nothing to build first, and
// an edit shows up at once. E2E_BUILT=1 runs the same tests on the built site
// (`bun run build` first) instead. CI does, because it is what visitors get
// and a page opens in a fraction of the time.
const BUILT = !!process.env.E2E_BUILT;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 3 : undefined,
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
    // Every browser on an iPhone is WebKit, so the phone tests run there too.
    {
      name: 'iPhone',
      testMatch: 'mobile.test.ts',
      use: { ...devices['iPhone 15'] },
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
    command: BUILT ? 'bun scripts/serve-build.ts' : `bun run dev --port ${PORT} --strictPort`,
    env: { PORT: String(PORT) },
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
