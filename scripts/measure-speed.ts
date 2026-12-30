#!/usr/bin/env node
/**
 * How long each page keeps a phone busy while it loads.
 *
 * Opens pages of the built site in a headless Chromium the size of a phone,
 * with the processor slowed down four times and the network at "slow 4G", as
 * Lighthouse does, and prints the middle of a few runs:
 *   - blocked: total blocking time, the part of every long task beyond 50 ms.
 *              A tap waits this long in all. Lighthouse reads lower: the goal of
 *              300 ms for the slowest page is for its number
 *   - longest: the longest single task, which is the worst wait for one tap
 *   - LCP:     when the largest thing on the page was drawn
 *   - nodes:   elements on the page
 *
 * Numbers from a busy machine run high. Compare runs made one after the other
 * on the same machine, never runs from different ones.
 *
 *   bun run build && PORT=4173 bun run start   # in another terminal
 *   bun run measure-speed                      # the usual pages, 3 runs each
 *   bun run measure-speed --runs 5 /controllers /pixels/ws2812
 *
 * BASE_URL picks another address (default http://localhost:4173).
 */

import { chromium, devices, type Browser } from '@playwright/test';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4173';
const CPU_SLOWDOWN = 4;
// Lighthouse's mobile preset: 150 ms round trips, 1.6 Mbit/s down, 750 kbit/s up
const NETWORK = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
// Work after the page has loaded counts too, but not for ever
const SETTLE_MS = 3000;

const PAGES = [
  '/',
  '/controllers',
  '/pixels',
  '/pixel-ics',
  '/controllers/quinled-dig-uno',
  '/pixels/ws2812',
  '/protocols',
  '/designer',
  '/system-overview',
  '/search?q=ws2812',
];

interface Sample {
  blocked: number;
  longest: number;
  lcp: number;
  nodes: number;
}

interface Seen {
  tasks: number[];
  lcp: number;
}

async function measure(browser: Browser, path: string): Promise<Sample> {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const seen: Seen = { tasks: [], lcp: 0 };
    (window as unknown as { __speed: Seen }).__speed = seen;
    new PerformanceObserver((list) => {
      for (const task of list.getEntries()) seen.tasks.push(task.duration);
    }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((list) => {
      seen.lcp = list.getEntries().at(-1)!.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', NETWORK);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN });

  const response = await page.goto(BASE_URL + path, { waitUntil: 'load' });
  if (!response?.ok()) throw new Error(`${path} answered ${response?.status()}`);
  await page.waitForTimeout(SETTLE_MS);
  const { tasks, lcp, nodes } = await page.evaluate(() => ({
    ...(window as unknown as { __speed: Seen }).__speed,
    nodes: document.getElementsByTagName('*').length,
  }));
  await context.close();
  return {
    blocked: tasks.reduce((sum, ms) => sum + Math.max(0, ms - 50), 0),
    longest: Math.max(0, ...tasks),
    lcp,
    nodes,
  };
}

function median(values: number[]): number {
  return Math.round(values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!);
}

async function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--runs');
  const runs = at === -1 ? 3 : Number(args.splice(at, 2)[1]);
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs takes a number of runs');
  const pages = args.length > 0 ? args : PAGES;

  const browser = await chromium.launch();
  console.log('| Page | Blocked | Longest task | LCP | Nodes |');
  console.log('| --- | ---: | ---: | ---: | ---: |');
  for (const path of pages) {
    const samples: Sample[] = [];
    for (let i = 0; i < runs; i++) samples.push(await measure(browser, path));
    const of = (key: keyof Sample) => median(samples.map((s) => s[key]));
    console.log(
      `| ${path} | ${of('blocked')} ms | ${of('longest')} ms | ${of('lcp')} ms | ${of('nodes')} |`
    );
  }
  await browser.close();
}

await main();
