#!/usr/bin/env bun
/**
 * Reads recorded prices again at the page they came from.
 *
 * For every entry with a `price` and a `price_source.url`, on a product that
 * is still sold, it reads the shop's own machine-readable data:
 *   - LCSC: the product API, by `price_source.part`
 *   - Shopify shops: the product's JSON
 *   - Waytek: the store data its own pages load, with every quantity price
 *   - everyone else: schema.org Offers (JSON-LD or microdata), price meta
 *     tags, and WooCommerce's list of variations
 *
 * and reports:
 *   - CHANGED:  the page no longer shows the recorded price. A person looks:
 *               it may be another version, or a price with tax. A sale isn't a
 *               change while the page still shows the regular price
 *               A price recorded another way than the page gives it (without
 *               tax, say) needs "page shows €25" in `price_source.notes`
 *   - GONE:     the shop says the product is no longer sold
 *   - NOT READ: no price data in the page, or the shop refuses scripts
 *
 *   bun run check-prices                 # whole database, report only
 *   bun run check-prices controllers     # one category
 *   bun run check-prices --write         # also update the YAML, below
 *
 * `--write` moves `price_source.retrieved` to today on a price the shop still
 * shows, once it is CONFIRM_AFTER_DAYS old (doing it monthly would touch
 * hundreds of files for little). LCSC's quantity tiers move all the time and
 * can't be mistaken for another version, so new figures are written too. Every
 * other changed price is only reported.
 *
 * Commercial systems (quotes from several places) are not covered;
 * `check-links` lists the old ones.
 *
 * On Windows, run it with Node instead (`node scripts/check-prices.ts`), for
 * the same reason as check-links.
 */

import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { pathToFileURL } from 'url';
import { parse, parseDocument } from 'yaml';
import { CATEGORIES, DB_DIR, entryFiles, renderPreserving } from './migrations/lib.ts';

const HOSTS_AT_ONCE = 8;
const PER_HOST_GAP_MS = Number(process.env.PRICE_GAP_MS ?? 1000);
const TIMEOUT_MS = 20_000;
const USER_AGENT = 'Mozilla/5.0 (compatible; awesomeled-pricecheck/1.0; +https://awesomeled.xyz)';
const LCSC_API = process.env.LCSC_API ?? 'https://wmsc.lcsc.com/ftps/wm/product/detail';
const WAYTEK_API = process.env.WAYTEK_API ?? 'https://www.waytekwire.com/api';

const CONFIRM_AFTER_DAYS = 90;
/** A bigger move than this is more likely another part than another price */
const LCSC_MAX_FACTOR = 3;

/** Street prices: the figure is a range over many sellers, not one page's price */
const MARKETPLACES = [
  'aliexpress.com',
  'aliexpress.us',
  'alibaba.com',
  'amazon.com',
  'ebay.com',
  'ebay.co.uk',
];

/** A dollar price at a shop abroad follows the exchange rate from day to day */
const DRIFT = 0.02;

// --- What a page says -------------------------------------------------------

export interface Offer {
  amount: number;
  currency?: string;
}

export interface Reading {
  offers: Offer[];
  /** Nothing is left out, so a recorded price that isn't here has changed */
  complete?: boolean;
  /** The shop itself says the product is discontinued */
  gone?: boolean;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => v != null && typeof v === 'object' && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);

/** "1,234.50", "1.234,50", "29,95 €" → a number; null for anything else. */
export function amountOf(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== 'string') return null;
  let s = v.replace(/[^\d.,]/g, '').replace(/[.,]+$/, '');
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma > dot && (dot >= 0 || !/,\d{3}$/.test(s))) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }
  const n = s === '' ? NaN : Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** A price, and the regular one it is marked down from. */
const amounts = (...values: unknown[]) => [...new Set(values.flatMap((v) => amountOf(v) ?? []))];

const unescapeHtml = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** Parts of a product's JSON-LD that describe other products. */
const OTHER_PRODUCTS = new Set([
  'isRelatedTo',
  'isSimilarTo',
  'isAccessoryOrSparePartFor',
  'isConsumableFor',
  'itemListElement',
  'review',
]);

