/**
 * Site-wide search over a compact index of every entry.
 *
 * Product names here are mostly part numbers ("WS2812B", "F16V4", "SK6812
 * RGBW"), so matching is built around how people type those: any case, with
 * or without spaces and hyphens ("ws 2812-b"), partial ("2812"), and with the
 * odd slip ("falcn"). Every word of the query must match somewhere; where it
 * matches decides the rank (name > alias > maker > everything else). Which
 * spellings count as the same is search-text.ts.
 *
 * Pure functions; the index itself is built at build time
 * (search-index.server.ts) and fetched on first use (search-client.ts).
 */

import { foldText, holds, normalize, queryTerms, squash, type QueryTerm } from './search-text';

/** One entry in the search index. Keys are short: this ships to the browser. */
export interface SearchDoc {
  /** Category id */
  c: string;
  /** Entry id */
  i: string;
  /** Name */
  n: string;
  /** Maker ("by") */
  b?: string;
  /** Status, when it is not plain "active" */
  s?: string;
  /** Other names: aliases, variants */
  a?: string[];
  /** Key facts, for display ("16 outputs · Art-Net, sACN · $275") */
  k?: string;
  /** Other searchable text: facet values, notes */
  t?: string;
  /** First image filename */
  img?: string;
}

/** What a document is matched on, in one form (see search-text.ts). */
interface DocText {
  name: string;
  nameWords: string[];
  nameSquashed: string;
  aliases: { text: string; squashed: string }[];
  maker: string;
  text: string;
}

interface PreparedDoc<Doc = SearchDoc> {
  doc: Doc;
  /** As written */
  plain: DocText;
  /** With spelling variants settled */
  folded: DocText;
}

export interface PreparedIndex {
  docs: PreparedDoc[];
}

export interface SearchHit {
  doc: SearchDoc;
  score: number;
}

/** The fields of a record that search reads. */
export type Matchable = Pick<SearchDoc, 'n' | 'b' | 'a' | 't'>;

function docText(doc: Matchable, form: (s: string) => string): DocText {
  const name = form(doc.n);
  return {
    name,
    nameWords: name.split(/[^a-z0-9.+]+/).filter(Boolean),
    nameSquashed: squash(name),
    aliases: (doc.a ?? []).map(form).map((text) => ({ text, squashed: squash(text) })),
    maker: form(doc.b ?? ''),
    text: form(doc.t ?? ''),
  };
}

function prepareDoc<Doc>(doc: Doc, fields: Matchable): PreparedDoc<Doc> {
  return { doc, plain: docText(fields, normalize), folded: docText(fields, foldText) };
}

/** Precompute the normalized forms once per index load. */
export function prepareIndex(docs: SearchDoc[]): PreparedIndex {
  return { docs: docs.map((doc) => prepareDoc(doc, doc)) };
}

// Edit distance, cut off above 1: is `a` one insertion, deletion or
// substitution away from `b`?
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (la > lb) i++;
    else if (lb > la) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (la - i) + (lb - j) <= 1;
}

// How well one term matches one form of a document (0 = not at all)
function scoreText(doc: DocText, term: string): number {
  // "1.5a" must not find "15a"
  const squashed = /\d\.\d/.test(term) ? '' : squash(term);
  let best = 0;
  const consider = (score: number) => {
    if (score > best) best = score;
  };

  // Name
  if (doc.name === term || (squashed && doc.nameSquashed === squashed)) consider(400);
  if (doc.nameWords[0]?.startsWith(term)) consider(250);
  else if (doc.nameWords.some((w) => w.startsWith(term))) consider(200);
  if (squashed && doc.nameSquashed.startsWith(squashed)) consider(230);
  if (holds(doc.name, term)) consider(120);
  if (squashed.length >= 2 && holds(doc.nameSquashed, squashed)) consider(110);

  // Other names for the same thing
  for (const alias of doc.aliases) {
    if (alias.text === term || (squashed && alias.squashed === squashed)) consider(320);
    else if (squashed && alias.squashed.startsWith(squashed)) consider(180);
    else if (squashed.length >= 2 && holds(alias.squashed, squashed)) consider(90);
  }

  // Maker
  if (doc.maker) {
    if (doc.maker.split(/[^a-z0-9]+/).some((w) => w.startsWith(term))) consider(60);
    else if (holds(doc.maker, term)) consider(40);
  }

  // Everything else
  if (best === 0 && holds(doc.text, term)) consider(15);

  return best;
}

// Another spelling in a name ("rpi" for "Raspberry Pi 5") ranks below the same
// match spelled as typed
const FOLDED_WEIGHT = 0.6;

function scoreTerm(doc: PreparedDoc<unknown>, term: QueryTerm): number {
  return Math.max(
    scoreText(doc.plain, term.plain),
    scoreText(doc.folded, term.folded) * FOLDED_WEIGHT
  );
}

