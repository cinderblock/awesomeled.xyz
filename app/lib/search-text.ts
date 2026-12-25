/**
 * How search reads text: the one place that decides which spellings are the
 * same. Site search, the category tables' search boxes, and the designer's
 * pickers all go through it, on both sides: the text searched and the query.
 *
 * Two forms of everything are compared. The *plain* form is what was written,
 * lower-cased. The *folded* form also settles the things people write several
 * ways: "Art-Net" / "ArtNet" / "art net", "12 V" / "12v" / "12 volts",
 * "RPi" / "Raspberry Pi", "E1.31" / "sACN". Matching either is a match, so
 * folding only ever adds spellings.
 */

/** Lower-case, strip accents, unify the many dashes and spaces. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u00a0\u2009\u202f]/g, ' ');
}

/** Letters and digits only: "WS2812-B" and "ws 2812 b" squash to the same thing. */
export function squash(s: string): string {
  return normalize(s).replace(/[^a-z0-9]+/g, '');
}

const UNIT = 'v|volts?|vdc|a|amps?|ma|w|watts?|mm|cm|m|awg|khz|mhz';
/** Units spelled more than one way, and the form they settle on */
const UNITS: Record<string, string> = {
  volt: 'v',
  volts: 'v',
  vdc: 'v',
  amp: 'a',
  amps: 'a',
  watt: 'w',
  watts: 'w',
};

/**
 * What gets folded, applied to normalized text in this order. Two names for
 * one thing belong here only when they mean the same everywhere on the site;
 * another name for one product goes in that entry's `aliases`.
 */
const FOLDS: [RegExp, (...groups: string[]) => string][] = [
  [/\bart[ -]?net(?![a-z])/g, () => 'artnet'],
  [/\bwi[ -]?fi(?![a-z])/g, () => 'wifi'],
  // E1.31 is the standard's number, sACN its everyday name
  [/\be[ -]?1\.?31\b/g, () => 'sacn'],
  [/\b(?:r|ras|raspberry[ -]?)pi[ -]?(?=\d)/g, () => 'raspberrypi '],
  [/\b(?:r|ras|raspberry[ -]?)pi(?![a-z0-9])/g, () => 'raspberrypi'],
  // A number and its unit: "12 V", "12-volt", and "12V" are one word
  [
    new RegExp(`(^|[^a-z0-9.])(\\d+(?:\\.\\d+)?)[ -]?(${UNIT})(?![a-z0-9])`, 'g'),
    (_, before, number, unit) => `${before}${number}${UNITS[unit] ?? unit}`,
  ],
];

/** Normalized text with every spelling variant settled on one form. */
export function fold(s: string): string {
  let text = normalize(s);
  for (const [pattern, replace] of FOLDS) text = text.replace(pattern, replace);
  return text;
}

/**
 * Drop the punctuation inside words ("ws-2812" → "ws2812"), but not between
 * the digits of a number or a range: "1.5a" is not "15a", "3-5v" not "35v".
 */
function glue(s: string): string {
  return s.replace(/[a-z0-9][a-z0-9._'+-]*/g, (word) =>
    word.replace(/[._'-]+/g, (mark, at: number) => {
      const digits = /\d/.test(word[at - 1]) && /\d/.test(word[at + mark.length] ?? '');
      return digits ? mark : '';
    })
  );
}

/** Folded text ready to be searched in. */
export function foldText(s: string): string {
  return glue(fold(s));
}

/** One word of a query, in both forms. */
export interface QueryTerm {
  /** As typed, normalized ("rpi", "art net") */
  plain: string;
  /** After folding ("raspberrypi", "artnet") */
  folded: string;
}

/** Split a query into the terms that must all match. */
export function queryTerms(query: string): QueryTerm[] {
  const { text, spans } = foldSpans(normalizeSpans(query));
  return [...text.matchAll(/\S+/g)].map((word) => {
    const from = spans[word.index][0];
    const to = spans[word.index + word[0].length - 1][1];
    return { plain: normalize(query.slice(from, to)), folded: glue(word[0]) };
  });
}

const QUANTITY = new RegExp(`^\\d+(?:\\.\\d+)?[ -]?(?:${UNIT})$`);

/**
 * Whether text holds a term, anywhere in a word ("2812" is in "ws2812").
 * A quantity has to match from its first digit: "5v" is not in "15v".
 */
export function holds(text: string, term: string): boolean {
  if (!QUANTITY.test(term)) return text.includes(term);
  for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + 1)) {
    if (at === 0 || !/[\d.]/.test(text[at - 1])) return true;
  }
  return false;
}

