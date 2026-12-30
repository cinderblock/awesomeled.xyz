/**
 * How a detail page shows its fields: titled cards of label/value rows, each
 * value linked, labeled, and followed by its sources. Entry pages and protocol
 * pages both use them.
 */

import { Flag } from 'lucide-react';
import { Link } from 'react-router';
import { Quantity } from '~/components/data/FieldValue';
import { DatasheetLine, MeasurementLine } from '~/components/data/Measured';
import { UnconfirmedTag } from '~/components/data/Unconfirmed';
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
import { MoreInfo } from '~/components/ui/MoreInfo';
import { Tooltip } from '~/components/ui/Tooltip';
import { factCorrectionUrl } from '~/lib/correction';
import { formatPriceText, parsePrice } from '~/lib/currency';
import {
  asRange,
  detailRows,
  isLong,
  type DetailRow,
  type FieldInfo,
  type Range,
} from '~/lib/detail-rows';
import { fixedFieldLabel, humanizeKey, statedValue } from '~/lib/fields';
import { isPriceSource, type getPriceSource } from '~/lib/price-source';
import { BASIS_LABELS } from '~/lib/protocols/types';
import { escapeFilterValue, fieldNames, type InlineNameLinks } from '~/lib/relations';
import { TIER_LABELS, tierRank, type Tier } from '~/lib/tiers';
import type { Measurement, Unconfirmed } from '~/lib/types';
import { asLinkRecord } from '~/lib/url-label';
import { formatNumber } from '~/lib/format-number';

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
  unconfirmed = {},
  pathPrefix,
  labels = {},
  fields = {},
  status,
  subject,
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
  /** The entry's `unconfirmed` map (field path → why it is in doubt) */
  unconfirmed?: Record<string, Unconfirmed>;
  /** Dotted path of the group these entries sit in ("outputs"), for nameLinks/sources lookup */
  pathPrefix?: string;
  /** Labels for this page only, by dotted path, over the usual ones */
  labels?: Record<string, string>;
  /** Units and meanings of the entry's fields, by dotted path */
  fields?: Record<string, FieldInfo>;
  status?: string | null;
  /** Whose facts these are; each fact then offers a correction */
  subject?: Subject;
}) {
  const ctx: FormatContext = {
    categoryPath,
    filterableFields,
    connectorNames,
    nameLinks,
    sources,
    measurements,
    unconfirmed,
    fields,
    subject,
  };
  return (
    <dl className="detail-grid">
      {detailRows(entries, pathPrefix).map((row) => (
        <Row key={row.path} row={row} label={labels[row.path]} ctx={ctx}>
          {row.key === 'price' && priceSource !== undefined && (
            <>
              <PriceDetail value={row.value} source={priceSource} status={status} />
              <FieldSources sources={sources[row.key]} />
            </>
          )}
        </Row>
      ))}
    </dl>
  );
}

