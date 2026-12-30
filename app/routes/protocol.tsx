import { data, Link } from 'react-router';
import { CopyLinkButton, EntryContribute } from '~/components/entry/EntryActions';
import { KeyValueGrid, Section } from '~/components/entry/EntryDetails';
import { PageWrapper } from '~/components/layout/PageWrapper';
import { Breadcrumb } from '~/components/ui/Breadcrumb';
import { DeadLinksContext, EntryLinkRows, FieldSources } from '~/components/ui/EntryLinks';
import { getDeadLinks } from '~/lib/dead-links';
import { LocalDate } from '~/components/ui/LocalDate';
import { getDatabase, getRelationGraph, loadProtocols } from '~/lib/data';
import { breadcrumbJsonLd, pageMeta, pageTitle } from '~/lib/meta';
import { SIGNAL_LABELS, type Protocol, type SignalKind } from '~/lib/protocols/types';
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

// What a pulse or a rate means depends on the signal: say which level is timed,
// and that a clocked line may run slower
function timingLabels({ signal, timing }: Protocol): Record<string, string> {
  if (signal === 'single-wire' || signal === 'single-wire-inverted') {
    const level = signal === 'single-wire' ? 'High' : 'Low';
    return {
      'timing.zero_pulse': `${level} time for a 0`,
      'timing.one_pulse': `${level} time for a 1`,
    };
  }
  if (signal === 'clocked' && typeof timing?.bitrate === 'string')
    return { 'timing.bitrate': 'Max clock rate' };
  return {};
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData) return [{ title: pageTitle('Not Found') }];
  const { protocol } = loaderData;
  const path = `/protocols/${protocol.id}`;
  return pageMeta({
    title: protocol.name,
    section: 'Pixel Protocols',
    type: 'article',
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
export default function ProtocolRoute({ loaderData }: Route.ComponentProps) {
  return (
    <DeadLinksContext value={getDeadLinks(loaderData.protocol)}>
      <ProtocolPage loaderData={loaderData} />
    </DeadLinksContext>
  );
}

function ProtocolPage({ loaderData }: Pick<Route.ComponentProps, 'loaderData'>) {
  const { protocol, members, worksWith } = loaderData;
  const path = `/protocols/${protocol.id}`;
  const explained = EXPLAINED[protocol.signal];
  const labels = timingLabels(protocol);
  const memberCount = members.reduce((sum, row) => sum + row.items.length, 0);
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
                labels={labels}
                subject={{ name: protocol.name, path: `/protocols/${protocol.id}` }}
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
            {memberCount > 1 && (
              <p className="entry-notes">
                What drives one of these parts can drive the others. Channel order can differ, so
                set it for the part you have.
              </p>
            )}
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
