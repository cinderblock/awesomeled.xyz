/**
 * Price check tests: reading shops' price data, comparing it with the recorded
 * price, and a full run of the CLI against a local shop.
 *
 *   bun run test:unit
 */

import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import {
  amountOf,
  compare,
  daysOld,
  lcscTiers,
  pageFigure,
  printed,
  readPage,
  readShopify,
  readWaytek,
  rewrite,
} from '../../scripts/check-prices';

const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

test('amountOf reads either decimal mark, and nothing from text or zero', () => {
  expect(amountOf('1,234.50')).toBe(1234.5);
  expect(amountOf('1.234,50 €')).toBe(1234.5);
  expect(amountOf('29,95')).toBe(29.95);
  expect(amountOf('1,250')).toBe(1250);
  expect(amountOf('$15.')).toBe(15);
  expect(amountOf(0)).toBeNull();
  expect(amountOf('Call us')).toBeNull();
});

describe('readPage', () => {
  test('takes offers from JSON-LD, not from related products', () => {
    const html = ld({
      '@graph': [
        {
          '@type': 'Product',
          offers: { '@type': 'Offer', price: '24.95', priceCurrency: 'USD' },
          isRelatedTo: [{ '@type': 'Product', offers: { '@type': 'Offer', price: '3' } }],
        },
        { '@type': 'ItemList', itemListElement: [{ '@type': 'Offer', price: 7 }] },
      ],
    });
    expect(readPage(html)).toEqual({ offers: [{ amount: 24.95, currency: 'USD' }] });
  });

  test('a price inside a specification takes the offer around it for its currency', () => {
    const html = ld({
      '@type': 'Offer',
      priceCurrency: 'EUR',
      priceSpecification: [{ '@type': 'UnitPriceSpecification', price: '39.90' }],
    });
    expect(readPage(html).offers).toEqual([{ amount: 39.9, currency: 'EUR' }]);
  });

  test('reads meta tags, microdata, and WooCommerce variations', () => {
    const meta =
      '<meta content="GBP" property="product:price:currency"><meta property="product:price:amount" content="6.95">';
    expect(readPage(meta).offers).toEqual([{ amount: 6.95, currency: 'GBP' }]);
    const micro = `<span itemprop="price" content='12.00'>$12</span>`;
    expect(readPage(micro).offers).toEqual([{ amount: 12, currency: undefined }]);
    const woo = `<form data-product_variations="[{&quot;display_price&quot;:18},{&quot;display_price&quot;:21.5}]">`;
    expect(readPage(woo).offers.map((o) => o.amount)).toEqual([18, 21.5]);
  });

  test('notices a discontinued product, and survives broken JSON', () => {
    const gone = ld({
      '@type': 'Offer',
      price: 5,
      availability: 'https://schema.org/Discontinued',
    });
    expect(readPage(gone).gone).toBe(true);
    const broken = '<script type="application/ld+json">{"price": 5,}</script>';
    expect(readPage(broken)).toEqual({ offers: [] });
  });
});

test('readShopify lists every variant, and knows when it is not a product', () => {
  const product = { variants: [{ price: '83.00', price_currency: 'USD' }, { price: '128.00' }] };
  expect(readShopify({ product })?.offers.map((o) => o.amount)).toEqual([83, 128]);
  expect(readShopify({ errors: 'Not Found' })).toBeNull();
});

describe('readWaytek', () => {
  const pricing = (result: object) => ({ realTimePricingResults: [result] });
  const breaks = (...prices: number[]) =>
    pricing({
      unitRegularPrice: 1,
      unitRegularBreakPrices: prices.map((breakPrice) => ({ breakPrice })),
    });
  const tiers = [
    { qty: 1, price: 7.41 },
    { qty: 10, price: 7.02 },
  ];

  test('lists every quantity price, or the only one', () => {
    const amountsOf = (json: unknown) => readWaytek({}, json).offers.map((o) => o.amount);
    expect(amountsOf(breaks(0.51, 0.51, 0.45))).toEqual([0.51, 0.45]);
    expect(amountsOf(pricing({ unitRegularPrice: 50.4, unitRegularBreakPrices: null }))).toEqual([
      50.4,
    ]);
    expect(amountsOf({})).toEqual([]);
  });

  test('knows what is no longer sold', () => {
    expect(readWaytek({ isDiscontinued: true }, breaks(1)).gone).toBe(true);
    expect(readWaytek({ isDiscontinued: false }, breaks(1)).gone).toBe(false);
  });

  test('one tier that moved is a change, not a tier the page left out', () => {
    expect(compare(tiers, readWaytek({}, breaks(7.41, 7.02, 6.63))).verdict).toBe('same');
    expect(compare(tiers, readWaytek({}, breaks(7.41, 6.5, 6.1))).verdict).toBe('changed');
  });
});

