import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CircleCheck, CircuitBoard, MonitorPlay, Search } from 'lucide-react';
import {
  evaluateConnector,
  evaluateShifter,
  evaluateSource,
  costOf,
  fmtAmps,
  fmtCost,
  fmtPackages,
  fmtVolts,
  isRetired,
  levelNeed,
  PROTOCOL_LABELS,
  runsOn,
  STANDALONE,
  wiresNeeded,
  withHost,
  type ConnectorOption,
  type ControllerOption,
  type ControllerUse,
  type GroupAnalysis,
  type Issue,
  type ShifterOption,
  type SourceOption,
} from '~/lib/designer';
import { listFilter } from '~/lib/search';
import { SeverityIcon, Thumb } from './parts';

/** The one note worth showing in a list row: the first error, else the first warning */
function RowNote({ issues }: { issues: Issue[] }) {
  const issue =
    issues.find((i) => i.severity === 'error') ??
    issues.find((i) => i.severity === 'warning' && i.code !== 'retired');
  if (!issue) return null;
  return (
    <span className={`designer-option-note designer-option-note--${issue.severity}`}>
      <SeverityIcon severity={issue.severity} size={13} /> {issue.message}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Host boards

interface HostPickerProps {
  /** The controller that needs a host, with the boards it fits */
  use: ControllerUse;
  /** The group whose slot this is: its pixels decide whether a board's logic level is enough */
  group: GroupAnalysis;
  /** The design's pattern source, when it is software: boards that run it are marked */
  source: SourceOption | null;
  onSelect: (id: string) => void;
}

export function HostPicker({ use, group, source, onSelect }: HostPickerProps) {
  const { controller, host: current } = use;
  // A board named by a link stays in the list even when the adapter doesn't list it
  const hosts = current && !use.hosts.includes(current) ? [current, ...use.hosts] : use.hosts;
  const rows = hosts
    .map((host) => {
      const on = withHost(controller, host);
      return {
        host,
        cost: costOf(host.price, use.units),
        runs: source != null && runsOn(source, on),
        // Outputs that are the board's own pins: is their level enough for these pixels?
        needsShifter:
          controller.buffered === false &&
          group.pixel != null &&
          !group.shifter &&
          levelNeed(on, group.pixel) === 'required',
      };
    })
    .sort(
      (a, b) =>
        Number(b.host === current) - Number(a.host === current) ||
        Number(isRetired(a.host.status)) - Number(isRetired(b.host.status)) ||
        Number(b.runs) - Number(a.runs) ||
        (a.cost?.totalUSD ?? Infinity) - (b.cost?.totalUSD ?? Infinity) ||
        a.host.name.localeCompare(b.host.name, 'en', { numeric: true })
    );

  return (
    <div className="designer-picker">
      <p className="designer-picker-count">
        {controller.name} plugs into one of these boards. The board runs the firmware and is part of
        the parts list.
        {!use.hostChosen && current && hosts.length > 1 && (
          <> Until you choose, the design uses {current.name}.</>
        )}
      </p>
      <ul className="designer-options">
        {rows.map(({ host: h, cost, runs, needsShifter }) => {
          const selected = h === current;
          return (
            <li
              key={h.id}
              className={`designer-option${selected ? ' designer-option--selected' : ''}`}
              data-id={h.id}
            >
              <button type="button" aria-pressed={selected} onClick={() => onSelect(h.id)}>
                <Thumb src={h.image}>
                  <CircuitBoard size={16} />
                </Thumb>
                <span className="designer-option-main">
                  <span className="designer-option-name">
                    {h.name}
                    {runs && source && (
                      <span className="designer-badge designer-badge--good">
                        <CircleCheck size={12} aria-hidden="true" /> runs {source.name}
                      </span>
                    )}
                    {!use.hosts.includes(h) && (
                      <span className="designer-badge designer-badge--warn">not listed</span>
                    )}
                    {isRetired(h.status) && (
                      <span className="designer-badge designer-badge--warn">discontinued</span>
                    )}
                  </span>
                  <span className="designer-option-meta">
                    {h.dataVoltage != null
                      ? `${fmtVolts(h.dataVoltage)} data pins`
                      : 'pin voltage not recorded'}
                  </span>
                  {needsShifter && group.pixel && (
                    <span className="designer-option-note designer-option-note--warning">
                      <SeverityIcon severity="warning" size={13} /> {controller.name} passes these
                      pins straight through: {group.pixel.name} needs a level shifter.
                    </span>
                  )}
                </span>
                <span className="designer-option-price">
                  {cost ? fmtCost(cost.totalUSD, cost.totalMaxUSD, cost.from) : '—'}
                  {cost && use.units > 1 && (
                    <small>
                      {use.units} × {fmtCost(cost.unitUSD, cost.unitMaxUSD, cost.from)}
                    </small>
                  )}
                </span>
              </button>
              <Link className="designer-option-link" to={h.path}>
                details
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Level shifters

interface ShifterPickerProps {
  shifters: ShifterOption[];
  group: GroupAnalysis;
  onSelect: (id: string) => void;
}

export function ShifterPicker({ shifters, group, onSelect }: ShifterPickerProps) {
  const selectedId = group.shifter?.id ?? '';
  const rows = shifters
    .filter((s) => s.id === selectedId || !isRetired(s.status))
    .map((shifter) => {
      const fit = evaluateShifter(shifter, {
        controller: group.controller,
        pixel: group.pixel,
        lines: group.dataLines,
      });
      const cost = costOf(shifter.price, fit.qty);
      // Parts that can't read the controller or drive the cable go last
      const doubts = fit.issues.filter(
        (i) => i.code === 'shifter-threshold' || i.code === 'shifter-drive'
      ).length;
      // Neither flagged nor vouched for: a fact the checks need isn't recorded
      const unjudged = shifter.inputHighMin == null || shifter.buffered == null;
      return { shifter, fit, doubts, unjudged, cost, totalUSD: cost?.totalUSD ?? null };
    })
    .sort(
      (a, b) =>
        Number(b.shifter.id === selectedId) - Number(a.shifter.id === selectedId) ||
        Number(b.fit.ok) - Number(a.fit.ok) ||
        a.doubts - b.doubts ||
        Number(a.unjudged) - Number(b.unjudged) ||
        Number(a.shifter.differential) - Number(b.shifter.differential) ||
        (a.totalUSD ?? Infinity) - (b.totalUSD ?? Infinity) ||
        a.shifter.name.localeCompare(b.shifter.name)
    );

  return (
    <div className="designer-picker">
      <p className="designer-picker-count">
        {group.dataLines} data line{group.dataLines === 1 ? '' : 's'} to convert
        {group.pixel?.clocked ? ' (data and clock for each string)' : ' (one per string)'}. The
        shifter sits right next to the controller, before the cable to the pixels: it has to read
        the controller’s 3.3 V as a high and drive that cable at 5 V. Buffers that do both come
        first.
      </p>
      <ul className="designer-options">
        {rows.map(({ shifter: s, fit, cost }) => {
          const selected = s.id === selectedId;
          return (
            <li
              key={s.id}
              className={`designer-option${selected ? ' designer-option--selected' : ''}`}
              data-id={s.id}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(selected ? '' : s.id)}
              >
                <Thumb src={s.image} />
                <span className="designer-option-main">
                  <span className="designer-option-name">
                    {s.name}
                    <span className="designer-badge designer-badge--neutral">{fit.qty} needed</span>
                  </span>
                  <span className="designer-option-meta">
                    {[
                      s.channels != null
                        ? `${s.channels} channel${s.channels === 1 ? '' : 's'}`
                        : 'channels?',
                      fmtPackages(s.packages),
                      s.inputHighMin != null
                        ? `reads ${fmtVolts(s.inputHighMin)} as high`
                        : s.differential
                          ? null
                          : 'input threshold?',
                      s.maxVoltage != null ? `up to ${fmtVolts(s.maxVoltage)}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <RowNote issues={fit.issues} />
                </span>
                <span className="designer-option-price">
                  {cost ? fmtCost(cost.totalUSD, cost.totalMaxUSD, cost.from) : '—'}
                  {cost && fit.qty > 1 && (
                    <small>
                      {fit.qty} × {fmtCost(cost.unitUSD, cost.unitMaxUSD, cost.from)}
                    </small>
                  )}
                </span>
              </button>
              <Link className="designer-option-link" to={s.path}>
                details
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Connectors

/** What the search boxes here look in */
const searchFields = (part: { name: string; aliases?: string[] }) => ({
  n: part.name,
  a: part.aliases,
});

interface ConnectorPickerProps {
  connectors: ConnectorOption[];
  group: GroupAnalysis;
  outdoor: boolean;
  onSelect: (id: string) => void;
}

export function ConnectorPicker({ connectors, group, outdoor, onSelect }: ConnectorPickerProps) {
  const selectedId = group.connector?.id ?? '';
  const [query, setQuery] = useState('');
  const [showUnfit, setShowUnfit] = useState(false);
  const search = useMemo(() => listFilter(connectors, searchFields), [connectors]);
  const found = useMemo(() => search(query), [search, query]);

  const rows = connectors
    .filter((c) => c.id === selectedId || found.has(c))
    .map((connector) => ({
      connector,
      fit: evaluateConnector(connector, {
        pixel: group.pixel,
        voltage: group.voltage,
        power: group.power,
        controller: group.controller,
        outdoor,
      }),
    }))
    .sort(
      (a, b) =>
        Number(b.connector.id === selectedId) - Number(a.connector.id === selectedId) ||
        Number(b.fit.matchesController) - Number(a.fit.matchesController) ||
        a.fit.issues.filter((i) => i.severity === 'warning').length -
          b.fit.issues.filter((i) => i.severity === 'warning').length ||
        a.connector.name.localeCompare(b.connector.name)
    );
  const fits = rows.filter((r) => r.fit.ok || r.connector.id === selectedId);
  const unfit = rows.filter((r) => !r.fit.ok && r.connector.id !== selectedId);
  const wires = wiresNeeded(group.pixel);
  const feed = group.power?.longest.feedAmps;

  const row = ({ connector: c, fit }: (typeof rows)[number], selectable: boolean) => {
    const selected = c.id === selectedId;
    return (
      <li
        key={c.id}
        className={`designer-option${selected ? ' designer-option--selected' : ''}${selectable ? '' : ' designer-option--unfit'}`}
        data-id={c.id}
      >
        <button
          type="button"
          aria-pressed={selected}
          disabled={!selectable}
          onClick={() => onSelect(selected ? '' : c.id)}
        >
          <Thumb src={c.image} />
          <span className="designer-option-main">
            <span className="designer-option-name">
              {c.name}
              {fit.matchesController && (
                <span className="designer-badge designer-badge--good">
                  <CircleCheck size={12} aria-hidden="true" /> on {group.controller?.name}
                </span>
              )}
              {c.ip != null && c.ipText && (
                <span className="designer-badge designer-badge--neutral">{c.ipText}</span>
              )}
            </span>
            <span className="designer-option-meta">
              {[
                c.pinsMin != null || c.pinsMax != null
                  ? c.pinsMin === c.pinsMax
                    ? `${c.pinsMin} contacts`
                    : `${c.pinsMin ?? '?'}–${c.pinsMax ?? '?'} contacts`
                  : null,
                c.contactAmps != null ? `${fmtAmps(c.contactAmps)} per contact` : null,
                c.maxVoltage != null ? fmtVolts(c.maxVoltage) : null,
                c.locking,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <RowNote issues={fit.issues} />
          </span>
        </button>
        <Link className="designer-option-link" to={c.path}>
          details
        </Link>
      </li>
    );
  };

  return (
    <div className="designer-picker">
      <p className="designer-picker-count">
        Each string needs {wires} conductors (
        {wires === 4 ? 'power, ground, data, clock' : 'power, ground, data'})
        {feed != null ? ` and carries up to ${fmtAmps(feed)} per power feed` : ''} at{' '}
        {fmtVolts(group.voltage)}
        {outdoor ? ', outdoors' : ''}.
        {group.controller?.outputConnector && (
          <>
            {' '}
            {group.controller.name}’s outputs are {group.controller.outputConnector.label}
            {group.controller.outputConnector.notes
              ? ` (${group.controller.outputConnector.notes})`
              : ''}
            .
          </>
        )}
      </p>
      <div className="designer-picker-tools">
        <label className="designer-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search connectors…"
            aria-label="Search connectors"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <ul className="designer-options">{fits.map((r) => row(r, true))}</ul>
      {unfit.length > 0 && (
        <>
          <button
            type="button"
            className="btn btn--ghost btn--sm designer-picker-more"
            aria-expanded={showUnfit}
            onClick={() => setShowUnfit((v) => !v)}
          >
            {showUnfit ? 'Hide' : 'Show'} the {unfit.length} that can’t
          </button>
          {showUnfit && (
            <ul className="designer-options designer-options--unfit">
              {unfit.map((r) => row(r, false))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pattern sources

interface SourcePickerProps {
  sources: SourceOption[];
  /** Controllers the design uses (each model once) */
  controllers: ControllerOption[];
  selected: string;
  onSelect: (id: string) => void;
}

const LINK_RANK = { onboard: 0, protocol: 1, 'works-with': 1, unverified: 2, none: 3 } as const;

export function SourcePicker({ sources, controllers, selected, onSelect }: SourcePickerProps) {
  const [query, setQuery] = useState('');
  const [fossOnly, setFossOnly] = useState(false);
  const [showUnfit, setShowUnfit] = useState(false);
  const search = useMemo(() => listFilter(sources, searchFields), [sources]);
  const found = useMemo(() => search(query), [search, query]);

  const rows = sources
    .filter((s) => {
      if (s.id === selected) return true;
      if (isRetired(s.status)) return false;
      if (fossOnly && s.foss !== true) return false;
      return found.has(s);
    })
    .map((source) => {
      const fit = evaluateSource(source, controllers);
      // How well it reaches the controllers overall: the weakest link decides
      const rank = Math.max(-1, ...fit.links.map((l) => LINK_RANK[l]));
      return { source, fit, rank };
    })
    .sort(
      (a, b) =>
        Number(b.source.id === selected) - Number(a.source.id === selected) ||
        a.rank - b.rank ||
        a.source.name.localeCompare(b.source.name)
    );
  const fits = rows.filter((r) => r.fit.ok || r.source.id === selected);
  const unfit = rows.filter((r) => !r.fit.ok && r.source.id !== selected);
  const allStandalone = controllers.length > 0 && controllers.every((c) => c.standalone);
  // Controllers whose accepted protocols the database doesn't record
  const unverified = controllers.filter(
    (c) => c.inputProtocols == null && fits.some((r) => r.fit.links.includes('unverified'))
  );

  const row = ({ source: s, fit }: (typeof rows)[number], selectable: boolean) => {
    const isSelected = s.id === selected;
    const onboard = fit.links.length > 0 && fit.links.every((l) => l === 'onboard');
    return (
      <li
        key={s.id}
        className={`designer-option${isSelected ? ' designer-option--selected' : ''}${selectable ? '' : ' designer-option--unfit'}`}
        data-id={s.id}
      >
        <button
          type="button"
          aria-pressed={isSelected}
          disabled={!selectable}
          onClick={() => onSelect(isSelected ? '' : s.id)}
        >
          <Thumb>
            <MonitorPlay size={16} />
          </Thumb>
          <span className="designer-option-main">
            <span className="designer-option-name">
              {s.name}
              {onboard && (
                <span className="designer-badge designer-badge--good">
                  <CircleCheck size={12} aria-hidden="true" /> runs on the controller
                </span>
              )}
              {!onboard && fit.shared.length > 0 && (
                <span className="designer-badge designer-badge--good">
                  via {fit.shared.map((p) => PROTOCOL_LABELS[p] ?? p).join(' / ')}
                </span>
              )}
              {fit.links.includes('works-with') && (
                <span className="designer-badge designer-badge--good">
                  works with the controller
                </span>
              )}
              {fit.ok && fit.links.includes('unverified') && (
                <span className="designer-badge designer-badge--warn">verify</span>
              )}
              {s.foss === true && (
                <span className="designer-badge designer-badge--neutral">FOSS</span>
              )}
            </span>
            <span className="designer-option-meta">
              {[
                s.platforms.length ? s.platforms.join(' / ') : null,
                s.outputProtocols.length
                  ? `sends ${s.outputProtocols.map((p) => PROTOCOL_LABELS[p] ?? p).join(', ')}`
                  : null,
                s.license,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <RowNote issues={fit.issues} />
          </span>
          <span className="designer-option-price">{s.price.text ?? s.priceText ?? ''}</span>
        </button>
        <Link className="designer-option-link" to={s.path}>
          details
        </Link>
      </li>
    );
  };

  return (
    <div className="designer-picker">
      <p className="designer-picker-count">
        {controllers.length === 0
          ? 'Choose a controller to see which software can drive it.'
          : `Software that reaches ${controllers
              .map(
                (c) =>
                  `${c.name}${c.inputProtocols?.length ? ` (${c.inputProtocols.map((p) => PROTOCOL_LABELS[p] ?? p).join('/')})` : ''}`
              )
              .join(
                ', '
              )}: over a shared network protocol, listed by the controller’s maker, or running on the controller itself.`}
      </p>
      {unverified.length > 0 && (
        <p className="designer-picker-hint">
          <span className="designer-badge designer-badge--warn">verify</span> The database doesn’t
          record which protocols {unverified.map((c) => c.name).join(' or ')} accepts
          {unverified.some((c) => c.kind !== 'controller')
            ? ' (a dev board takes them from its firmware)'
            : ''}
          , so these can’t be confirmed here: check its documentation.
        </p>
      )}
      <div className="designer-picker-tools">
        <label className="designer-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search software…"
            aria-label="Search pattern software"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="designer-check">
          <input
            type="checkbox"
            checked={fossOnly}
            onChange={(e) => setFossOnly(e.target.checked)}
          />
          Open source only
        </label>
      </div>
      <ul className="designer-options">
        {(allStandalone || selected === STANDALONE) && (
          <li
            className={`designer-option${selected === STANDALONE ? ' designer-option--selected' : ''}`}
            data-id={STANDALONE}
          >
            <button
              type="button"
              aria-pressed={selected === STANDALONE}
              onClick={() => onSelect(selected === STANDALONE ? '' : STANDALONE)}
            >
              <Thumb>
                <MonitorPlay size={16} />
              </Thumb>
              <span className="designer-option-main">
                <span className="designer-option-name">
                  Standalone playback
                  <span className="designer-badge designer-badge--good">
                    <CircleCheck size={12} aria-hidden="true" /> no computer needed
                  </span>
                </span>
                <span className="designer-option-meta">
                  The controller plays stored sequences or built-in effects by itself.
                </span>
              </span>
            </button>
          </li>
        )}
        {fits.map((r) => row(r, true))}
      </ul>
      {unfit.length > 0 && (
        <>
          <button
            type="button"
            className="btn btn--ghost btn--sm designer-picker-more"
            aria-expanded={showUnfit}
            onClick={() => setShowUnfit((v) => !v)}
          >
            {showUnfit ? 'Hide' : 'Show'} the {unfit.length} that can’t reach{' '}
            {controllers.length === 1 ? 'it' : 'them all'}
          </button>
          {showUnfit && (
            <ul className="designer-options designer-options--unfit">
              {unfit.map((r) => row(r, false))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
