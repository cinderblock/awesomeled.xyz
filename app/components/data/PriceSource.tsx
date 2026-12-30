import { History } from 'lucide-react';
import { useNow } from '~/hooks/useNow';
import { PriceOptionList } from '~/components/data/PriceOptions';
import { formatPriceText, parsePrice, usdEquivalent } from '~/lib/currency';
import { priceOptions } from '~/lib/price-options';
import {
  type PriceSource,
  PRICE_STALE_MONTHS,
  isNoLongerSold,
  isPriceStale,
  sourceLabel,
} from '~/lib/price-source';
import { formatNumber } from '~/lib/format-number';

/**
 * "as of 2026-11-18 · LCSC C155753" under a price on the entry page, linking
 * the source when known. Flags prices older than PRICE_STALE_MONTHS once
 * mounted (staleness depends on the viewer's clock, not the build's).
 * Discontinued products read "last list price" instead and are never stale.
 */
export function PriceAsOf({ source, status }: { source: PriceSource | null; status?: unknown }) {
  const now = useNow();
  const ended = isNoLongerSold(status);
  if (!source) {
    return (
      <span className="price-as-of price-as-of--unknown">
        {ended ? 'last list price; ' : ''}price date not recorded
      </span>
    );
  }
  const label = sourceLabel(source);
  const stale = isPriceStale(source, now, status);
  return (
    <span className={`price-as-of${stale ? ' price-as-of--stale' : ''}`}>
      {stale && <History size={12} aria-hidden="true" className="price-as-of-icon" />}
      {ended ? 'last list price, ' : ''}as of{' '}
      <time dateTime={source.retrieved}>{source.retrieved}</time>
      {label && (
        <>
          {' · '}
          {source.url ? (
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {label}
            </a>
          ) : (
            label
          )}
        </>
      )}
      {stale && <> — over {PRICE_STALE_MONTHS} months old, may have changed</>}
      {source.notes && <span className="price-as-of-notes"> ({source.notes})</span>}
    </span>
  );
}

/**
 * Small clock mark before a table price that is older than
 * PRICE_STALE_MONTHS. Renders nothing on the server / first paint.
 */
export function PriceStaleMark({
  source,
  status,
}: {
  source: PriceSource | null;
  status?: unknown;
}) {
  const now = useNow();
  if (!isPriceStale(source, now, status)) return null;
  return (
    <span className="price-stale-mark">
      <History size={11} aria-hidden="true" />
      <span className="sr-only">price from {source!.retrieved}, may be out of date: </span>
    </span>
  );
}

const PRICE_LABELS = new Set(['free', 'varies', 'contact', 'unknown']);

function priceText(v: unknown): string | null {
  if (typeof v === 'string' && PRICE_LABELS.has(v.trim().toLowerCase())) {
    return v.trim().toLowerCase();
  }
  const parsed = parsePrice(v);
  return parsed ? formatPriceText(parsed) : null;
}

/**
 * Entry-page price: a single price, a street-price range, published quantity
 * tiers (`[{qty, price, sku}]`) or versions (`[{name, price, form, …}]`),
 * followed by the "as of" provenance line.
 */
export function PriceDetail({
  value,
  source,
  status,
}: {
  value: unknown;
  source: PriceSource | null;
  status?: unknown;
}) {
  let body: React.ReactNode;
  const options = priceOptions(value);
  if (options) {
    body = <PriceOptionList options={options} sku />;
  } else if (Array.isArray(value)) {
    const rows = value.map((row) => (row ?? {}) as { qty?: unknown; sku?: unknown });
    // Quantity tiers usually all price one part: name it once above the list
    // instead of repeating it in a third column (which narrow cards squeeze
    // into one character per line).
    const skus = new Set(rows.map((r) => (typeof r.sku === 'string' ? r.sku : '')));
    const sharedSku = skus.size === 1 ? [...skus][0] : '';
    const perRowExtra = (r: (typeof rows)[number]) =>
      !sharedSku && typeof r.sku === 'string' ? r.sku : '';
    const hasExtra = rows.some((r) => perRowExtra(r) !== '');
    body = (
      <>
        {sharedSku && <span className="price-list-sku">{sharedSku}</span>}
        <ul className={`price-list${hasExtra ? ' price-list--extra' : ''}`}>
          {rows.map((r, i) => {
            const label = typeof r.qty === 'number' ? `${formatNumber(r.qty)}+` : null;
            return (
              <li key={i}>
                <span className="price-list-label">{label}</span>
                <span className="tabular-nums">{priceText(value[i]) ?? '-'}</span>
                {hasExtra && <span className="price-list-extra">{perRowExtra(r)}</span>}
              </li>
            );
          })}
        </ul>
      </>
    );
  } else {
    const parsed = parsePrice(value);
    const inDollars = parsed && usdEquivalent(parsed);
    body = (
      <>
        <span className="tabular-nums">{priceText(value) ?? String(value)}</span>
        {inDollars && <span className="price-converted">{inDollars}</span>}
      </>
    );
  }
  return (
    <div className="price-detail">
      {body}
      <PriceAsOf source={source} status={status} />
    </div>
  );
}
