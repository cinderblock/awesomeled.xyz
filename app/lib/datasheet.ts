/**
 * Datasheet editions (common.json#/definitions/datasheet).
 *
 * A part's `datasheet.url` is its primary document: the maker's newest
 * edition. `version`, `language` and `date` describe that document, and
 * `editions` lists the other ones worth keeping: older revisions and
 * translations. `sources` is something else: the same document on another
 * host. An edition has its own `sources`, as the primary has.
 *
 * This module is what the entry page, the validator and the tests share: how
 * an edition is labelled, and what makes a datasheet block inconsistent.
 */

export type DatasheetHost = 'manufacturer' | 'distributor' | 'community';

/** What a document says about itself. */
export interface EditionFacts {
  /** As printed: "V1.4", "Rev 04", "A.004" */
  version?: string;
  /** BCP 47 tag, or a list for a document printed in several languages */
  language?: string | string[];
  /** YYYY-MM-DD, or YYYY-MM / YYYY when that is all the document prints */
  date?: string;
}

/** The same document on another host. */
export interface DatasheetSource {
  url?: string;
  host?: string;
  notes?: string;
}

/** Our R2 copy of a document (scripts/mirror-datasheets.ts). */
export interface DatasheetMirror {
  url?: string;
  retrieved?: string;
}

export interface DatasheetEdition extends EditionFacts {
  url: string;
  host?: DatasheetHost;
  notes?: string;
  mirror?: DatasheetMirror | null;
  sources?: DatasheetSource[] | null;
}

export interface Datasheet extends EditionFacts {
  url?: string | null;
  mirror?: DatasheetMirror | null;
  sources?: DatasheetSource[] | null;
  editions?: DatasheetEdition[] | null;
}

/**
 * English names of the languages datasheets are written in, by primary
 * language subtag. A fixed table, not `Intl.DisplayNames`: the page is
 * rendered at build time and again in the browser, and the two must agree
 * whatever ICU data each has. `bun run validate` rejects a tag whose language
 * is missing here, so add the name with the first datasheet that needs it.
 */
export const LANGUAGE_NAMES: Record<string, string> = {
  cs: 'Czech',
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  ja: 'Japanese',
  ko: 'Korean',
  nl: 'Dutch',
  pl: 'Polish',
  pt: 'Portuguese',
  ru: 'Russian',
  zh: 'Chinese',
};

// What a script or region adds to the name, where a reader cares
const VARIANT_NAMES: Record<string, string> = {
  'zh-CN': 'Chinese (Simplified)',
  'zh-Hans': 'Chinese (Simplified)',
  'zh-TW': 'Chinese (Traditional)',
  'zh-HK': 'Chinese (Traditional)',
  'zh-Hant': 'Chinese (Traditional)',
  'pt-BR': 'Portuguese (Brazil)',
};

/** language[-Script][-REGION], cased the way BCP 47 recommends. */
export const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2})?$/;

/** A day, a month or a year. */
export const DOCUMENT_DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;

/** "zh-CN" → "Chinese (Simplified)"; a tag this table doesn't know stays as written. */
export function languageName(tag: string): string {
  return VARIANT_NAMES[tag] ?? LANGUAGE_NAMES[tag.split('-')[0]!] ?? tag;
}

function languageTags(language: EditionFacts['language']): string[] {
  if (typeof language === 'string') return [language];
  return Array.isArray(language) ? language.filter((t) => typeof t === 'string') : [];
}

/** "English", or "Chinese (Simplified) / English" for a bilingual document. */
export function languageLabel(language: EditionFacts['language']): string {
  return [...new Set(languageTags(language).map(languageName))].join(' / ');
}

/** Just the languages, for a short label: "Chinese", "Chinese / English". */
export function languageShortLabel(language: EditionFacts['language']): string {
  return languagesOf(language)
    .map((l) => LANGUAGE_NAMES[l] ?? l)
    .join(' / ');
}

/** The primary language subtags a document is written in ("zh", "en"). */
export function languagesOf(language: EditionFacts['language']): string[] {
  return [...new Set(languageTags(language).map((tag) => tag.split('-')[0]!))];
}

/** "V2.5 · English · 2023-05-08": what the document says about itself, or ''. */
export function editionLabel(facts: EditionFacts): string {
  return [facts.version, languageLabel(facts.language), facts.date]
    .filter((part): part is string => typeof part === 'string' && part !== '')
    .join(' · ');
}

export interface EditionRow extends Omit<DatasheetEdition, 'mirror' | 'sources'> {
  /** The document `datasheet.url` links */
  primary: boolean;
  /** Our R2 copy of this document */
  mirror?: { url: string; retrieved?: string };
  /** An edition's other hosts; the primary's are links at the top of the page */
  sources?: { url: string; notes?: string }[];
}

const text = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function facts(record: EditionFacts): EditionFacts {
  const language = languageTags(record.language);
  return {
    version: text(record.version),
    language: language.length ? (language.length === 1 ? language[0] : language) : undefined,
    date: text(record.date),
  };
}

function mirrorOf(doc: Pick<Datasheet, 'mirror'>): EditionRow['mirror'] {
  const url = text(doc.mirror?.url);
  return url ? { url, retrieved: text(doc.mirror?.retrieved) } : undefined;
}

/** The links of a `sources` list. */
function sourceList(sources: unknown): { url: string; notes?: string }[] {
  return (Array.isArray(sources) ? (sources as DatasheetSource[]) : []).flatMap((s) => {
    const url = text(s?.url);
    return url ? [{ url, notes: text(s.notes) }] : [];
  });
}

