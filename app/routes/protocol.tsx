import { data, Link } from 'react-router';
import { CopyLinkButton, EntryContribute } from '~/components/entry/EntryActions';
import { KeyValueGrid, Section } from '~/components/entry/EntryDetails';
import { PageWrapper } from '~/components/layout/PageWrapper';
import { Breadcrumb } from '~/components/ui/Breadcrumb';
import { EntryLinkRows, FieldSources } from '~/components/ui/EntryLinks';
import { LocalDate } from '~/components/ui/LocalDate';
import { getDatabase, getRelationGraph, loadProtocols } from '~/lib/data';
import { breadcrumbJsonLd, pageMeta, pageTitle } from '~/lib/meta';
import { SIGNAL_LABELS, type SignalKind } from '~/lib/protocols/types';
import { linksForProtocol } from '~/lib/relations';
import { entryHistoryUrl } from '~/lib/site';
import type { Route } from './+types/protocol';

// The explainer's section on each kind of signal; the others have none
const EXPLAINED: Partial<Record<SignalKind, string>> = {
  'single-wire': 'single-wire',
  'single-wire-inverted': 'single-wire',
  clocked: 'clocked',
  dmx512: 'dmx512',
};

export function meta({ data: loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: pageTitle('Not Found') }];
  const { protocol } = loaderData;
  const path = `/protocols/${protocol.id}`;
  return pageMeta({
    title: `${protocol.name} - Pixel Protocols`,
    description: `${protocol.name} pixel protocol: ${protocol.summary}`,
    path,
    jsonLd: [
      breadcrumbJsonLd([
        ['Home', '/'],
        ['Pixel protocols', '/protocols'],
        [protocol.name, path],
      ]),
    ],
  });
}

export async function loader({ params }: Route.LoaderArgs) {
  const protocol = loadProtocols().find((p) => p.id === params.protocol);
  if (!protocol) throw data(null, { status: 404 });
  return { protocol, ...linksForProtocol(getRelationGraph(), getDatabase(), protocol.id) };
}

// A protocol that does not exist has no prerendered data file: see entry.tsx
export async function clientLoader({ serverLoader }: Route.ClientLoaderArgs) {
  return serverLoader();
}

/** What a transmitter sends for one protocol, which parts take it, and what drives them */
export default function ProtocolPage({ loaderData }: Route.ComponentProps) {
  const { protocol, members, worksWith } = loaderData;
  const path = `/protocols/${protocol.id}`;
  const explained = EXPLAINED[protocol.signal];
  const groups = [
    { key: 'timing', title: 'Timing', fields: protocol.timing },
    { key: 'frame', title: 'Frame', fields: protocol.frame },
  ];

  return (
    <PageWrapper>
      <div className="entry-topbar">
        <Breadcrumb
          items={[
            { label: 'Home', path: '/' },
            { label: 'Pixel protocols', path: '/protocols' },
            { label: protocol.name },
          ]}
        />
        <span className="entry-topbar-spacer" />
        <a
          className="entry-updated"
          href={entryHistoryUrl('protocols', protocol.id)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Reviewed <LocalDate date={protocol.updated} />
        </a>
      </div>

      <header className="entry-hero">
        <div className="entry-hero-main">
          <div className="entry-title-row">
            <h1 className="page-title">{protocol.name}</h1>
            <CopyLinkButton path={path} />
          </div>
          <p className="page-description">
            {SIGNAL_LABELS[protocol.signal]}
            {explained && (
              <>
                {' · '}
                <Link className="entry-creator-link" to={`/protocols#${explained}`}>
                  how it works
                </Link>
              </>
            )}
          </p>
          <p className="entry-notes">{protocol.summary}</p>
          {protocol.aliases && (
            <p className="page-description">Also called {protocol.aliases.join(', ')}</p>
          )}
        </div>
      </header>

      <div className="entry-sections">
        {groups.map(({ key, title, fields }) =>
          fields ? (
            <Section key={key} title={title}>
              <KeyValueGrid
                entries={Object.entries(fields)}
                categoryPath="/protocols"
                filterableFields={new Map()}
                sources={protocol.sources}
                pathPrefix={key}
              />
              <FieldSources sources={protocol.sources[key]} />
            </Section>
          ) : null
        )}

        {protocol.notes && (
          <Section title="Notes" wide>
            <p className="entry-notes">{protocol.notes}</p>
          </Section>
        )}

        {members.length > 0 && (
          <Section title="Parts that take it" wide>
            <EntryLinkRows rows={members} />
          </Section>
        )}

        {worksWith.length > 0 && (
          <Section title="Works with" wide>
            <EntryLinkRows rows={worksWith} />
          </Section>
        )}
      </div>

      <EntryContribute
        categoryId="protocols"
        entryId={protocol.id}
        name={protocol.name}
        path={path}
      />
    </PageWrapper>
  );
}
