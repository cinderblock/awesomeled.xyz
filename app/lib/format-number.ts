const formats = new Map<string, Intl.NumberFormat>();

/**
 * `n.toLocaleString('en-US', options)`, without what makes that slow. The
 * browser's first formatter keeps a phone busy for a sixteenth of a second, and
 * making one costs far more than using it. So each is made once, and a whole
 * number that is shown as it is gets its commas here.
 */
export function formatNumber(n: number, options?: Intl.NumberFormatOptions): string {
  const asItIs = !options || Object.keys(options).every((key) => key === 'maximumFractionDigits');
  if (asItIs && Number.isSafeInteger(n) && !Object.is(n, -0)) {
    return String(n).replace(/\B(?=(\d{3})+$)/g, ',');
  }
  const key = options ? JSON.stringify(options) : '';
  let format = formats.get(key);
  if (!format) formats.set(key, (format = new Intl.NumberFormat('en-US', options)));
  return format.format(n);
}