function offersIn(node: unknown, out: Reading, currency?: string): void {
  if (Array.isArray(node)) {
    for (const n of node) offersIn(n, out, currency);
    return;
  }
  if (!isObject(node)) return;
  const type = list(node['@type']).join(' ');
  const here = typeof node.priceCurrency === 'string' ? node.priceCurrency : currency;
  if (/Offer|PriceSpecification/.test(type)) {
    for (const key of ['price', 'lowPrice', 'highPrice']) {
      const amount = amountOf(node[key]);
      if (amount != null) out.offers.push({ amount, currency: here });
    }
    if (/Discontinued/i.test(String(node.availability ?? ''))) out.gone = true;
  }
  for (const [key, value] of Object.entries(node)) {
    if (!OTHER_PRODUCTS.has(key)) offersIn(value, out, here);
  }
}

const attribute = (tag: string, name: string) =>
  tag
    .match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))
    ?.slice(1)
    .find((v) => v != null);

/** The prices a product page gives in machine-readable form. */
export function readPage(html: string): Reading {
  const out: Reading = { offers: [] };

  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      offersIn(JSON.parse(m[1].trim()), out);
    } catch {
      // Hand-written JSON-LD is often broken; the page may still have the rest
    }
  }

  let currency: string | undefined;
  const loose: number[] = [];
  for (const [tag] of html.matchAll(/<[a-z]+\s[^>]*(?:itemprop|property)\s*=[^>]*>/gi)) {
    const name = attribute(tag, 'itemprop') ?? attribute(tag, 'property') ?? '';
    const content = attribute(tag, 'content');
    if (content == null) continue;
    if (/^(?:priceCurrency|(?:product|og):price:currency)$/.test(name)) currency = content;
    if (/^(?:price|lowPrice|highPrice|(?:product|og):price:amount)$/.test(name)) {
      const amount = amountOf(content);
      if (amount != null) loose.push(amount);
    }
  }
  for (const m of html.matchAll(/data-product_variations\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    try {
      const variations: unknown = JSON.parse(unescapeHtml(m[1] ?? m[2]));
      for (const v of list(variations)) {
        if (isObject(v)) loose.push(...amounts(v.display_price, v.display_regular_price));
      }
    } catch {
      // Not JSON: another plugin's use of the same name
    }
  }
  currency ??= out.offers.find((o) => o.currency)?.currency;
  for (const amount of loose) out.offers.push({ amount, currency });
  return out;
}

/** A Shopify product (`/products/<handle>.json`); null when it isn't one. */
export function readShopify(json: unknown): Reading | null {
  const product = isObject(json) ? json.product : null;
  if (!isObject(product) || !Array.isArray(product.variants)) return null;
  const offers = product.variants.filter(isObject).flatMap((v) => {
    const currency = typeof v.price_currency === 'string' ? v.price_currency : undefined;
    return amounts(v.price, v.compare_at_price).map((amount) => ({ amount, currency }));
  });
  return { offers };
}

/**
 * Waytek's product and pricing calls. A part with one price for any quantity
 * has no breaks; on one that has them, the single price is the last step's.
 */
export function readWaytek(product: unknown, pricing: unknown): Reading {
  const result = isObject(pricing) ? list(pricing.realTimePricingResults)[0] : undefined;
  if (!isObject(result)) return { offers: [] };
  const breaks = list(result.unitRegularBreakPrices).filter(isObject);
  const figures = breaks.length > 0 ? breaks.map((b) => b.breakPrice) : [result.unitRegularPrice];
  return {
    offers: amounts(...figures).map((amount) => ({ amount, currency: 'USD' })),
    complete: true,
    gone: isObject(product) && product.isDiscontinued === true,
  };
}

// --- Comparing --------------------------------------------------------------

/** Every figure in a recorded price, in the order written. */
export function recordedOffers(price: unknown): Required<Offer>[] {
  if (typeof price === 'number') return price > 0 ? [{ amount: price, currency: 'USD' }] : [];
  if (Array.isArray(price)) return price.flatMap((row) => recordedOffers(row?.price));
  if (!isObject(price)) return [];
  const currency = typeof price.currency === 'string' ? price.currency : 'USD';
  return [price.amount, price.max].flatMap((v) =>
    typeof v === 'number' && v > 0 ? [{ amount: v, currency }] : []
  );
}

const SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£' };
const show = ({ amount, currency = '' }: Offer) => {
  const text = Number.isInteger(amount) ? String(amount) : amount.toFixed(amount < 1 ? 4 : 2);
  return currency in SYMBOLS ? `${SYMBOLS[currency]}${text}` : `${text} ${currency}`.trim();
};
const showAll = (offers: Offer[]) => {
  const texts = [...new Set([...offers].sort((a, b) => a.amount - b.amount).map(show))];
  return texts.length > 6 ? `${texts.slice(0, 6).join(', ')}, …` : texts.join(', ');
};

/**
 * The figure is printed somewhere in the page ("0.825", "1,250.00"); as
 * `money`, with a currency sign in front.
 */
export function printed(html: string, amount: number, money = false): boolean {
  const [whole, cents = ''] = String(amount).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, '[.,]?');
  const tail = cents ? `[.,]${cents}0*` : `(?:[.,]0+)?`;
  const sign = money ? '(?:[$€£]|&(?:euro|pound|#36);)\\s*' : '';
  return new RegExp(`(?<![\\d.,])${sign}${grouped}${tail}(?!\\d|[.,]\\d)`).test(html);
}

export interface Finding {
  /** close: moved by DRIFT or less, so neither confirmed nor worth a look */
  verdict: 'same' | 'close' | 'changed' | 'unread';
  detail: string;
}

/** Does the page still show the recorded price? */
export function compare(price: unknown, reading: Reading, html = ''): Finding {
  const recorded = recordedOffers(price);
  const rows = Array.isArray(price) ? price.filter(isObject) : [];
  const tiers = rows.length > 0 && rows.every((row) => 'qty' in row);
  const wanted = recorded[0]?.currency;
  const offers = reading.offers.filter((o) => (o.currency ?? wanted) === wanted);

  const shown = (amount: number, within = 0.00005) =>
    offers.some((o) => Math.abs(o.amount - amount) <= within);
  // A tier's page may give the price of the whole pack
  const pack = (i: number) => (tiers ? recorded[i].amount * Number(rows[i].qty) : NaN);
  const has = ({ amount }: Offer, i: number) => shown(amount) || shown(pack(i), 0.005);
  const missing = recorded.filter((o, i) => !has(o, i));
  if (missing.length === 0) return { verdict: 'same', detail: '' };

  const figures = (list: Offer[]) => new Set(list.map((o) => o.amount)).size;
  if (tiers && recorded.length > 1) {
    // Quantity tiers are a table in the page. A figure alone could be anything,
    // so the page's text counts only when the unit price is in its data, or
    // three different figures are all there.
    if (
      missing.every((o) => printed(html, o.amount)) &&
      (has(recorded[0], 0) || figures(recorded) >= 3)
    ) {
      return { verdict: 'same', detail: '' };
    }
    if (!reading.complete && recorded.some(({ amount }) => shown(amount, amount * DRIFT))) {
      return { verdict: 'unread', detail: 'only some of the tiers are in the page' };
    }
  }

  // The page's data may give one version's price and leave the choice to a script
  const partial = missing.length < recorded.length && figures(offers) < figures(recorded);
  if (partial && !reading.complete) {
    return { verdict: 'unread', detail: 'only some of the versions are in the page' };
  }

  if (offers.length === 0) {
    const others = [...new Set(reading.offers.map((o) => o.currency))].join(', ');
    const detail = others
      ? `prices only in ${others}, recorded in ${wanted}`
      : 'no price data in the page';
    return { verdict: 'unread', detail };
  }

  // On sale: a lower price is charged, and the recorded one is struck through
  const lowest = Math.min(...offers.map((o) => o.amount));
  if (missing.every((o) => o.amount > lowest && printed(html, o.amount, true))) {
    return { verdict: 'same', detail: '' };
  }
  const detail = `recorded ${showAll(missing)}, page has ${showAll(offers)}`;
  const close = missing.every((o) => shown(o.amount, o.amount * DRIFT));
  return { verdict: close ? 'close' : 'changed', detail };
}

export interface Step {
  qty: number;
  price: number;
}

/**
 * LCSC's price for each recorded quantity. Null when the part no longer comes
 * in the smallest recorded quantity: which tiers to show is a person's choice.
 */
export function lcscTiers(quantities: number[], ladder: Step[]): number[] | null {
  const steps = [...ladder].sort((a, b) => a.qty - b.qty);
  const prices = quantities.flatMap((q) => steps.filter((s) => s.qty <= q).at(-1)?.price ?? []);
  return prices.length === quantities.length ? prices : null;
}