// A near miss on a name word ("falcn", "ws2812b" for WS2812)
function nearMiss(doc: PreparedDoc<unknown>, term: QueryTerm): boolean {
  const squashed = squash(term.plain);
  if (squashed.length < 4) return false;
  const { nameSquashed, nameWords, aliases } = doc.plain;
  return [nameSquashed, ...nameWords, ...aliases.map((a) => a.squashed)].some(
    (c) => c.length >= 3 && withinOneEdit(squashed, c)
  );
}

const NEAR_MISS_SCORE = 30;

/** How well a document answers the whole query; 0 when any term is missing. */
function scoreDoc(doc: PreparedDoc<unknown>, terms: QueryTerm[], fuzzy: boolean): number {
  let score = 0;
  for (const term of terms) {
    const s = scoreTerm(doc, term) || (fuzzy && nearMiss(doc, term) ? NEAR_MISS_SCORE : 0);
    if (s === 0) return 0;
    score += s;
  }
  return score;
}

/**
 * Entries matching every term of the query, best first. An empty query
 * matches nothing (callers decide what to show instead).
 */
export function searchIndex(index: PreparedIndex, query: string, limit = 50): SearchHit[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const whole = normalize(query.trim());
  const wholeSquashed = squash(whole);
  const hits: SearchHit[] = [];
  for (const doc of index.docs) {
    let score = scoreDoc(doc, terms, true);
    if (score === 0) continue;
    // The whole query is exactly this entry's name: nothing should outrank it
    if (doc.plain.name === whole) score += 600;
    else if (wholeSquashed && doc.plain.nameSquashed === wholeSquashed) score += 500;
    // Prefer the more specific (shorter) name among equals, and current products
    score += 20 / (1 + doc.plain.name.length / 10);
    if (!doc.doc.s) score += 4;
    hits.push({ doc: doc.doc, score });
  }
  hits.sort((a, b) => b.score - a.score || a.doc.n.localeCompare(b.doc.n));
  return hits.slice(0, limit);
}

/**
 * Searches that show what the index understands: a part number, a maker, a
 * board family, a protocol, a color arrangement, a connector.
 */
export const SEARCH_EXAMPLES = ['WS2812B', 'Falcon', 'ESP32', 'sACN', 'RGBW', 'JST SM'];

/**
 * What to search for instead of a query without results: the same words with
 * one left out, or else each word alone, as far as those find something.
 */
export function shorterQueries(index: PreparedIndex, query: string, limit = 4): string[] {
  const words = query.trim().split(/\s+/);
  if (words.length < 2) return [];
  const finds = (candidate: string) => searchIndex(index, candidate, 1).length > 0;
  const withoutOne = words.map((_, i) => words.filter((_, j) => j !== i).join(' ')).filter(finds);
  const found = withoutOne.length > 0 ? withoutOne : words.filter(finds);
  return [...new Set(found)].slice(0, limit);
}

/**
 * The same matching for a list that keeps its own order (the designer's
 * pickers): prepare the items once, then ask which ones a query leaves. An
 * empty query leaves all of them. Near misses count only when nothing matches
 * outright: an unranked list has nowhere to put "WS2811" for "ws2812".
 */
export function listFilter<T>(
  items: readonly T[],
  fields: (item: T) => Matchable
): (query: string) => ReadonlySet<T> {
  const docs = items.map((item) => prepareDoc(item, fields(item)));
  return (query) => {
    const terms = queryTerms(query);
    if (terms.length === 0) return new Set(items);
    const matching = (fuzzy: boolean) =>
      docs.filter((doc) => scoreDoc(doc, terms, fuzzy) > 0).map((doc) => doc.doc);
    const outright = matching(false);
    return new Set(outright.length > 0 ? outright : matching(true));
  };
}

/**
 * The entry a missing page's address names in another way: by an alias, or
 * with other punctuation ("/pixels/ws2812b", "/pixels/ws-2812"). Null unless it
 * is the only one, within the category the address names if it names one.
 */
export function entryAtAddress(index: PreparedIndex, pathname: string): SearchDoc | null {
  const wanted = squash(queryFromPath(pathname));
  if (!wanted) return null;
  const folder = pathname.split('/').filter(Boolean).at(-2)?.toLowerCase();
  const docs = index.docs.filter(({ doc }) => !folder || doc.c === folder);
  for (const names of [
    (text: DocText) => [text.nameSquashed],
    (text: DocText) => text.aliases.map((alias) => alias.squashed),
  ]) {
    const named = docs.filter(({ plain }) => names(plain).includes(wanted));
    if (named.length > 0) return named.length === 1 ? named[0].doc : null;
  }
  return null;
}

/** Turn a missing page's path into a search query ("/pixels/ws2812b" → "ws2812b"). */
export function queryFromPath(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  const last = segments[segments.length - 1] ?? '';
  let decoded = last;
  try {
    decoded = decodeURIComponent(last);
  } catch {
    // malformed escape: use it as-is
  }
  return decoded
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[-_+]+/g, ' ')
    .trim();
}
