const formats = new Map<string, Intl.NumberFormat>();

/**
 * `n.toLocaleString('en-US', options)`, with each formatter made once. Making
 * one costs far more than using it, and a table formats hundreds of numbers
 * while a phone waits for the page to answer.
 */
export function formatNumber(n: number, options?: Intl.NumberFormatOptions): string {
  const key = options ? JSON.stringify(options) : '';
  let format = formats.get(key);
  if (!format) formats.set(key, (format = new Intl.NumberFormat('en-US', options)));
  return format.format(n);
}
