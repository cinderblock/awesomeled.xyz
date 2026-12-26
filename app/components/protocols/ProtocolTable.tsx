import { Fragment, useId, useState } from 'react';
import { Link } from 'react-router';
import {
  SIGNAL_LABELS,
  SIGNAL_ORDER,
  type ProtocolPart,
  type ProtocolSummary,
} from '~/lib/protocols/types';

const SHOWN = 10;

interface ProtocolTableProps {
  protocols: ProtocolSummary[];
  parts: ProtocolPart[];
}

/** A part's name, linked to its entry; parts without a datasheet are marked */
function PartLink({ part }: { part: ProtocolPart }) {
  return (
    <>
      <Link to={`/${part.ref}`}>{part.name}</Link>
      {part.claim && <span className="proto-evidence"> (claim)</span>}
    </>
  );
}

function PartList({ parts }: { parts: ProtocolPart[] }) {
  return parts.map((part, i) => (
    <Fragment key={part.ref}>
      {i > 0 && ', '}
      <PartLink part={part} />
    </Fragment>
  ));
}

function Members({ members }: { members: ProtocolPart[] }) {
  const rest = members.slice(SHOWN);
  const noted = members.filter((m) => m.notes);
  return (
    <>
      <div className="proto-members">
        <PartList parts={members.slice(0, SHOWN)} />
        {rest.length > 0 && (
          <details className="proto-more">
            <summary>{rest.length} more</summary>
            <PartList parts={rest} />
          </details>
        )}
      </div>
      {noted.length > 0 && (
        <details className="proto-differences">
          <summary>
            {members.length === 1 ? 'What to know about it' : 'What differs between them'}
          </summary>
          <ul>
            {noted.map((m) => (
              <li key={m.ref}>
                <strong>{m.name}</strong>: {m.notes}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/**
 * Every pixel and pixel IC with a known protocol, grouped by what it receives
 * on the wire: one card per protocol, grouped by kind of signal.
 */
export function ProtocolTable({ protocols, parts }: ProtocolTableProps) {
  return (
    <div className="proto-families">
      {SIGNAL_ORDER.map((kind) => {
        // Largest first: the protocol most readers came for leads its group
        const cards = protocols
          .filter((p) => p.signal === kind)
          .map((p) => ({ ...p, members: parts.filter((part) => part.protocols.includes(p.id)) }))
          .sort((a, b) => b.members.length - a.members.length);
        if (cards.length === 0) return null;
        return (
          // A plain group, not a landmark: "DMX512" would clash with the page's DMX512 section
          <div key={kind} className="proto-family-group">
            <h3>{SIGNAL_LABELS[kind]}</h3>
            <div className="proto-family-list">
              {cards.map((p) => (
                <article key={p.id} id={`protocol-${p.id}`} className="proto-family">
                  <h4>
                    <Link to={`/protocols/${p.id}`}>{p.name}</Link>{' '}
                    <span className="proto-family-count">
                      {p.members.length} {p.members.length === 1 ? 'part' : 'parts'}
                    </span>
                  </h4>
                  <p className="proto-family-wire">{p.summary}</p>
                  <Members members={p.members} />
                </article>
              ))}
            </div>
          </div>
        );
      })}
      <p className="proto-caption">
        &ldquo;(claim)&rdquo;: a maker, a controller maker, or a measurement says so; no datasheet
        shows it.
      </p>
    </div>
  );
}

/** Pick two parts; say whether they are the same on the wire, and what differs */
export function SameChecker({ protocols, parts }: ProtocolTableProps) {
  const id = useId();
  const [a, setA] = useState('pixels/ws2812');
  const [b, setB] = useState('pixels/sk6812');
  const first = parts.find((p) => p.ref === a)!;
  const second = parts.find((p) => p.ref === b)!;
  const protocolOf = (protocolId: string) => protocols.find((p) => p.id === protocolId)!;
  // A part with a speed pin takes several: one in common is enough
  const shared = first.protocols.find((p) => second.protocols.includes(p));
  const firstProtocol = protocolOf(first.protocols[0]);
  const secondProtocol = protocolOf(second.protocols[0]);

  let verdict: React.ReactNode;
  if (first.ref === second.ref) {
    verdict = <>That&rsquo;s the same part twice.</>;
  } else if (shared) {
    const noted = [first, second].filter((p) => p.notes);
    verdict = (
      <>
        <strong>The same on the wire</strong>: both take the {protocolOf(shared).name} protocol.
        {noted.length > 0 && (
          <>
            {' '}
            What still differs:{' '}
            {noted.map((p, i) => (
              <Fragment key={p.ref}>
                {i > 0 && '. '}
                {p.name}: {p.notes}
              </Fragment>
            ))}
            .
          </>
        )}
      </>
    );
  } else if (firstProtocol.signal === secondProtocol.signal) {
    verdict = (
      <>
        <strong>Not the same</strong>, though both use the same kind of signal (
        {SIGNAL_LABELS[firstProtocol.signal].toLowerCase()}). {first.name}: {firstProtocol.summary}{' '}
        {second.name}: {secondProtocol.summary}
      </>
    );
  } else {
    verdict = (
      <>
        <strong>Different signals</strong>: {first.name} takes{' '}
        {SIGNAL_LABELS[firstProtocol.signal].toLowerCase()} ({firstProtocol.name}), {second.name}{' '}
        {SIGNAL_LABELS[secondProtocol.signal].toLowerCase()} ({secondProtocol.name}).
      </>
    );
  }
  const claims = [first, second].filter((p) => p.claim);

  const select = (value: string, onChange: (v: string) => void, label: string, n: number) => (
    <label className="proto-checker-field" htmlFor={`${id}-${n}`}>
      <span>{label}</span>
      <select id={`${id}-${n}`} value={value} onChange={(e) => onChange(e.target.value)}>
        {parts.map((p) => (
          <option key={p.ref} value={p.ref}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="proto-checker">
      <div className="proto-checker-fields">
        {select(a, setA, 'This part', 1)}
        {select(b, setB, 'and this one', 2)}
      </div>
      <p className="proto-checker-verdict" aria-live="polite">
        {verdict}
        {claims.length > 0 && (
          <>
            {' '}
            <span className="proto-evidence">
              ({claims.map((p) => p.name).join(' and ')}: a claim, not backed by a datasheet.)
            </span>
          </>
        )}
      </p>
    </div>
  );
}
