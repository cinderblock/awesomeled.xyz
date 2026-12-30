/**
 * What search engines and link previews are told about a page: a one-line
 * description built from an entry's key facts, schema.org data, and the
 * content of its preview card. Computed in loaders, while prerendering.
 */

import { dirname, resolve } from 'path';
import { parsePrice, type ParsedPrice } from './currency';
import { priceOptions } from './price-options';
import { getPriceSource, isNoLongerSold } from './price-source';
import { getDatabasePath, loadCategoryData } from './data';
import { entityName } from './fields';
import { firstImageFile, imagePath } from './images';
import { factColumns, keyFacts } from './key-facts.server';
import { breadcrumbJsonLd } from './meta';
import type { OgCard } from './og.server';
import { absoluteUrl, SITE_NAME } from './site';
import { CATEGORIES, type BaseEntry, type Category } from './types';

// What one entry of each category is: "… is a pixel controller by …"
const WHAT_IT_IS: Record<string, string> = {
  controllers: 'a pixel controller',
  pixels: 'an addressable LED',
  'pixel-ics': 'an LED driver IC',
  'pattern-drivers': 'pattern software',
  connectors: 'a connector',
  'power-supplies': 'a power supply',
  wire: 'wire',
  microboards: 'a microcontroller board',
  'level-converters': 'a level converter',
  adapters: 'an adapter',
  'drive-libraries': 'an LED driver library',
  'pixel-decoders': 'a pixel decoder',
  'diffusive-materials': 'a diffuser material',
  'commercial-systems': 'a commercial pixel system',
};

// The fuses category holds three things, told apart by `kind`
const WHAT_FUSE_IT_IS: Record<string, string> = {
  fuse: 'a fuse',
  holder: 'a fuse holder',
  block: 'a fuse block',
};

function whatItIs(category: Category, entry: BaseEntry): string {
  const what =
    category.id === 'fuses' ? WHAT_FUSE_IT_IS[String(entry.kind)] : WHAT_IT_IS[category.id];
  if (!what) throw new Error(`Say what ${category.id}/${entry.id} is in lib/seo.server.ts`);
  return what;
}

// Creators that stand for "nobody in particular"
const NO_MAKER = new Set(['unknown', 'generic']);

function makerOf(entry: BaseEntry): string | null {
  const maker = entityName(entry.creator);
  return maker && maker !== entry.name && !NO_MAKER.has(maker.toLowerCase()) ? maker : null;
}

// Search results cut descriptions off around here
const DESCRIPTION_LIMIT = 160;