/** "page shows €25.00" in the notes: the figure to look for in the page. */
export function pageFigure(notes: unknown): Offer | null {
  const m = typeof notes === 'string' && notes.match(/\bpage shows ([$€£])\s?(\d[\d.,]*)/i);
  const amount = m ? amountOf(m[2]) : null;
  if (!m || amount == null) return null;
  return { amount, currency: { $: 'USD', '€': 'EUR', '£': 'GBP' }[m[1]] };
}

// --- The database -----------------------------------------------------------

interface Item {
  path: string;
  /** What the page shows, when the notes say it isn't the recorded price */
  shows: Offer | null;
  url: string;
  part?: string;
  lcsc: boolean;
  price: unknown;
  retrieved: string;
}

interface Result extends Finding {
  item: Item;
  gone?: boolean;
  /** LCSC's figure for each recorded tier */
  tiers?: number[];
}

const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, '');
const onSite = (host: string, sites: string[]) =>
  sites.some((s) => host === s || host.endsWith(`.${s}`));

function pricedItems(only?: string): { items: Item[]; street: number } {
  const items: Item[] = [];
  let street = 0;
  for (const category of CATEGORIES) {
    if (only && category !== only) continue;
    for (const file of entryFiles(category)) {
      const data = parse(readFileSync(join(DB_DIR, category, file), 'utf-8')) as Json;
      const source = data.price_source;
      // The price of a product nobody sells any more is its last one: it stays
      if (data.status === 'discontinued' || data.status === 'end-of-life') continue;
      if (!isObject(source) || typeof source.url !== 'string') continue;
      if (recordedOffers(data.price).length === 0) continue;
      const host = hostOf(source.url);
      // A page kept in an archive says what the price was, for good
      if (host === 'web.archive.org') continue;
      if (onSite(host, MARKETPLACES)) {
        street++;
        continue;
      }
      const part = typeof source.part === 'string' ? source.part : undefined;
      items.push({
        path: `${category}/${file}`,
        shows: pageFigure(source.notes),
        url: source.url,
        part,
        lcsc: onSite(host, ['lcsc.com']) && /^C\d+$/.test(part ?? ''),
        price: data.price,
        retrieved: String(source.retrieved),
      });
    }
  }
  return { items, street };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(url: string, post?: Json): Promise<Response> {
  const load = () =>
    fetch(url, {
      headers: {
        'user-agent': USER_AGENT,
        'accept-language': 'en-US,en',
        ...(post && { 'content-type': 'application/json' }),
      },
      ...(post && { method: 'POST', body: JSON.stringify(post) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  let res = await load();
  if (res.status === 429 || res.status >= 500) {
    await sleep(PER_HOST_GAP_MS * 5);
    res = await load();
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

async function checkLcsc(item: Item): Promise<Result> {
  const json = (await (await get(`${LCSC_API}?productCode=${item.part}`)).json()) as Json;
  const product = json.result;
  if (!isObject(product)) return { item, verdict: 'unread', detail: `LCSC has no ${item.part}` };
  const gone = product.productCycle === 'stop_product' && !product.stockNumber;
  const ladder = list(product.productPriceList)
    .filter(isObject)
    .flatMap((p) => {
      const price = amountOf(p.productPrice);
      return price == null ? [] : [{ qty: Number(p.ladder), price }];
    });
  if (ladder.length === 0) return { item, gone, verdict: 'unread', detail: 'LCSC lists no price' };

  const quantities = Array.isArray(item.price)
    ? (item.price as Json[]).map((row) => Number(row.qty))
    : [1];
  const recorded = recordedOffers(item.price).map((o) => o.amount);
  const tiers = lcscTiers(quantities, ladder);
  if (!tiers) {
    const least = Math.min(...ladder.map((l) => l.qty));
    const detail = `sold from ${least} pieces, recorded from ${quantities[0]}`;
    return { item, gone, verdict: 'changed', detail };
  }
  const moves = tiers.map((p, i) => Math.abs(p / recorded[i] - 1));
  const verdict = moves.some((m) => m > DRIFT) ? 'changed' : moves.some(Boolean) ? 'close' : 'same';
  const detail = `${recorded.join(' / ')} is now ${tiers.join(' / ')}`;
  return { item, gone, tiers, verdict, detail };
}

/** Shops found not to run Shopify, so that each is asked once */
const notShopify = new Set<string>();

async function shopifyProduct(url: URL): Promise<Reading | null> {
  const handle = url.pathname.match(/\/products\/([^/]+?)\/?$/)?.[1];
  if (!handle || notShopify.has(url.host)) return null;
  let reading: Reading | null = null;
  try {
    reading = readShopify(await (await get(`${url.origin}/products/${handle}.json`)).json());
  } catch {
    // Not a Shopify shop, or the product was renamed: the page decides
  }
  if (!reading) notShopify.add(url.host);
  await sleep(PER_HOST_GAP_MS);
  return reading;
}

/** Waytek's pages are drawn by script, from three calls to its store. */
async function waytekProduct(url: URL): Promise<Reading> {
  const path = encodeURIComponent(url.pathname);
  const page = (await (await get(`${WAYTEK_API}/v1/catalogpages?path=${path}`)).json()) as Json;
  const productId = page.productId;
  if (typeof productId !== 'string') throw new Error('Waytek has no such product');
  const product = await (await get(`${WAYTEK_API}/v2/products/${productId}`)).json();
  const pricing = await get(`${WAYTEK_API}/v1/realtimepricing`, {
    productPriceParameters: [{ productId, qtyOrdered: 1, unitOfMeasure: '' }],
  });
  return readWaytek(product, await pricing.json());
}

async function checkPage(price: unknown, url: string): Promise<Finding & { gone?: boolean }> {
  if (onSite(hostOf(url), ['waytekwire.com'])) {
    const reading = await waytekProduct(new URL(url));
    return { gone: reading.gone, ...compare(price, reading) };
  }
  const product = await shopifyProduct(new URL(url));
  if (product) {
    const finding = compare(price, product);
    if (finding.verdict === 'same') return finding;
  }
  // The page has what the product's JSON leaves out: tables of quantity
  // prices, and prices in the visitor's currency
  const html = await (await get(url)).text();
  const reading = readPage(html);
  const offers = [...(product?.offers ?? []), ...reading.offers];
  return { gone: reading.gone, ...compare(price, { offers }, html) };
}

const WORST_FIRST = ['changed', 'unread', 'close', 'same'] as const;

/** Every page an entry's price is on: a version can have its own. */
async function checkShop(item: Item): Promise<Result> {
  const pages = new Map<string, unknown>();
  if (item.shows) {
    pages.set(item.url, item.shows);
  } else if (Array.isArray(item.price)) {
    for (const row of item.price as Json[]) {
      const url = typeof row.url === 'string' ? row.url : item.url;
      pages.set(url, [...((pages.get(url) as Json[] | undefined) ?? []), row]);
    }
  } else {
    pages.set(item.url, item.price);
  }
  const findings: (Finding & { gone?: boolean })[] = [];
  for (const [url, price] of pages) {
    if (findings.length > 0) await sleep(PER_HOST_GAP_MS);
    findings.push(await checkPage(price, url));
  }
  const verdict = WORST_FIRST.find((v) => findings.some((f) => f.verdict === v)) ?? 'unread';
  const details = findings.filter((f) => f.verdict === verdict).map((f) => f.detail);
  const gone = findings.every((f) => f.gone);
  return { item, verdict, gone, detail: [...new Set(details)].join('; ') };
}

async function checkAll(items: Item[]): Promise<Result[]> {
  // One queue per host, so that no shop sees two requests from us at once
  const hosts = new Map<string, Item[]>();
  for (const item of items) {
    const host = hostOf(item.url);
    hosts.set(host, [...(hosts.get(host) ?? []), item]);
  }
  const queue = [...hosts.values()].sort((a, b) => b.length - a.length);
  const results: Result[] = [];
  await Promise.all(
    Array.from({ length: HOSTS_AT_ONCE }, async () => {
      for (let batch = queue.shift(); batch; batch = queue.shift()) {
        for (const [i, item] of batch.entries()) {
          if (i > 0) await sleep(PER_HOST_GAP_MS);
          try {
            results.push(await (item.lcsc ? checkLcsc(item) : checkShop(item)));
          } catch (e) {
            const detail = e instanceof Error ? e.message : String(e);
            results.push({ item, verdict: 'unread', detail });
          }
        }
      }
    })
  );
  return results.sort((a, b) => a.item.path.localeCompare(b.item.path));
}

// --- Writing ----------------------------------------------------------------

/** A month with no day counts from its first, like the site does. */
export function daysOld(retrieved: string, today: string): number {
  const from = Date.parse(retrieved.length === 7 ? `${retrieved}-01` : retrieved);
  return Math.floor((Date.parse(today) - from) / 86_400_000);
}

/** The entry's text with today's date, and new LCSC prices when given. */
export function rewrite(original: string, today: string, tiers?: number[]): string {
  const crlf = original.includes('\r\n');
  const text = original.replace(/\r\n/g, '\n');
  const doc = parseDocument(text);
  doc.setIn(['price_source', 'retrieved'], today);
  if (tiers) {
    const rows = Array.isArray(doc.toJS().price);
    tiers.forEach((p, i) => doc.setIn(rows ? ['price', i, 'price'] : ['price'], p));
  }
  const next = renderPreserving(text, doc);
  return crlf ? next.replace(/\n/g, '\r\n') : next;
}

/** What --write does with a result: a new date, new tiers as well, or nothing. */
function update(r: Result, today: string): { tiers?: number[] } | null {
  if (r.gone) return null;
  const due = daysOld(r.item.retrieved, today) >= CONFIRM_AFTER_DAYS;
  if (!r.tiers) return r.verdict === 'same' && due ? {} : null;
  if (r.verdict !== 'changed' && !due) return null;
  const recorded = recordedOffers(r.item.price).map((o) => o.amount);
  const wild = r.tiers.some((p, i) => Math.max(p / recorded[i], recorded[i] / p) > LCSC_MAX_FACTOR);
  return wild ? null : { tiers: r.tiers };
}

// --- Report -----------------------------------------------------------------

const heading = (text: string) => console.log(`\n${'='.repeat(60)}\n${text}\n`);

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const only = args.find((a) => !a.startsWith('--'));
  if (only && !CATEGORIES.some((c) => c === only)) throw new Error(`No category "${only}"`);

  const { items, street } = pricedItems(only);
  console.log(`Reading ${items.length} prices…`);
  const results = await checkAll(items);

  // CI runs in UTC; at a desk the local day is the one a person would write
  const today = new Date().toLocaleDateString('en-CA');
  const updates = results.flatMap((r) => {
    const change = update(r, today);
    return change ? [{ r, ...change }] : [];
  });
  const moved = new Set(updates.map((u) => u.r).filter((r) => r.verdict === 'changed'));
  const changed = results.filter((r) => r.verdict === 'changed' && !moved.has(r));
  const gone = results.filter((r) => r.gone);
  const unread = results.filter((r) => r.verdict === 'unread');

  if (changed.length > 0) {
    heading(`CHANGED (${changed.length}) — correct the price, or note why the page differs:`);
    for (const r of changed) console.log(`  ${r.item.path}: ${r.detail}\n    ${r.item.url}`);
  }
  if (moved.size > 0) {
    heading(`LCSC (${moved.size}) — ${write ? 'new prices written' : '--write records these'}:`);
    for (const r of moved) console.log(`  ${r.item.path}: ${r.detail}`);
  }
  if (gone.length > 0) {
    heading(`GONE (${gone.length}) — the shop no longer sells it; check the status:`);
    for (const r of gone) console.log(`  ${r.item.path}: ${r.item.url}`);
  }
  if (unread.length > 0) {
    heading(`NOT READ (${unread.length}) — only their date says how old these prices are:`);
    const why = new Map<string, number>();
    for (const r of unread) {
      const key = `${hostOf(r.item.url)}: ${r.detail}`;
      why.set(key, (why.get(key) ?? 0) + 1);
    }
    for (const [key, n] of [...why].sort((a, b) => b[1] - a[1])) console.log(`  ${n} × ${key}`);
  }

  if (write) {
    for (const { r, tiers } of updates) {
      const path = join(DB_DIR, r.item.path);
      writeFileSync(path, rewrite(readFileSync(path, 'utf-8'), today, tiers));
    }
    console.log(`\n${updates.length} entries updated`);
  }
  const close = results.filter((r) => r.verdict === 'close').length;
  const same = results.length - close - changed.length - unread.length;
  console.log(
    `\n${'='.repeat(60)}\nshops: ${same} confirmed | ${close} within 2% | ${changed.length} changed | ${gone.length} gone | ${unread.length} not read | ${street} street prices skipped`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