/** One label with its value. A sentence or more goes under both, at full width. */
function Row({
  row: { key, path, value, note },
  label = fieldLabel(key, path),
  ctx,
  children,
}: {
  row: DetailRow;
  label?: string;
  ctx: FormatContext;
  /** Shown instead of the value as the field describes it */
  children?: React.ReactNode;
}) {
  const meaning = ctx.fields[path]?.description;
  const notes = [...(asRange(value)?.notes ?? []), ...(note ? [note] : [])];
  const correction =
    ctx.subject && !holdsRows(key, value, ctx)
      ? factCorrectionUrl({ ...ctx.subject, label, field: path, value })
      : null;
  return (
    <div className="detail-row">
      <dt className="detail-key detail-key--label">
        {meaning ? (
          <MoreInfo label={label} ariaLabel={`${label}: what it means`} className="detail-meaning">
            <p className="more-info-text">{meaning}</p>
            {correction && (
              <p className="more-info-text">
                <a href={correction} target="_blank" rel="noopener noreferrer">
                  Suggest a correction
                </a>
              </p>
            )}
          </MoreInfo>
        ) : (
          label
        )}
      </dt>
      <dd className={`detail-value${isLong(value) ? ' detail-value--long' : ''}`}>
        {children || <FieldDetail fieldKey={key} value={value} ctx={ctx} path={path} />}
        {notes
          .filter((text) => !isLong(text))
          .map((text) => (
            <span key={text} className="detail-note">
              {text}
            </span>
          ))}
        {correction && (
          <Tooltip content="Suggest a correction on GitHub">
            <a
              className="fact-correction"
              href={correction}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Suggest a correction: ${label}`}
            >
              <Flag size={12} aria-hidden="true" />
            </a>
          </Tooltip>
        )}
      </dd>
      {notes.filter(isLong).map((text) => (
        <dd key={text} className="detail-value detail-value--long detail-note">
          {text}
        </dd>
      ))}
    </div>
  );
}

/** The entry a fact belongs to: its name, and the site path of its page */
export interface Subject {
  name: string;
  path: string;
}

/** Whether formatValue draws a value as rows of its own, each a fact by itself */
function holdsRows(key: string, value: unknown, ctx: FormatContext): boolean {
  if (Array.isArray(value)) return value.some((item) => holdsRows(key, item, ctx));
  if (!value || typeof value !== 'object' || value instanceof Date) return false;
  if (key === 'price' && parsePrice(value)) return false;
  if (key === 'source' && isPriceSource(value)) return false;
  if (key === 'connector') {
    const { ref } = value as { ref?: unknown };
    if (typeof ref === 'string' && ctx.connectorNames[ref]) return false;
  }
  return !asLinkRecord(value) && !asRange(value);
}

interface FormatContext {
  categoryPath: string;
  filterableFields: FilterableFields;
  connectorNames: Record<string, string>;
  nameLinks: InlineNameLinks;
  sources: Record<string, FieldSource | FieldSource[]>;
  measurements: Record<string, Measurement[]>;
  unconfirmed: Record<string, Unconfirmed>;
  fields: Record<string, FieldInfo>;
  subject?: Subject;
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
  const formatted = formatValue(fieldKey, value, ctx, path);
  const shown = ctx.unconfirmed[path] ? (
    <>
      {formatted} <UnconfirmedTag />
    </>
  ) : (
    formatted
  );
  // A range is one value, whichever of its ends a source is about
  const paths = asRange(value) ? [path, `${path}.min`, `${path}.max`] : [path];
  const sources = paths.map((p) => <FieldSources key={p} sources={ctx.sources[p]} />);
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
    if (isLong(value)) {
      return (
        <ul className="field-list">
          {value.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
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

  const range = asRange(value);
  if (range) return <RangeText range={range} path={path} ctx={ctx} />;

  // Nested sub-object (protocols {...}, physical {...})
  if (typeof value === 'object' && !(value instanceof Date)) {
    const rows = detailRows(Object.entries(value), path);
    if (rows.length === 0) return <span className="data-table-null">-</span>;
    return (
      <dl className="detail-subgrid">
        {rows.map((row) => (
          <Row key={row.path} row={row} ctx={ctx} />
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

  const field = ctx.fields[path];
  if (field?.quantity) return <Quantity field={field} value={value} />;
  if (typeof value === 'number' && field?.kind === 'number') return formatNumber(value);
  return shown;
}

/** "5–13 V", "up to 5 V", "at least 3.5 V" */
function RangeText({ range, path, ctx }: { range: Range; path: string; ctx: FormatContext }) {
  const { min, max } = range;
  const field = ctx.fields[`${path}.${min == null ? 'max' : 'min'}`] ?? {};
  if (min == null) {
    return (
      <>
        up to <Quantity field={field} value={max} />
      </>
    );
  }
  if (max == null) {
    return (
      <>
        at least <Quantity field={field} value={min} />
      </>
    );
  }
  return <Quantity field={field} value={min} to={min === max ? undefined : max} />;
}
