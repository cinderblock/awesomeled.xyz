/**
 * Price parsing and currency normalization.
 *
 * Prices in the database are USD unless written as {amount, currency}
 * (see common.json#/definitions/price). Display always keeps the original
 * currency; sorting and range filters compare semi-recent USD equivalents.
 * Ordering only needs to be roughly right, so the rates are checked in and
 * refreshed occasionally rather than fetched live (the site is fully static).
 */

import { formatNumber } from './format-number';

// ECB reference rates → USD (via https://api.frankfurter.dev/v1/latest?base=USD).
// Refresh occasionally; update RATES_AS_OF with them.
export const RATES_AS_OF = '2026-11-18';
export const USD_PER: Record<string, number> = {
  USD: 1,
  EUR: 1.097,
  GBP: 1.317,
  CAD: 0.699,
  AUD: 0.673,
  JPY: 0.00627,
  CNY: 0.15,
  INR: 0.0107,
  BRL: 0.172,
};

const CODE_TO_SYMBOL: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
const SYMBOL_TO_CODE: Record<string, string> = { $: 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' };

export interface ParsedPrice {
  amount: number;
  /** High end of a range ({amount, max}); `amount` is the low end */
  max?: number;
  currency: string;
  /** What one payment covers, for software that is rented or subscribed to */
  per?: PricePeriod;
}

export type PricePeriod = 'day' | 'week' | 'month' | 'year';

// One money amount: optional symbol, number with thousands commas, optional code
const MONEY = /^([$€£¥]?)\s*([\d,]+(?:\.\d+)?)\s*([A-Z]{3})?$/i;

/**
 * Parse a price value from the database into {amount, currency}.
 * Handles: bare numbers (USD), "$25" / "€25" / "25 EUR" strings, "free",
 * {amount, max?, currency, per?} objects, and {name, price, …} tier objects.
 * Returns null for unpriceable values ("varies", "contact", "unknown", null).
 */
export function parsePrice(v: unknown): ParsedPrice | null {
  if (typeof v === 'number') {
    return Number.isFinite(v) ? { amount: v, currency: 'USD' } : null;
  }
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^free$/i.test(s)) return { amount: 0, currency: 'USD' };
    const m = s.match(MONEY);
    const amount = m ? parseFloat(m[2].replace(/,/g, '')) : NaN;
    if (!m || isNaN(amount)) return null;
    return { amount, currency: m[3]?.toUpperCase() ?? SYMBOL_TO_CODE[m[1]] ?? 'USD' };
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as {
      amount?: unknown;
      max?: unknown;
      currency?: unknown;
      per?: PricePeriod;
      price?: unknown;
    };
    if (typeof o.amount === 'number') {
      const currency = typeof o.currency === 'string' ? o.currency : 'USD';
      return {
        amount: o.amount,
        ...(typeof o.max === 'number' && o.max > o.amount ? { max: o.max } : {}),
        currency,
        ...(o.per ? { per: o.per } : {}),
      };
    }
    if (o.price != null) return parsePrice(o.price); // price tier {name, price, …}
  }
  return null;
}

/** USD equivalent for comparison, or null if the currency has no known rate. */
export function toUSD(p: ParsedPrice): number | null {
  const rate = USD_PER[p.currency];
  return rate == null ? null : p.amount * rate;
}

/**
 * "About $1,360 USD (rate as of 2026-11-18)" for a price in another currency.
 * Null for one in dollars, a free one, or a currency without a rate.
 */
export function usdEquivalent(p: ParsedPrice): string | null {
  const low = toUSD(p);
  if (p.currency === 'USD' || !low) return null;
  const dollars = (amount: number) =>
    `$${formatNumber(amount, {
      minimumFractionDigits: amount < 10 ? 2 : 0,
      maximumFractionDigits: amount < 10 ? 2 : 0,
    })}`;
  const high = p.max == null ? null : toUSD({ ...p, amount: p.max });
  const figure = high == null ? dollars(low) : `${dollars(low)}–${dollars(high)}`;
  return `About ${figure} USD (rate as of ${RATES_AS_OF})`;
}

