import { Fragment } from 'react';
import { Archive, FileText } from 'lucide-react';
import { editionLabel, type EditionRow } from '~/lib/datasheet';
import { UrlText } from '~/components/entry/LinkRecord';

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * The datasheet's editions on an entry page: the primary document first, then
 * the other revisions and translations (app/lib/datasheet.ts editionRows).
 * Each is a link named for what the document says about itself ("V2.5 ·
 * English · 2023-05-08"), with where it is hosted, our copy, the other hosts
 * that have it, and what sets it apart.
 *
 * `archived` maps a link that no longer works to the copy to open instead.
 */
export function DatasheetEditions({
  rows,
  archived,
}: {
  rows: EditionRow[];
  archived: (url: string) => string | undefined;
}) {
  if (rows.length === 0) return null;
  return (
    <ul className="datasheet-editions" aria-label="Datasheet editions">
      {rows.map((row) => {
        const label = editionLabel(row);
        const archive = archived(row.url);
        const Icon = archive ? Archive : FileText;
        return (
          <li key={row.url} className="datasheet-edition">
            <span className="datasheet-edition-head">
              <a
                href={archive ?? row.url}
                target="_blank"
                rel="noopener noreferrer"
                className="entry-value-link datasheet-edition-link"
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label || <UrlText url={row.url} />}</span>
              </a>
              {row.primary && rows.length > 1 && (
                <span className="datasheet-edition-primary">Primary</span>
              )}
            </span>
            <span className="datasheet-edition-where">
              {label && <span>{hostname(row.url)}</span>}
              {row.host && <span className="entry-link-record-host">{row.host}</span>}
              {archive && <span>archived copy</span>}
              {row.mirror && (
                <span>
                  <a
                    href={row.mirror.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="entry-value-link"
                  >
                    Our copy
                  </a>
                  {row.mirror.retrieved && ` (retrieved ${row.mirror.retrieved})`}
                </span>
              )}
              {row.sources && row.sources.length > 0 && (
                <span>
                  Also at{' '}
                  {row.sources.map((source, i) => (
                    <Fragment key={source.url}>
                      {i > 0 && ', '}
                      <a
                        href={archived(source.url) ?? source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="entry-value-link"
                      >
                        {hostname(source.url)}
                      </a>
                      {source.notes && ` (${source.notes})`}
                    </Fragment>
                  ))}
                </span>
              )}
            </span>
            {row.notes && <span className="datasheet-edition-notes">{row.notes}</span>}
          </li>
        );
      })}
    </ul>
  );
}
