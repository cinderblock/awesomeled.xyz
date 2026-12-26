/**
 * How a detail page shows its fields: titled cards of label/value rows, each
 * value linked, labeled, and followed by its sources. Entry pages and protocol
 * pages both use them.
 */

import { Link } from 'react-router';
import { DatasheetLine, MeasurementLine } from '~/components/data/Measured';
import { PriceAsOf, PriceDetail } from '~/components/data/PriceSource';
import { LinkRecord, UrlText } from '~/components/entry/LinkRecord';
import {
  FieldSources,
  LinkPills,
  NameLinkList,
  type FieldSource,
} from '~/components/ui/EntryLinks';
import { ValueBadges } from '~/components/ui/FeatureBadges';
import { LocalDate } from '~/components/ui/LocalDate';
import { formatPriceText, parsePrice } from '~/lib/currency';
import { fixedFieldLabel, humanizeKey, statedValue } from '~/lib/fields';
import { isPriceSource, type getPriceSource } from '~/lib/price-source';
import { BASIS_LABELS } from '~/lib/protocols/types';
import { escapeFilterValue, fieldNames, type InlineNameLinks } from '~/lib/relations';
import { TIER_LABELS, tierRank, type Tier } from '~/lib/tiers';
import type { Measurement } from '~/lib/types';
import { asLinkRecord } from '~/lib/url-label';

/** Filterable field keys, each with the display labels its table column shows its values under. */
export type FilterableFields = Map<string, Record<string, string> | undefined>;

// A field's key as a label, worded like the tables, filters and compare page
// word it: "gpio_voltage" -> "GPIO voltage", "soc" -> "SoC", not "Gpio
// Voltage" and "Soc". Keys that are already names (the "Wi-Fi" and "2.4GHz"
// of an open-ended map) are left as written. `path` is the field's dotted path,
// for the few fields whose label is fixed ("Weight (g)").
export function fieldLabel(key: string, path?: string): string {
  const fixed = path ? fixedFieldLabel(path) : undefined;
  if (fixed) return fixed;
  return /^[a-z0-9_]+$/.test(key) ? humanizeKey(key) : key;
}

export function Section({
  title,
  wide,
  children,
}: {
  title: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={`detail-section${wide ? ' detail-section--wide' : ''}`}>
      <h2 className="detail-section-title">{title}</h2>
      {children}
    </section>
  );
}