/** Text prepared once, then asked about many terms. */
export interface SearchableText {
  plain: string;
  folded: string;
}

export function searchable(text: string): SearchableText {
  return { plain: normalize(text), folded: foldText(text) };
}

export function matchesTerm(text: SearchableText, term: QueryTerm): boolean {
  return holds(text.plain, term.plain) || holds(text.folded, term.folded);
}

// ---------------------------------------------------------------------------
// Highlighting: the same forms, with a way back to the original characters
// ---------------------------------------------------------------------------

/** Text whose every character knows which stretch of the original it stands for. */
interface SpannedText {
  text: string;
  spans: [from: number, to: number][];
}

function normalizeSpans(original: string): SpannedText {
  let text = '';
  const spans: SpannedText['spans'] = [];
  for (let at = 0; at < original.length; at++) {
    // One character may become none (a combining accent) or several
    for (const char of normalize(original[at])) {
      text += char;
      spans.push([at, at + 1]);
    }
  }
  return { text, spans };
}

/** fold(), keeping track of where each character came from. */
function foldSpans(input: SpannedText): SpannedText {
  let { text, spans } = input;
  for (const [pattern, replace] of FOLDS) {
    let folded = '';
    const foldedSpans: SpannedText['spans'] = [];
    let done = 0;
    const copy = (from: number, to: number) => {
      folded += text.slice(from, to);
      for (let k = from; k < to; k++) foldedSpans.push(spans[k]);
    };
    for (const match of text.matchAll(pattern)) {
      const was = match[0];
      const now = replace(was, ...match.slice(1));
      const end = match.index + was.length;
      // Characters both forms start and end with stand for themselves; what is
      // between them stands for everything it replaced
      let head = 0;
      while (head < was.length && head < now.length && was[head] === now[head]) head++;
      let tail = 0;
      while (
        tail < was.length - head &&
        tail < now.length - head &&
        was[was.length - 1 - tail] === now[now.length - 1 - tail]
      ) {
        tail++;
      }
      copy(done, match.index + head);
      const from = spans[match.index + Math.min(head, was.length - 1)][0];
      const to = spans[Math.max(end - tail - 1, match.index)][1];
      for (const char of now.slice(head, now.length - tail)) {
        folded += char;
        foldedSpans.push([from, Math.max(from, to)]);
      }
      copy(end - tail, end);
      done = end;
    }
    copy(done, text.length);
    text = folded;
    spans = foldedSpans;
  }
  return { text, spans };
}

function squashSpans({ text, spans }: SpannedText): SpannedText {
  const kept = [...text].flatMap((char, k) => (/[a-z0-9]/.test(char) ? [k] : []));
  return { text: kept.map((k) => text[k]).join(''), spans: kept.map((k) => spans[k]) };
}

export interface TextPart {
  text: string;
  match: boolean;
}

/**
 * Split text into matched / unmatched runs. A term is marked where it is
 * written as typed; failing that, where another spelling of it is ("art net"
 * marks "Art-Net", "rpi" marks "Raspberry Pi"). Fuzzy matches are not marked,
 * which is fine: the highlight is a reading aid, not the reason a row is
 * listed.
 */
export function highlightParts(text: string, query: string): TextPart[] {
  const terms = queryTerms(query);
  if (terms.length === 0 || text === '') return [{ text, match: false }];
  const plain = normalizeSpans(text);
  const squashed = squashSpans(foldSpans(plain));
  const marks = new Array<boolean>(text.length).fill(false);
  const mark = (within: SpannedText, term: string): boolean => {
    let at = within.text.indexOf(term);
    if (at === -1) return false;
    for (; at !== -1; at = within.text.indexOf(term, at + term.length)) {
      marks.fill(true, within.spans[at][0], within.spans[at + term.length - 1][1]);
    }
    return true;
  };
  for (const term of terms) {
    if (mark(plain, term.plain)) continue;
    const folded = squash(term.folded);
    if (folded.length >= 2) mark(squashed, folded);
  }
  const parts: TextPart[] = [];
  let start = 0;
  for (let k = 1; k <= text.length; k++) {
    if (k === text.length || marks[k] !== marks[start]) {
      parts.push({ text: text.slice(start, k), match: marks[start] });
      start = k;
    }
  }
  return parts;
}
