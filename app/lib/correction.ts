/**
 * The correction form (.github/ISSUE_TEMPLATE/1-correction.yml) filled in for
 * one fact, so whoever spots a mistake only has to say what is right.
 */

import { asRange } from './detail-rows';
import { absoluteUrl, newIssueUrl } from './site';

/** A value short and plain enough to repeat in the form, or null */
function inWords(value: unknown): string | null {
  const range = asRange(value);
  if (range) {
    const { min, max } = range;
    if (min == null) return `up to ${max}`;
    return max == null ? `at least ${min}` : `${min} to ${max}`;
  }
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (Array.isArray(value)) {
    const items = value.map(inWords);
    return items.includes(null) ? null : inWords(items.join(', '));
  }
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value);
  return text && text.length <= 80 ? text : null;
}

export function factCorrectionUrl({
  name,
  path,
  label,
  field,
  value,
}: {
  /** The entry's name, and the site path of its page */
  name: string;
  path: string;
  /** The fact's label on the page ("Max pixels per output") */
  label: string;
  /** Its dotted path in the entry's file ("outputs.pixels.max_per_output") */
  field: string;
  value: unknown;
}): string {
  const listed = inWords(value);
  return newIssueUrl({
    template: '1-correction.yml',
    title: `Correction: ${name}, ${label}`,
    entry: absoluteUrl(path),
    wrong: [
      `${label} (${field})`,
      ...(listed == null ? [] : [`Listed now: ${listed}`]),
      'Should be: ',
    ].join('\n'),
  });
}