export function KeyValueGrid({
  entries,
  categoryPath,
  filterableFields,
  connectorNames = {},
  priceSource,
  nameLinks = {},
  sources = {},
  measurements = {},
  pathPrefix,
  labels = {},
  status,
}: {
  entries: [string, unknown][];
  categoryPath: string;
  filterableFields: FilterableFields;
  connectorNames?: Record<string, string>;
  /** Provenance for a top-level `price` row (undefined = not a price grid) */
  priceSource?: ReturnType<typeof getPriceSource>;
  nameLinks?: InlineNameLinks;
  /** The entry's `sources` map (field path → provenance) */
  sources?: Record<string, FieldSource | FieldSource[]>;
  /** The entry's `measurements` map (field path → measured values) */
  measurements?: Record<string, Measurement[]>;
  /** Dotted path of the group these entries sit in ("outputs"), for nameLinks/sources lookup */
  pathPrefix?: string;
  /** Labels for this page only, by dotted path, over the usual ones */
  labels?: Record<string, string>;
  status?: string | null;
}) {
  const ctx: FormatContext = {
    categoryPath,
    filterableFields,
    connectorNames,
    nameLinks,
    sources,
    measurements,
  };
  return (
    <dl className="detail-grid">
      {entries.map(([key, value]) => (
        <div key={key} className="detail-row">
          <dt className="detail-key detail-key--label">
            {labels[pathPrefix ? `${pathPrefix}.${key}` : key] ??
              fieldLabel(key, pathPrefix ? `${pathPrefix}.${key}` : key)}
          </dt>
          <dd className="detail-value">
            {key === 'price' && priceSource !== undefined ? (
              <>
                <PriceDetail value={value} source={priceSource} status={status} />
                <FieldSources sources={sources[key]} />
              </>
            ) : (
              <FieldDetail
                fieldKey={key}
                value={value}
                ctx={ctx}
                path={pathPrefix ? `${pathPrefix}.${key}` : key}
              />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface FormatContext {
  categoryPath: string;
  filterableFields: FilterableFields;
  connectorNames: Record<string, string>;
  nameLinks: InlineNameLinks;
  sources: Record<string, FieldSource | FieldSource[]>;
  measurements: Record<string, Measurement[]>;
}

/**
 * One field's value and its provenance: the sources it was read from, and
 * when it has measurements, the datasheet/measured pair (app/components/data/
 * Measured.tsx): "Datasheet <value>", its sources, then a "Measured" line for
 * each measurement.
 */
function FieldDetail({
  fieldKey,
  value,
  ctx,
  path,
}: {
  fieldKey: string;
  value: unknown;
  ctx: FormatContext;
  path: string;
}) {
  const measured = ctx.measurements[path] ?? [];
  const shown = formatValue(fieldKey, value, ctx, path);
  const sources = <FieldSources sources={ctx.sources[path]} />;
  if (measured.length === 0) {
    return (
      <>
        {shown}
        {sources}
      </>
    );
  }
  // Measured values are shown as written: no filter links, no nested tags
  const plain: FormatContext = {
    ...ctx,
    filterableFields: new Map(),
    nameLinks: {},
    measurements: {},
  };
  return (
    <div className="spec-lines">
      <DatasheetLine>{shown}</DatasheetLine>
      {sources}
      {measured.map((m, i) => (
        <MeasurementLine key={i} m={m}>
          {formatValue(fieldKey, m.value, plain, path)}
        </MeasurementLine>
      ))}
    </div>
  );
}

function formatValue(
  key: string,
  value: unknown,
  ctx: FormatContext,
  path: string = key
): React.ReactNode {
  const { categoryPath, filterableFields, connectorNames } = ctx;
  if (value === null || value === undefined) return <span className="data-table-null">-</span>;
  // An empty list that records "checked, none"
  const stated = statedValue(path, value);
  if (stated !== value) return String(stated);

  // Protocols are ids in the data: show their names, each a link to its page
  if (path === 'data.protocol' && ctx.nameLinks[path]) {
    return <LinkPills items={Object.values(ctx.nameLinks[path]).flat()} />;
  }
  if (path === 'data.protocol_basis') return BASIS_LABELS[String(value)] ?? String(value);

  // Name-list link fields (outputs.protocols, software.firmware, …): names
  // that match an entry become links to it, in place
  const linked = ctx.nameLinks[path];
  if (linked && (typeof value === 'string' || Array.isArray(value))) {
    const names = fieldNames(value);
    if (names.length) return <NameLinkList names={names} links={linked} />;
  }

  if (Array.isArray(value)) {
    const hasObjects = value.some((v) => v && typeof v === 'object' && !(v instanceof Date));
    if (hasObjects) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {value.map((item, idx) => (
            <div key={idx}>{formatValue(key, item, ctx, path)}</div>
          ))}
        </div>
      );
    }
    if (value.length > 0 && value.every((v) => typeof v === 'string' && v.startsWith('http'))) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
          {(value as string[]).map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="entry-value-link"
              style={{ overflowWrap: 'break-word' }}
            >
              <UrlText url={url} />
            </a>
          ))}
        </div>
      );
    }
    const arrBadges = ValueBadges({ value, categoryPath, fieldKey: key });
    if (arrBadges) return arrBadges;
    if (filterableFields.has(key)) {
      // The table's display labels, so the link text and its filter match the cells
      const labels = filterableFields.get(key);
      return (
        <span>
          {value.map((item, idx) => {
            const shown = labels?.[String(item)] ?? String(item);
            return (
              <span key={idx}>
                {idx > 0 && ', '}
                <Link
                  className="entry-value-link"
                  to={`${categoryPath}?f=${key}:${escapeFilterValue(shown)}`}
                >
                  {shown}
                </Link>
              </span>
            );
          })}
        </span>
      );
    }
    return value.join(', ');
  }

  // Non-USD prices are {amount, currency} objects — render them as money,
  // not as a nested key/value grid
  if (key === 'price' && typeof value === 'object' && !Array.isArray(value)) {
    const parsed = parsePrice(value);
    if (parsed) return formatPriceText(parsed);
  }

  // Nested price provenance (pricing.source, pricing.examples[].source)
  if (key === 'source' && isPriceSource(value)) {
    return <PriceAsOf source={value} />;
  }

  // Connector reference ({ref: <slug>, pins?, notes?}) → link into /connectors
  if (key === 'connector' && typeof value === 'object' && !(value instanceof Date)) {
    const { ref, pins, notes } = value as { ref?: unknown; pins?: unknown; notes?: unknown };
    if (typeof ref === 'string' && connectorNames[ref]) {
      return (
        <span>
          <Link className="entry-value-link" to={`/connectors/${ref}`}>
            {connectorNames[ref]}
          </Link>
          {typeof pins === 'number' ? `, ${pins}-pin` : ''}
          {typeof notes === 'string' ? ` (${notes})` : ''}
        </span>
      );
    }
  }

  // A link with a few words about it ({url, host, notes}, {name, page}):
  // one line instead of a nested grid of its keys
  const linkRecord = asLinkRecord(value);
  if (linkRecord) return <LinkRecord record={linkRecord} />;

  // Nested sub-object (e.g. power.voltage {min,max}, protocols {...})
  if (typeof value === 'object' && !(value instanceof Date)) {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).filter((k) => obj[k] != null);
    if (keys.length === 0) return <span className="data-table-null">-</span>;
    return (
      <dl className="detail-subgrid">
        {keys.map((k) => (
          <div key={k} className="detail-row">
            <dt className="detail-key detail-key--label">{fieldLabel(k, `${path}.${k}`)}</dt>
            <dd>
              <FieldDetail fieldKey={k} value={obj[k]} ctx={ctx} path={`${path}.${k}`} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }

  const badges = ValueBadges({ value, categoryPath, fieldKey: key });
  if (badges) return badges;

  if (typeof value === 'boolean') {
    if (filterableFields.has(key)) {
      return (
        <Link className="entry-value-link" to={`${categoryPath}?f=${key}:${value ? 'yes' : 'no'}`}>
          {value ? 'Yes' : 'No'}
        </Link>
      );
    }
    return value ? 'Yes' : 'No';
  }

  if (value instanceof Date) return <LocalDate date={value} />;

  const strValue = String(value);
  // Enum values with a display label (commercial tier "pro-kit" → "Pro kit")
  const shown =
    path === 'pricing.tier' && tierRank(value) != null ? TIER_LABELS[value as Tier] : strValue;

  if (strValue.startsWith('http')) {
    return (
      <a
        href={strValue}
        target="_blank"
        rel="noopener noreferrer"
        className="entry-value-link"
        style={{ overflowWrap: 'break-word' }}
      >
        <UrlText url={strValue} />
      </a>
    );
  }

  if (filterableFields.has(key)) {
    // The table column's display label, so the link's filter matches its cells
    const label = filterableFields.get(key)?.[strValue] ?? shown;
    return (
      <Link
        className="entry-value-link"
        to={`${categoryPath}?f=${key}:${escapeFilterValue(label)}`}
      >
        {label}
      </Link>
    );
  }

  return shown;
}