describe('compare', () => {
  const page = (...amounts: number[]) => ({
    offers: amounts.map((amount) => ({ amount, currency: 'USD' })),
  });

  test('a recorded price still on the page is the same, whatever else is there', () => {
    expect(compare(83, page(83, 128)).verdict).toBe('same');
    expect(compare({ amount: 5, max: 9 }, page(5, 9)).verdict).toBe('same');
  });

  test('says what is recorded and what the page has', () => {
    const versions = [
      { name: 'Board', price: 83 },
      { name: 'Kit', price: 120 },
    ];
    expect(compare(versions, page(83, 128))).toEqual({
      verdict: 'changed',
      detail: 'recorded $120, page has $83, $128',
    });
  });

  test("another currency's price is not a change", () => {
    const { verdict, detail } = compare({ amount: 83, currency: 'EUR' }, page(83));
    expect(verdict).toBe('unread');
    expect(detail).toBe('prices only in USD, recorded in EUR');
  });

  test('quantity tiers may be printed in a table', () => {
    const tiers = [
      { qty: 1, price: 2.7 },
      { qty: 10, price: 2.45 },
      { qty: 100, price: 1.9 },
    ];
    const table = '<td>$2.70</td><td>$2.45</td><td>$1.90</td>';
    expect(compare(tiers, page(2.7), table).verdict).toBe('same');
    expect(compare(tiers, page(), table).verdict).toBe('same');
    // Two figures could be anything on the page
    expect(compare(tiers.slice(0, 2), page(), table).verdict).toBe('unread');
    expect(compare(tiers, page(2.9), '<td>$2.90</td><td>$2.45</td>').verdict).toBe('changed');
  });
});

test('a sale is not a change while the regular price is there', () => {
  const shopify = { variants: [{ price: '99.00', compare_at_price: '129.00' }] };
  expect(compare(129, readShopify({ product: shopify })!).verdict).toBe('same');
  const offers = [{ amount: 36.98, currency: 'USD' }];
  expect(compare(49.98, { offers }, '<s>$49.98</s> $36.98').verdict).toBe('same');
  expect(compare(49.98, { offers }, 'model 49.98').verdict).toBe('changed');
  // Dearer now than recorded: the old figure may still be about, but it's old
  expect(compare(29.98, { offers }, '<s>$29.98</s>').verdict).toBe('changed');
});

test('packs, small drifts, and tiers the page only half shows', () => {
  const offers = [{ amount: 4.75, currency: 'USD' }];
  expect(compare([{ qty: 5, price: 0.95 }], { offers }).verdict).toBe('same');
  expect(compare(4.7, { offers }).verdict).toBe('close');
  const tiers = [
    { qty: 1, price: 4.75 },
    { qty: 1000, price: 1.9 },
  ];
  expect(compare(tiers, { offers }).verdict).toBe('unread');
});

test('versions the page leaves to a script are not a change', () => {
  const versions = [
    { name: 'Board', price: 16.99 },
    { name: 'With PoE', price: 20.99 },
  ];
  const one = { offers: [{ amount: 16.99, currency: 'USD' }] };
  expect(compare(versions, one).verdict).toBe('unread');
});

test("pageFigure finds the page's own figure in the notes", () => {
  const notes = 'Without VAT: the page shows €25.00, with 20%';
  expect(pageFigure(notes)).toEqual({ amount: 25, currency: 'EUR' });
  expect(pageFigure('A 4 x 10 ft roll is $116')).toBeNull();
  expect(pageFigure(undefined)).toBeNull();
});

test('printed matches the whole figure only', () => {
  expect(printed('<b>$1,250.00</b>', 1250)).toBe(true);
  expect(printed('0.8250 each', 0.825)).toBe(true);
  expect(printed('10.825', 0.825)).toBe(false);
  expect(printed('0.8251', 0.825)).toBe(false);
  expect(printed('12.50', 12)).toBe(false);
});

test('lcscTiers takes the step each quantity falls in', () => {
  const ladder = [
    { qty: 100, price: 0.04 },
    { qty: 10, price: 0.05 },
    { qty: 1000, price: 0.03 },
  ];
  expect(lcscTiers([10, 500, 1000], ladder)).toEqual([0.05, 0.04, 0.03]);
  expect(lcscTiers([1, 100], ladder)).toBeNull();
});

test('daysOld counts a month without a day from its first', () => {
  expect(daysOld('2026-12-01', '2026-12-30')).toBe(29);
  expect(daysOld('2026-11', '2026-12-01')).toBe(30);
});

test('rewrite changes the date and the figures, and nothing else', () => {
  const before = [
    'name: Part # a comment',
    'price:',
    '  - qty: 10',
    '    price: 0.05',
    '    sku: ABC',
    '  - qty: 100',
    '    price: 0.04',
    '    sku: ABC',
    'price_source:',
    '  part: C1',
    "  retrieved: '2026-01-02'",
    '  vendor: LCSC',
    'notes: "kept   as written"',
    '',
  ].join('\r\n');
  const after = before
    .replace('0.05', '0.06')
    .replace('0.04', '0.045')
    .replace('2026-01-02', '2026-12-30');
  expect(rewrite(before, '2026-12-30', [0.06, 0.045])).toBe(after);
});