/**
 * Normalized USD value for sorting/filtering. Arrays (price tiers) compare by
 * their cheapest tier.
 */
export function priceUSD(v: unknown): number | null {
  if (Array.isArray(v)) {
    const vals = v.map(priceUSD).filter((n): n is number => n != null);
    return vals.length ? Math.min(...vals) : null;
  }
  const p = parsePrice(v);
  return p ? toUSD(p) : null;
}

/**
 * "€1,500", "$25", "1,500 SEK", "$3–8" (range), "$99/year" —
 * original currency, never converted. `forceCents` renders exactly two
 * decimals (for decimal-aligned columns).
 */
export function formatPriceText(p: ParsedPrice, forceCents = false): string {
  const symbol = CODE_TO_SYMBOL[p.currency];
  // Sub-dollar parts (pixel ICs at volume) need four places: $0.0213, not $0.02
  const fmt = (x: number) =>
    formatNumber(
      x,
      x < 1 && x > 0
        ? { minimumFractionDigits: 2, maximumFractionDigits: 4 }
        : forceCents
          ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
          : undefined
    );
  const money = (x: number) => (symbol ? `${symbol}${fmt(x)}` : `${fmt(x)} ${p.currency}`);
  const per = p.per ? `/${p.per}` : '';
  if (p.max != null) {
    return symbol
      ? `${symbol}${fmt(p.amount)}–${fmt(p.max)}${per}`
      : `${fmt(p.amount)}–${fmt(p.max)} ${p.currency}${per}`;
  }
  if (p.amount === 0) return 'Free';
  return `${money(p.amount)}${per}`;
}

/**
 * "$255–$510", "$42.49–$49.99": the lowest and highest of several prices, each
 * with its symbol so it doesn't read as one street-price range ("$3–8"). A
 * single figure when they are all equal, '' when there are none.
 */
export function formatPriceSpan(prices: ParsedPrice[]): string {
  if (prices.length === 0) return '';
  const usd = (p: ParsedPrice) => toUSD(p) ?? Infinity;
  const sorted = [...prices].sort((a, b) => usd(a) - usd(b));
  const ends = [sorted[0], sorted[sorted.length - 1]];
  const cents = ends.some((p) => p.amount % 1 !== 0);
  const [from, to] = ends.map((p) => formatPriceText(p, cents));
  return from === to ? from : `${from}–${to}`;
}

/**
 * Cheapest published price point (a kit, string or lamp), in USD, across a
 * commercial system's `pricing.examples`: the least it costs to buy in. Null
 * when nothing has a parseable price (quote-only systems).
 */
export function fromUSD(pricing: unknown): number | null {
  const examples = (pricing as { examples?: unknown } | null | undefined)?.examples;
  if (!Array.isArray(examples)) return null;
  const prices = examples
    .map((ex) => priceUSD((ex as { price?: unknown } | null)?.price))
    .filter((n): n is number => n != null && n > 0);
  return prices.length ? Math.min(...prices) : null;
}

/**
 * Cheapest published price per pixel, in USD, across a commercial system's
 * `pricing.examples` that say how many pixels they buy. Null when no example
 * has both a parseable price and a pixel count (quote-only systems).
 */
export function perPixelUSD(pricing: unknown): number | null {
  const examples = (pricing as { examples?: unknown } | null | undefined)?.examples;
  if (!Array.isArray(examples)) return null;
  let best: number | null = null;
  for (const ex of examples) {
    const { price, pixels } = (ex ?? {}) as { price?: unknown; pixels?: unknown };
    if (typeof pixels !== 'number' || pixels <= 0) continue;
    const usd = priceUSD(price);
    if (usd == null || usd <= 0) continue;
    const per = usd / pixels;
    if (best == null || per < best) best = per;
  }
  return best;
}
