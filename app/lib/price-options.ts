/**
 * Versions of one product at different prices
 * (common.json#/definitions/price_options): a bare board or a Ready to run
 * unit, an antenna choice, a license size. The buyer picks one. Distinct from
 * quantity tiers (`[{qty, price}]`), where one part gets cheaper in bulk.
 */

import { formatPriceSpan, formatPriceText, parsePrice, type ParsedPrice } from './currency';
import { formatNumber } from './format-number';

export const PRICE_FORM_LABELS = {
  'bare-board': 'Bare board',
  enclosed: 'Enclosed',
  'ready-to-run': 'Ready to run',
  kit: 'Kit',
} as const;
export type PriceForm = keyof typeof PRICE_FORM_LABELS;

const ALL_OF_FORM: Record<PriceForm, string> = {
  'bare-board': 'All are bare boards',
  enclosed: 'All are enclosed',
  'ready-to-run': 'All are ready to run',
  kit: 'All are kits',
};

export interface PriceOption {
  name: string;
  price: unknown;
  form?: PriceForm;
  /** What this version comes with ("power supply and enclosure") */
  includes?: string;
  /** Pixels a license covers */
  pixels?: number;
  sku?: string;
  /** This version's own store page */
  url?: string;
}

/** The named versions a price lists; null for a single price or quantity tiers. */
export function priceOptions(value: unknown): PriceOption[] | null {
  if (!Array.isArray(value)) return null;
  const options = value.filter(
    (row): row is PriceOption =>
      row != null && typeof row === 'object' && typeof (row as PriceOption).name === 'string'
  );
  return options.length > 0 ? options : null;
}

/** "$255–$510": the cheapest and dearest version. '' when none has a figure. */
export function optionsRange(options: PriceOption[]): string {
  return formatPriceSpan(
    options.map((o) => parsePrice(o.price)).filter((p): p is ParsedPrice => p != null)
  );
}

/** One version's price as written ("$510", "contact"). */
export function optionPrice(option: PriceOption): string {
  const parsed = parsePrice(option.price);
  if (parsed) return formatPriceText(parsed, parsed.amount % 1 !== 0);
  return typeof option.price === 'string' ? option.price : '-';
}

/** The form every version has, to say once under the list instead of on each. */
export function sharedForm(options: PriceOption[]): PriceForm | null {
  const forms = new Set(options.map((o) => o.form));
  const [form] = forms;
  return forms.size === 1 && form ? form : null;
}

/** "All are bare boards", when they are. */
export function sharedFormText(options: PriceOption[]): string | null {
  const form = sharedForm(options);
  return form && ALL_OF_FORM[form];
}

/** What a version's name leaves unsaid: its form, contents, and license size. */
export function optionDetail(option: PriceOption, shared: PriceForm | null = null): string {
  const form = option.form ? PRICE_FORM_LABELS[option.form] : null;
  const says = (text: string) => option.name.toLowerCase().includes(text.toLowerCase());
  const parts = [];
  if (form && option.form !== shared && !says(form)) parts.push(form);
  if (option.includes) parts.push(option.includes);
  if (option.pixels != null && !says(`${option.pixels} pixels`)) {
    parts.push(`${formatNumber(option.pixels)} pixels`);
  }
  return parts.join(', ');
}

/** "Bare board $255; Ready to run $510 (power supply and enclosure)" */
export function optionsText(options: PriceOption[]): string {
  return options
    .map((o) => {
      const detail = optionDetail(o);
      return `${o.name} ${optionPrice(o)}${detail ? ` (${detail})` : ''}`;
    })
    .join('; ');
}

/** The versions in a few words, for a card: "Bare board · Ready to run", "4 versions" */
export function optionsSummary(options: PriceOption[]): string {
  const names = options.map((o) => o.name).join(' · ');
  return options.length === 2 && names.length <= 32 ? names : `${options.length} versions`;
}