test('a run reports what changed and writes only what it may', async () => {
  const shop: Record<string, string> = {
    '/same': ld({ '@type': 'Offer', price: 24.95, priceCurrency: 'USD' }),
    '/changed': ld({ '@type': 'Offer', price: 30, priceCurrency: 'USD' }),
    '/bare': '<p>Only $24.95!</p>',
    '/kit': ld({ '@type': 'Offer', price: 60, priceCurrency: 'USD' }),
    '/products/board.json': JSON.stringify({ product: { variants: [{ price: '24.95' }] } }),
    '/waytek/v1/catalogpages': JSON.stringify({ productId: 'w1' }),
    '/waytek/v2/products/w1': JSON.stringify({ isDiscontinued: false }),
    '/waytek/v1/realtimepricing': JSON.stringify({
      realTimePricingResults: [{ unitRegularPrice: 24.95 }],
    }),
    '/lcsc': JSON.stringify({
      result: {
        productCycle: 'normal',
        stockNumber: 5,
        productPriceList: [
          { ladder: 10, productPrice: '0.0600' },
          { ladder: 100, productPrice: '0.0400' },
        ],
      },
    }),
  };
  const server = Bun.serve({
    port: 0,
    fetch: (req) => {
      const body = shop[new URL(req.url).pathname];
      return body ? new Response(body) : new Response('gone', { status: 404 });
    },
  });
  const base = `http://localhost:${server.port}`;
  const dir = mkdtempSync(join(tmpdir(), 'prices-'));
  const pixels = join(dir, 'database', 'pixels');
  const entry = (name: string, url: string, retrieved: string, price = 'price: 24.95') =>
    `name: ${name}\n${price}\nprice_source:\n  part: C1\n  retrieved: '${retrieved}'\n  url: ${url}\n`;
  const tiers = 'price:\n  - qty: 10\n    price: 0.05\n  - qty: 100\n    price: 0.04';
  const files: Record<string, string> = {
    same: entry('Same', `${base}/same`, '2020-01-02'),
    recent: entry('Recent', `${base}/same`, '2999-01-01'),
    shopify: entry('Shopify', `${base}/products/board`, '2020-01-02'),
    changed: entry('Changed', `${base}/changed`, '2020-01-02'),
    versions: entry(
      'Versions',
      `${base}/same`,
      '2020-01-02',
      `price:\n  - name: Board\n    price: 24.95\n  - name: Kit\n    price: 60\n    url: ${base}/kit`
    ),
    bare: entry('Bare', `${base}/bare`, '2020-01-02'),
    missing: entry('Missing', `${base}/404`, '2020-01-02'),
    old: `status: discontinued\n${entry('Old', `${base}/changed`, '2020-01-02')}`,
    waytek: entry('Waytek', 'https://www.waytekwire.com/product/holder', '2020-01-02'),
    part: entry('Part', 'https://www.lcsc.com/product-detail/C1.html', '2999-01-01', tiers),
  };
  try {
    mkdirSync(pixels, { recursive: true });
    for (const [id, text] of Object.entries(files)) writeFileSync(join(pixels, `${id}.yaml`), text);
    const read = (id: string) => readFileSync(join(pixels, `${id}.yaml`), 'utf-8');
    const run = async (...args: string[]) => {
      const script = resolve(import.meta.dirname, '../../scripts/check-prices.ts');
      const env = {
        ...process.env,
        PRICE_GAP_MS: '0',
        LCSC_API: `${base}/lcsc`,
        WAYTEK_API: `${base}/waytek`,
      };
      const proc = Bun.spawn(['bun', script, 'pixels', ...args], {
        cwd: dir,
        env,
        stdout: 'pipe',
      });
      const out = await new Response(proc.stdout).text();
      expect(await proc.exited).toBe(0);
      return out;
    };

    const report = await run();
    expect(report).toContain('pixels/changed.yaml: recorded $24.95, page has $30');
    expect(report).toContain('pixels/part.yaml: 0.05 / 0.04 is now 0.06 / 0.04');
    expect(report).toContain('1 × localhost: no price data in the page');
    expect(report).toContain('1 × localhost: HTTP 404');
    expect(report).toContain('shops: 6 confirmed | 0 within 2% | 1 changed | 0 gone | 2 not read');
    for (const [id, text] of Object.entries(files)) expect(read(id)).toBe(text);

    expect(await run('--write')).toContain('5 entries updated');
    const today = new Date().toLocaleDateString('en-CA');
    for (const id of ['same', 'shopify', 'versions', 'waytek']) {
      expect(read(id)).toBe(files[id].replace('2020-01-02', today));
    }
    expect(read('part')).toBe(files.part.replace('0.05', '0.06').replace('2999-01-01', today));
    for (const id of ['recent', 'changed', 'bare', 'missing', 'old']) {
      expect(read(id)).toBe(files[id]);
    }
  } finally {
    server.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
});
