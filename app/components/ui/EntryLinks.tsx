import { createContext, useContext } from 'react';
import { Link } from 'react-router';
import { archivedCopy, type DeadLinks } from '~/lib/dead-links';
import type { LinkItem, LinkRow } from '~/lib/relations';
import { CATEGORIES, type SourceRecord } from '~/lib/types';

export type FieldSource = SourceRecord;

/** The page's dead links, so a source line opens the archived copy instead */
export const DeadLinksContext = createContext<DeadLinks>(new Map());

// Long lists collapse the rest behind a tap-to-expand "+N more": rows in the
// full-width link sections after 24, lists inside a (narrow) field card after
// 12. A list only collapses when that hides more than a few items.
const ROW_LIMIT = 24;
const CARD_LIMIT = 12;
const COLLAPSE_SLACK = 4;

const categoryById = new Map(CATEGORIES.map((c) => [c.id, c]));

/**
 * One link to another entry, colored by the TARGET's category so a row that
 * mixes pixels and pixel ICs (or controllers and adapters) reads at a glance.
 * Everything a reader might need is visible inline — the name as the source
 * listed it ("as WS2812B") and any notes — never hidden behind a hover.
 */
export function EntryLinkPill({ item }: { item: LinkItem }) {
  const category = item.category ? categoryById.get(item.category) : undefined;
  const style = category
    ? ({ '--category-hue': category.color.hue } as React.CSSProperties)
    : undefined;

  let pill: React.ReactNode;
  if (item.category && item.id) {
    pill = (
      <Link
        className="entry-related-link category-theme"
        style={style}
        to={`/${item.category}/${item.id}`}
      >
        {item.name}
      </Link>
    );
  } else if (item.to) {
    pill = (
      <Link className="entry-related-link" to={item.to}>
        {item.name} →
      </Link>
    );
  } else if (item.url) {
    pill = (
      <a className="entry-related-link" href={item.url} target="_blank" rel="noopener noreferrer">
        {item.name}
      </a>
    );
  } else {
    pill = <span className="entry-related-link entry-related-link--plain">{item.name}</span>;
  }

  const extra = [item.via ? `as ${item.via}` : null, item.notes].filter(Boolean).join(' — ');
  if (!extra && !item.source) return pill;
  return (
    <div className="entry-related-item">
      {pill}
      {extra && <span className="entry-related-note">{extra}</span>}
      {item.source && <SourceLink source={item.source} />}
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * "source: advateklights.com, 2026-11-18" — the provenance of one fact,
 * visible inline. What the source says (`notes`, often a quote) is one tap
 * away, so a long quote doesn't bury a narrow card.
 */
function SourceLink({ source }: { source: FieldSource }) {
  const archived = archivedCopy(useContext(DeadLinksContext), source.url);
  return (
    <div className="entry-source">
      source:{' '}
      <a href={archived ?? source.url} target="_blank" rel="noopener noreferrer">
        {hostOf(source.url)}
      </a>
      {archived && ' (archived)'}
      {source.retrieved ? `, ${source.retrieved}` : ''}
      {source.notes && (
        <details className="entry-source-note">
          <summary>note</summary>
          <span className="entry-source-note-body">{source.notes}</span>
        </details>
      )}
    </div>
  );
}

/** Provenance line(s) under a field value (the entry's `sources[path]`) */
export function FieldSources({ sources }: { sources?: FieldSource | FieldSource[] }) {
  if (!sources) return null;
  const list = (Array.isArray(sources) ? sources : [sources]).filter((s) => s && s.url);
  if (list.length === 0) return null;
  return (
    <div className="entry-field-sources">
      {list.map((s, i) => (
        <SourceLink key={i} source={s} />
      ))}
    </div>
  );
}

/** Links side by side; a long list folds up behind "+N more" */
export function LinkPills({ items, limit = ROW_LIMIT }: { items: LinkItem[]; limit?: number }) {
  const shown = items.length > limit + COLLAPSE_SLACK ? limit : items.length;
  const head = items.slice(0, shown);
  const rest = items.slice(shown);
  return (
    <div className="entry-related">
      {head.map((item, i) => (
        <EntryLinkPill key={i} item={item} />
      ))}
      {rest.length > 0 && (
        <details className="entry-related-more">
          <summary>+{rest.length} more</summary>
          <div className="entry-related">
            {rest.map((item, i) => (
              <EntryLinkPill key={i} item={item} />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * A row's items, split into labeled sub-groups when they span categories
 * ("Driven by: Controllers … / Adapters …").
 */
function RowItems({ items }: { items: LinkItem[] }) {
  const groups = new Map<string, LinkItem[]>();
  for (const item of items) {
    const key = item.category ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  if (groups.size <= 1) return <LinkPills items={items} />;
  return (
    <div className="entry-related-groups">
      {[...groups].map(([category, list]) => (
        <div key={category} className="entry-related-group">
          <span className="entry-related-group-label">
            {categoryById.get(category)?.name ?? 'Other'}
          </span>
          <LinkPills items={list} />
        </div>
      ))}
    </div>
  );
}

/** Labeled link rows for an entry page section ("Works with", "Related products") */
export function EntryLinkRows({ rows }: { rows: LinkRow[] }) {
  return (
    <dl className="detail-grid detail-grid--links">
      {rows.map((row) => (
        <div key={`${row.label} ${row.subject ?? ''}`} className="detail-row">
          <dt className="detail-key">
            {row.label}
            {row.subject && (
              <>
                {' '}
                {/* A maker or protocol name keeps its own spelling */}
                <span className="detail-key-subject">
                  {row.subjectTo ? <Link to={row.subjectTo}>{row.subject}</Link> : row.subject}
                </span>
              </>
            )}
          </dt>
          <dd className="detail-value">
            <RowItems items={row.items} />
            {row.note && <p className="entry-related-row-note">{row.note}</p>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A name-list field (e.g. `outputs.protocols`) rendered in place: names that
 * resolve to entries become links, the rest stay plain text. One name can
 * resolve to several entries (GS8208 is both a pixel and a pixel IC); each
 * gets its own link, labeled with its category.
 */
export function NameLinkList({
  names,
  links,
}: {
  names: string[];
  links: Record<string, LinkItem[]>;
}) {
  const items: LinkItem[] = names.flatMap((name) => {
    const targets = links[name] ?? [];
    if (targets.length === 0) return [{ name }];
    return targets.map((t) => ({
      ...t,
      name:
        targets.length > 1
          ? `${name} (${categoryById.get(t.category ?? '')?.name ?? t.category})`
          : name,
      via: undefined,
    }));
  });
  // Long vendor lists (PixLite Mk3 names 99 pixel types) collapse like link
  // rows, sooner: a field card is a third of the page wide
  return <LinkPills items={items} limit={CARD_LIMIT} />;
}