/** "a, b, and c" (the house style keeps the Oxford comma). */
function listOf(items: string[]): string {
  if (items.length <= 2) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

/**
 * The maker as a sentence names them, or null when the entry's name already
 * starts with theirs.
 */
function makerInSentence(entry: BaseEntry): string | null {
  const maker = makerOf(entry);
  if (!maker || entry.name.toLowerCase().startsWith(`${maker} `.toLowerCase())) return null;
  // Not every comma separates makers ("Bekonix, Inc."), but these do
  const people = maker.match(/^(.+), community$/)?.[1];
  return people ? listOf([...people.split(', '), 'the community']) : maker;
}

export interface PageSeo {
  description: string;
  /** Site path of the page's preview image */
  image: string;
  jsonLd: object[];
}

/** Site path of an entry's preview image (routes/og.$category.$entry.ts). */
export function entryOgPath(categoryId: string, entryId: string): string {
  return `/og/${categoryId}/${entryId}.jpg`;
}

/** Site path of a category's preview image (routes/og.$category.ts). */
export function categoryOgPath(categoryId: string): string {
  return `/og/${categoryId}.jpg`;
}

// ---------------------------------------------------------------------------
// Entry pages
// ---------------------------------------------------------------------------

/** Several versions in one currency: their lowest and highest price. */
function optionsOffer(value: unknown): object | null {
  const prices = (priceOptions(value) ?? [])
    .map((o) => parsePrice(o.price))
    .filter((p): p is ParsedPrice => p != null);
  // A yearly license and one bought outright aren't two ends of one range
  if (prices.length === 0 || prices.some((p) => p.per)) return null;
  if (prices.some((p) => p.currency !== prices[0].currency)) return null;
  return {
    '@type': 'AggregateOffer',
    lowPrice: Math.min(...prices.map((p) => p.amount)),
    highPrice: Math.max(...prices.map((p) => p.max ?? p.amount)),
    priceCurrency: prices[0].currency,
    offerCount: prices.length,
  };
}

/**
 * What the status says about buying it. "Active" says it is still made, not
 * that a shop has it today, so nothing is claimed for those.
 */
function offerAvailability(entry: BaseEntry): object {
  if (isNoLongerSold(entry.status)) return { availability: 'https://schema.org/Discontinued' };
  if (entry.status === 'limited') return { availability: 'https://schema.org/LimitedAvailability' };
  return {};
}

/** The price, whose it is, and the page it was read from (ours without one). */
function entryOffer(entry: BaseEntry, page: string): object | null {
  const source = getPriceSource(entry);
  const terms = {
    url: source?.url ?? page,
    ...(source?.vendor ? { seller: { '@type': 'Organization', name: source.vendor } } : {}),
    ...offerAvailability(entry),
  };
  const versions = optionsOffer(entry.price);
  if (versions) return { ...versions, ...terms };
  // Quantity tiers and free-text prices have no single figure to state
  const price = Array.isArray(entry.price) ? null : parsePrice(entry.price);
  if (!price || price.per) return null;
  if (price.max != null) {
    return {
      '@type': 'AggregateOffer',
      lowPrice: price.amount,
      highPrice: price.max,
      priceCurrency: price.currency,
      ...terms,
    };
  }
  return {
    '@type': 'Offer',
    price: price.amount,
    priceCurrency: price.currency,
    ...terms,
  };
}

/**
 * "INK1002 is an addressable LED by Greeled Electronic: 3.5-7.5 V LEDs, 5 V
 * logic, 8-bit color. Specs, links, and compatible parts."
 */
function entryDescription(category: Category, entry: BaseEntry): string {
  const maker = makerInSentence(entry);
  const lead = [
    entry.name,
    entry.status === 'discontinued' ? ' (discontinued)' : '',
    ` is ${whatItIs(category, entry)}`,
    maker ? ` by ${maker}` : '',
  ].join('');
  const tail = ' Specs, links, and compatible parts.';
  // As many facts as fit in what a search result shows, then the closing words
  const columns = factColumns(category.id).filter(
    // The sentence has just said whether it is a fuse, a holder, or a block
    (c) => !(category.id === 'fuses' && c.key === 'kind')
  );
  const facts = keyFacts(category.id, entry, columns, 4);
  for (let n = facts.length; n > 0; n--) {
    const sentence = `${lead}: ${facts.slice(0, n).join(', ')}.`;
    for (const text of [sentence + tail, sentence])
      if (text.length <= DESCRIPTION_LIMIT) return text;
  }
  return `${lead}.${tail}`;
}

export function entrySeo(category: Category, entry: BaseEntry): PageSeo {
  const path = `${category.path}/${entry.id}`;
  const maker = makerOf(entry);
  const description = entryDescription(category, entry);

  const jsonLd: object[] = [
    breadcrumbJsonLd([
      [SITE_NAME, '/'],
      [category.name, category.path],
      [entry.name, path],
    ]),
  ];
  // A Product without an offer is reported as an error by Google's tools, so
  // only priced entries are marked up as products
  const offer = entryOffer(entry, absoluteUrl(path));
  if (offer) {
    const image = firstImageFile(entry);
    jsonLd.push({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: entry.name,
      description,
      url: absoluteUrl(path),
      category: category.name,
      ...(maker ? { brand: { '@type': 'Brand', name: maker } } : {}),
      ...(image ? { image: absoluteUrl(imagePath(category.id, image)) } : {}),
      offers: offer,
    });
  }

  return { description, image: entryOgPath(category.id, entry.id), jsonLd };
}

export function entryOgCard(category: Category, entry: BaseEntry): OgCard {
  const image = firstImageFile(entry);
  return {
    eyebrow: category.name,
    hue: category.color.hue,
    title: entry.name,
    subtitle: makerOf(entry) ?? undefined,
    facts: keyFacts(category.id, entry, factColumns(category.id), 4),
    image: image
      ? resolve(dirname(getDatabasePath()), 'public', 'database-images', category.id, image)
      : undefined,
  };
}

// ---------------------------------------------------------------------------
// Category pages
// ---------------------------------------------------------------------------

export function categorySeo(category: Category, count: number): PageSeo {
  const columns = factColumns(category.id)
    .slice(0, 5)
    .map((c) => c.label);
  const description = `${category.description}: ${count} entries to sort, filter, and compare${
    columns.length ? ` by ${listOf(columns)}` : ''
  }.`;
  return {
    description,
    image: categoryOgPath(category.id),
    jsonLd: [
      breadcrumbJsonLd([
        [SITE_NAME, '/'],
        [category.name, category.path],
      ]),
    ],
  };
}

export function categoryOgCard(category: Category, count: number): OgCard {
  return {
    eyebrow: `${count} entries`,
    hue: category.color.hue,
    title: category.name,
    subtitle: category.description,
  };
}

// ---------------------------------------------------------------------------
// The site as a whole
// ---------------------------------------------------------------------------

export function siteOgCard(): OgCard {
  let total = 0;
  for (const category of CATEGORIES) total += loadCategoryData(category.id).length;
  return {
    title: SITE_NAME,
    rainbowTitle: true,
    subtitle: 'Addressable LEDs, the controllers that drive them, and the parts in between.',
    facts: [`${total} entries in ${CATEGORIES.length} categories`, 'Search, filter, and compare'],
  };
}