/**
 * The documents an entry page lists: the primary first, then each other
 * edition in the order the entry gives them. Empty when there is nothing to
 * say beyond the datasheet link itself (no facts about it, no other edition).
 */
export function editionRows(datasheet: unknown): EditionRow[] {
  if (!datasheet || typeof datasheet !== 'object' || Array.isArray(datasheet)) return [];
  const ds = datasheet as Datasheet;
  const url = text(ds.url);
  if (!url) return [];
  const editions = (Array.isArray(ds.editions) ? ds.editions : []).filter(
    (e): e is DatasheetEdition => !!e && typeof e === 'object' && !!text(e.url)
  );
  const primary: EditionRow = { primary: true, url, ...facts(ds) };
  if (editions.length === 0 && editionLabel(primary) === '') return [];
  primary.mirror = mirrorOf(ds);
  return [
    primary,
    ...editions.map((e) => ({
      primary: false,
      url: e.url,
      ...facts(e),
      host: e.host,
      notes: text(e.notes),
      mirror: mirrorOf(e),
      sources: sourceList(e.sources),
    })),
  ];
}

/**
 * Editions that put the datasheet in a language the primary isn't in: the
 * first edition for each such language. The entry page links these beside the
 * primary, so a reader who can't read the maker's sheet finds the translation
 * without looking for it. Nothing when the primary's language isn't recorded.
 */
export function translations(datasheet: unknown): EditionRow[] {
  const [primary, ...others] = editionRows(datasheet);
  if (!primary) return [];
  const covered = new Set(languagesOf(primary.language));
  if (covered.size === 0) return [];
  const out: EditionRow[] = [];
  for (const edition of others) {
    const added = languagesOf(edition.language).filter((l) => !covered.has(l));
    if (added.length === 0) continue;
    for (const l of added) covered.add(l);
    out.push(edition);
  }
  return out;
}

function checkFacts(where: string, record: EditionFacts, today: string): string[] {
  const problems: string[] = [];
  for (const tag of languageTags(record.language)) {
    if (!LANGUAGE_TAG.test(tag)) continue; // the schema reports the format
    const language = tag.split('-')[0]!;
    if (!LANGUAGE_NAMES[language]) {
      problems.push(
        `${where}.language "${tag}": no name for "${language}" in app/lib/datasheet.ts LANGUAGE_NAMES`
      );
    }
  }
  const date = record.date;
  if (typeof date === 'string' && DOCUMENT_DATE.test(date)) {
    if (date.length === 10) {
      const parsed = new Date(`${date}T00:00:00Z`);
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
        problems.push(`${where}.date "${date}": no such day`);
      }
    }
    // A shorter date compares against the same-length start of today
    if (date > today.slice(0, date.length)) {
      problems.push(`${where}.date "${date}": in the future`);
    }
  }
  return problems;
}

const sameFacts = (a: EditionFacts, b: EditionFacts) =>
  JSON.stringify(facts(a)) === JSON.stringify(facts(b));

/**
 * What the schema can't say about a `datasheet` block:
 * - an edition is a different document, so its link is not the primary's, the
 *   mirror's, another edition's, or one of `sources` (the same document
 *   elsewhere). Nor are the links in an edition's own `sources`;
 * - an edition says how it differs: a version, language, date or note, and not
 *   the very same version + language + date as the primary;
 * - language tags name a language the site can label; dates are real days and
 *   not in the future.
 *
 * `today` is YYYY-MM-DD.
 */
export function checkDatasheet(datasheet: unknown, today: string): string[] {
  if (!datasheet || typeof datasheet !== 'object' || Array.isArray(datasheet)) return [];
  const ds = datasheet as Datasheet;
  const problems = checkFacts('datasheet', ds, today);
  const hasFacts = editionLabel(facts(ds)) !== '';
  if (hasFacts && !text(ds.url)) {
    problems.push('datasheet: version, language and date describe `url`, which is missing');
  }
  if (ds.editions == null) return problems;
  if (!Array.isArray(ds.editions)) return problems; // the schema reports it
  if (!text(ds.url)) {
    problems.push('datasheet.editions: other editions need a primary `url`');
  }
  const sources = new Set(sourceList(ds.sources).map((s) => s.url));
  // Every link of every edition: its url and its own sources
  const seen = new Set<string>();
  const checkLink = (where: string, url: string) => {
    if (url === ds.url) {
      problems.push(`${where}: is the primary datasheet.url; an edition is another document`);
    }
    if (url === ds.mirror?.url) {
      problems.push(`${where}: is our mirror of the primary`);
    }
    if (sources.has(url)) {
      problems.push(
        `${where}: also in datasheet.sources; those are the primary on another host, editions are other documents`
      );
    }
    if (seen.has(url)) problems.push(`${where}: listed twice`);
    seen.add(url);
  };
  ds.editions.forEach((edition, i) => {
    if (!edition || typeof edition !== 'object' || !text(edition.url)) return; // the schema reports it
    const where = `datasheet.editions[${i}]`;
    checkLink(`${where}.url`, edition.url);
    sourceList(edition.sources).forEach((s, j) => checkLink(`${where}.sources[${j}].url`, s.url));
    if (editionLabel(facts(edition)) === '' && !text(edition.notes)) {
      problems.push(`${where}: say how it differs (version, language, date or notes)`);
    } else if (hasFacts && !text(edition.notes) && sameFacts(edition, ds)) {
      problems.push(
        `${where}: same version, language and date as the primary; the same file on another host goes in datasheet.sources`
      );
    }
    problems.push(...checkFacts(where, edition, today));
  });
  return problems;
}
