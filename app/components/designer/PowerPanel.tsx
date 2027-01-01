import { Link } from 'react-router';
import { Cable, PlugZap, ShieldCheck, SquareStack, X, Zap } from 'lucide-react';
import {
  costOf,
  fmt,
  fmtAmps,
  fmtCost,
  fmtInt,
  fmtMeters,
  fmtVolts,
  fmtWatts,
  FUSE_MARGIN,
  LIMITS,
  STRIP_DROP_FRACTION,
  STRIP_OHMS_PER_METER,
  SUPPLY_LOAD_FACTOR,
  SUPPLY_MAX_AMPS,
  WIRE_DROP_FRACTION,
  type Analysis,
  type Catalog,
  type Cost,
  type Design,
  type Issue,
  type Slot,
} from '~/lib/designer';
import { Checkbox } from '~/components/ui/Checkbox';
import { Cell, IssueList, labelIssues, NumberField } from './parts';
import { FusePicker, HolderPicker, SupplyPicker, WirePicker } from './PowerPickers';
import { SlotRow } from './SlotRow';

/** DOM id base of a rail's supply slot ("rail-4-5-supply" for 4.5 V) */
export function supplySlotId(voltage: number): string {
  return `rail-${String(voltage).replace('.', '-')}-supply`;
}

interface PowerPanelProps {
  analysis: Analysis;
  catalog: Catalog;
  /** The power-part picker that is open, if one is */
  open: { slot: Slot; rail?: number } | null;
  onOpen: (slot: Slot | null, rail?: number) => void;
  onChange: (patch: Partial<Design>) => void;
  /** Put a supply in a rail's slot in place of the chosen one ('' = none, the designer's choice) */
  onSupply: (previous: string, next: string) => void;
}

/** A slot's price cell: the figure, or that there is none */
function slotPrice(cost: Cost | null | undefined, filled: boolean) {
  if (!filled) return undefined;
  return cost ? (
    fmtCost(cost.totalUSD, cost.totalMaxUSD)
  ) : (
    <span className="designer-slot-facts">no price</span>
  );
}

/** Costs of several lines as one figure; null when none of them has a price */
function sumCosts(costs: (Cost | null)[]): Cost | null {
  return costs.reduce<Cost | null>((sum, cost) => {
    if (!cost) return sum;
    return sum ? { ...sum, totalUSD: sum.totalUSD + cost.totalUSD, totalMaxUSD: null } : cost;
  }, null);
}

type Named = { name: string; path: string };

function AutoBadge() {
  return <span className="designer-badge designer-badge--neutral">designer’s choice</span>;
}

export function PowerPanel({
  analysis,
  catalog,
  open,
  onOpen,
  onChange,
  onSupply,
}: PowerPanelProps) {
  const { design, power, groups, powerParts: parts } = analysis;
  const issuesFor = (slot: Slot, rail?: number): Issue[] =>
    analysis.issues.filter((i) => i.slot === slot && i.rail === rail);
  const isOpen = (slot: Slot, rail?: number) => open?.slot === slot && open.rail === rail;
  const toggle = (slot: Slot, rail?: number) => () =>
    isOpen(slot, rail) ? onOpen(null) : onOpen(slot, rail);
  // Supplies the link names that sit in no rail's slot: removable, never silently dropped
  const inUse = new Set(parts.supplies.filter((s) => s.chosen).map((s) => s.supply?.id));
  const stray = design.supplies.filter((id) => !inUse.has(id));
  // Parts the link names before there is anything to power (a design started from a part's page)
  const waiting: { key: string; kind: string; id: string; part?: Named; remove: () => void }[] = [
    ...design.supplies.map((id) => ({
      key: `supply-${id}`,
      kind: 'Supply',
      id,
      part: catalog.supplies.find((s) => s.id === id),
      remove: () => onSupply(id, ''),
    })),
    {
      key: 'fuse',
      kind: 'Fuses',
      id: design.fuse,
      part: catalog.fuses.find((f) => f.id === design.fuse),
      remove: () => onChange({ fuse: '' }),
    },
    {
      key: 'holder',
      kind: 'Fuse holders',
      id: design.holder,
      part: catalog.holders.find((h) => h.id === design.holder),
      remove: () => onChange({ holder: '' }),
    },
    {
      key: 'wire',
      kind: 'Feed wire',
      id: design.wire,
      part: catalog.wires.find((w) => w.id === design.wire),
      remove: () => onChange({ wire: '' }),
    },
  ].filter((item) => item.id);
  const { fuse, holder } = parts;
  const fuseCost = fuse ? sumCosts(parts.fuseUse.map((use) => costOf(fuse.price, use.qty))) : null;
  const wireCost = sumCosts(parts.wires.map((use) => use.purchase.cost));
  const dimmed = design.brightness < 100;
  const multi = groups.length > 1;
  const powerIssues = analysis.issues.filter((i) => i.slot === 'power');
  const planned = groups.filter((g) => g.power);
  const stripped = planned.filter((g) => g.design.perMeter != null);

  return (
    <section
      className="designer-card designer-power"
      id="designer-power"
      aria-labelledby="designer-power-title"
    >
      <h2 className="designer-card-title" id="designer-power-title">
        <Zap size={16} aria-hidden="true" /> Power plan
      </h2>

      <div className="designer-settings">
        <div className="designer-setting designer-setting--wide">
          <label htmlFor="designer-brightness">Design for</label>
          <div className="designer-setting-control">
            <input
              id="designer-brightness"
              type="range"
              min={5}
              max={100}
              step={5}
              value={design.brightness}
              onChange={(e) => onChange({ brightness: Number(e.target.value) })}
            />
            <NumberField
              label="Design brightness in percent"
              value={design.brightness}
              min={LIMITS.brightness[0]}
              max={LIMITS.brightness[1]}
              onCommit={(brightness) => onChange({ brightness })}
            />
            <span>% of full white</span>
          </div>
          <p className="designer-setting-hint">
            Supplies, feeds, fuses, and wire are sized for this. Only lower it if the controller
            enforces the same limit (a brightness cap or current limiter).
          </p>
        </div>
        <div className="designer-setting">
          <label htmlFor="designer-feed-amps">Max current per feed</label>
          <div className="designer-setting-control">
            <NumberField
              id="designer-feed-amps"
              label="Max current per feed, in amps"
              integer={false}
              value={design.feedAmps}
              min={LIMITS.feedAmps[0]}
              max={LIMITS.feedAmps[1]}
              onCommit={(feedAmps) => onChange({ feedAmps })}
            />
            <span>A</span>
          </div>
          <p className="designer-setting-hint">About 4 A suits typical strip copper.</p>
        </div>
        <div className="designer-setting">
          <label htmlFor="designer-wire">Feed wire length</label>
          <div className="designer-setting-control">
            <NumberField
              id="designer-wire"
              label="Feed wire length in meters, one way"
              integer={false}
              value={design.wireMeters}
              min={LIMITS.wireMeters[0]}
              max={LIMITS.wireMeters[1]}
              onCommit={(wireMeters) => onChange({ wireMeters })}
            />
            <span>m</span>
          </div>
          <p className="designer-setting-hint">
            Supply to feed point, one way ({fmt(design.wireMeters * 3.28084, 1)} ft).
          </p>
        </div>
        <div className="designer-setting">
          <label htmlFor="designer-fps">Refresh target</label>
          <div className="designer-setting-control">
            <NumberField
              id="designer-fps"
              label="Target refresh rate in frames per second"
              value={design.targetFps}
              min={LIMITS.targetFps[0]}
              max={LIMITS.targetFps[1]}
              onCommit={(targetFps) => onChange({ targetFps })}
            />
            <span>fps</span>
          </div>
          <p className="designer-setting-hint">Strings too long to reach it are flagged.</p>
        </div>
        <div className="designer-setting">
          <Checkbox checked={design.outdoor} onChange={(outdoor) => onChange({ outdoor })}>
            Installed outdoors
          </Checkbox>
          <p className="designer-setting-hint">
            Checks which parts are sealed or rated for outdoor use, and which need an enclosure.
          </p>
        </div>
      </div>

      {power.pixels === 0 ? (
        <>
          <p className="designer-empty">Choose a pixel type to see the numbers.</p>
          {waiting.length > 0 && (
            <div className="designer-waiting" id="designer-waiting">
              <p className="designer-setting-hint">
                Chosen for this design. Each takes its place in the power plan once there are pixels
                to power.
              </p>
              <ul className="designer-stray">
                {waiting.map(({ key, kind, id, part, remove }) => (
                  <li key={key} data-id={id}>
                    <span>
                      <small>{kind}: </small>
                      {part ? (
                        <Link className="designer-part-name" to={part.path}>
                          {part.name}
                        </Link>
                      ) : (
                        `“${id}” (no longer in the database)`
                      )}
                    </span>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={remove}>
                      <X size={14} aria-hidden="true" /> Remove
                      <span className="sr-only"> {part?.name ?? id} from the design</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <>
          <dl className="designer-stats">
            <div>
              <dt>Pixels</dt>
              <dd>{fmtInt(power.pixels)}</dd>
            </div>
            <div>
              <dt>Full white</dt>
              <dd data-testid="max-watts">{fmtWatts(power.maxWatts)}</dd>
            </div>
            {dimmed && (
              <div>
                <dt>At {fmtInt(design.brightness)}%</dt>
                <dd>{fmtWatts(power.designWatts)}</dd>
              </div>
            )}
            {power.idleWatts > 0 && (
              <div>
                <dt>All dark</dt>
                <dd>
                  {power.idleComplete ? '' : '≥ '}
                  {fmtWatts(power.idleWatts)}
                </dd>
              </div>
            )}
            {analysis.universes > 0 && (
              <div>
                <dt>Universes</dt>
                <dd>{fmtInt(analysis.universes)}</dd>
              </div>
            )}
          </dl>

          <IssueList issues={powerIssues.filter((i) => i.group == null)} />

          <h3 className="designer-subtitle">Supplies</h3>
          <table className="designer-table designer-table--stack">
            <thead>
              <tr>
                <th scope="col">Rail</th>
                <th scope="col">Full white</th>
                <th scope="col">{dimmed ? `At ${fmtInt(design.brightness)}%` : 'Current'}</th>
                <th scope="col">Needs</th>
              </tr>
            </thead>
            <tbody>
              {power.rails.map((rail) => (
                <tr key={rail.voltage} data-rail={rail.voltage}>
                  <Cell label="Rail" head>
                    {fmtVolts(rail.voltage)}
                    {power.rails.length > 1 && (
                      <small> {rail.groups.map((i) => groups[i].label).join(', ')}</small>
                    )}
                  </Cell>
                  <Cell label="Full white">{fmtWatts(rail.maxWatts)}</Cell>
                  <Cell label={dimmed ? `At ${fmtInt(design.brightness)}%` : 'Current'}>
                    {dimmed ? `${fmtWatts(rail.designWatts)} · ` : ''}
                    {fmtAmps(rail.designAmps)}
                  </Cell>
                  <Cell label="Needs">
                    <strong>
                      {rail.supply.count > 1 ? `${rail.supply.count} × ` : ''}
                      {fmtInt(rail.supply.watts)} W
                    </strong>{' '}
                    or more
                  </Cell>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="designer-power-parts">
            {power.rails.map((rail, i) => {
              const pick = parts.supplies[i];
              const supply = pick.supply;
              return (
                <SlotRow
                  key={rail.voltage}
                  id={supplySlotId(rail.voltage)}
                  icon={<PlugZap size={18} />}
                  label={power.rails.length > 1 ? `${fmtVolts(rail.voltage)} supply` : 'Supply'}
                  filled={!!supply}
                  open={isOpen('supply', rail.voltage)}
                  onToggle={toggle('supply', rail.voltage)}
                  action={supply ? 'Change' : 'Choose'}
                  issues={issuesFor('supply', rail.voltage)}
                  price={slotPrice(pick.cost, !!supply)}
                  summary={
                    supply ? (
                      <>
                        <Link className="designer-part-name" to={supply.path}>
                          {supply.name}
                        </Link>
                        {pick.count > 1 && (
                          <span className="designer-badge designer-badge--neutral">
                            {fmtInt(pick.count)} units
                          </span>
                        )}
                        {!pick.chosen && <AutoBadge />}
                        <span className="designer-slot-facts">
                          {[
                            `${fmtWatts(supply.watts)}${pick.count > 1 ? ' each' : ''}`,
                            fmtAmps(supply.amps),
                            supply.form?.replace(/-/g, ' '),
                            supply.ipText,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </>
                    ) : (
                      <span className="designer-slot-empty">
                        No {fmtVolts(rail.voltage)} supply in the database: look for{' '}
                        {rail.supply.count > 1 ? `${rail.supply.count} of ` : ''}
                        {fmtInt(rail.supply.watts)} W or more.
                      </span>
                    )
                  }
                >
                  <SupplyPicker
                    rail={rail}
                    supplies={catalog.supplies}
                    current={supply}
                    chosen={pick.chosen}
                    outdoor={design.outdoor}
                    onSelect={(id) => {
                      onSupply(pick.chosen && supply ? supply.id : '', id);
                      onOpen(null);
                    }}
                  />
                </SlotRow>
              );
            })}
          </div>
          <IssueList issues={issuesFor('supply')} />
          {stray.length > 0 && (
            <ul className="designer-stray">
              {stray.map((id) => (
                <li key={id}>
                  <span>{catalog.supplies.find((s) => s.id === id)?.name ?? `“${id}”`}</span>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => onSupply(id, '')}
                  >
                    <X size={14} aria-hidden="true" /> Remove
                    <span className="sr-only"> this supply from the design</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3 className="designer-subtitle">Power feeds, fuses, and wire</h3>
          <table className="designer-table designer-table--stack">
            <thead>
              <tr>
                <th scope="col">Strings</th>
                <th scope="col">Each draws</th>
                <th scope="col">Feed power at</th>
                <th scope="col">Fuse each feed</th>
                <th scope="col">Feed wire</th>
              </tr>
            </thead>
            <tbody>
              {planned.flatMap((g) =>
                (g.power?.strings ?? []).map((s) => (
                  <tr key={`${g.index}-${s.pixels}`} data-group={g.index}>
                    <Cell label="Strings" head>
                      {multi && <small>{g.label}: </small>}
                      {s.count} × {fmtInt(s.pixels)} px
                    </Cell>
                    <Cell label="Each draws">{fmtAmps(s.designAmps)}</Cell>
                    <Cell label="Feed power at">
                      {s.feeds === 1 ? (
                        'the start only'
                      ) : (
                        <>
                          <strong>{s.feeds === 2 ? 'both ends' : `${s.feeds} points`}</strong>
                          {s.feeds > 2 && `: both ends and about every ${fmtInt(s.spacing)} px`} (
                          {s.feeds > 2 && 'up to '}
                          {fmtAmps(s.feedAmps)} each)
                        </>
                      )}
                      {s.strip && (
                        <small className="designer-strip-loss">
                          about {fmt(s.strip.dropVolts, 2)} V ({fmt(s.strip.dropFraction * 100, 1)}
                          %) lost in the strip
                        </small>
                      )}
                    </Cell>
                    <Cell label="Fuse each feed">
                      {s.fuseAmps != null ? `${fmt(s.fuseAmps, 1)} A` : 'split further'}
                    </Cell>
                    <Cell label="Feed wire">
                      {s.wire.ok ? '' : 'thicker than '}
                      {s.wire.awg} AWG
                      <small>
                        {' '}
                        ({s.wire.ok ? '' : 'which has a '}
                        {fmt(s.wire.dropFraction * 100, 1)}% drop)
                      </small>
                    </Cell>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <IssueList
            issues={labelIssues(
              powerIssues.filter((i) => i.group != null),
              analysis
            )}
          />

          <div className="designer-power-parts">
            <SlotRow
              id="system-fuse"
              icon={<ShieldCheck size={18} />}
              label="Fuses"
              filled={!!fuse}
              open={isOpen('fuse')}
              onToggle={toggle('fuse')}
              action={fuse ? 'Change' : 'Choose'}
              issues={issuesFor('fuse')}
              price={slotPrice(fuseCost, !!fuse)}
              summary={
                fuse ? (
                  <>
                    <Link className="designer-part-name" to={fuse.path}>
                      {fuse.name}
                    </Link>
                    {!parts.fuseChosen && <AutoBadge />}
                    <span className="designer-slot-facts">
                      {[
                        ...parts.fuseUse.map((f) => `${fmtInt(f.qty)} × ${fmt(f.rating, 1)} A`),
                        `${fuse.fuseType} type`,
                      ].join(' · ')}
                    </span>
                  </>
                ) : (
                  <span className="designer-slot-empty">
                    {design.fuse
                      ? `“${design.fuse}” is no longer in the database.`
                      : 'No series chosen: the plan uses the standard blade-fuse ratings.'}
                  </span>
                )
              }
            >
              <FusePicker
                analysis={analysis}
                fuses={catalog.fuses}
                holders={catalog.holders}
                onSelect={(id) => {
                  onChange({ fuse: id });
                  onOpen(null);
                }}
              />
            </SlotRow>

            <SlotRow
              id="system-holder"
              icon={<SquareStack size={18} />}
              label="Fuse holders"
              filled={!!holder}
              open={isOpen('holder')}
              onToggle={toggle('holder')}
              action={holder ? 'Change' : 'Choose'}
              issues={issuesFor('holder')}
              price={slotPrice(parts.holderCost, !!holder)}
              summary={
                holder ? (
                  <>
                    <Link className="designer-part-name" to={holder.path}>
                      {holder.name}
                    </Link>
                    <span className="designer-badge designer-badge--neutral">
                      {fmtInt(parts.holderUnits)} {parts.holderUnits === 1 ? 'unit' : 'units'}
                    </span>
                    {!parts.holderChosen && <AutoBadge />}
                    <span className="designer-slot-facts">
                      {holder.kind === 'block'
                        ? `fuse block, ${fmtInt(holder.circuits)} circuits each`
                        : 'in-line holder, one per power feed'}
                    </span>
                  </>
                ) : (
                  <span className="designer-slot-empty">
                    {design.holder
                      ? `“${design.holder}” is no longer in the database.`
                      : 'One fuse per power feed, at the supply end.'}
                  </span>
                )
              }
            >
              <HolderPicker
                analysis={analysis}
                holders={catalog.holders}
                onSelect={(id) => {
                  onChange({ holder: id });
                  onOpen(null);
                }}
              />
            </SlotRow>

            <SlotRow
              id="system-wire"
              icon={<Cable size={18} />}
              label="Feed wire"
              filled={parts.wires.length > 0}
              open={isOpen('wire')}
              onToggle={toggle('wire')}
              action={parts.wires.length > 0 ? 'Change' : 'Choose'}
              issues={issuesFor('wire')}
              price={slotPrice(wireCost, parts.wires.length > 0)}
              summary={
                parts.wires.length > 0 ? (
                  <>
                    {parts.wires.map(({ wire, purchase }) => (
                      <span key={wire.id} className="designer-wire-use">
                        <Link className="designer-part-name" to={wire.path}>
                          {wire.name}
                        </Link>{' '}
                        <span className="designer-slot-facts">
                          {[
                            `${wire.awg} AWG`,
                            `${fmt(purchase.meters, 1)} m`,
                            purchase.spools != null
                              ? `${fmtInt(purchase.spools)} ${purchase.spools === 1 ? 'spool' : 'spools'}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    ))}
                    {!parts.wireChosen && <AutoBadge />}
                  </>
                ) : (
                  <span className="designer-slot-empty">
                    {design.wire
                      ? `“${design.wire}” is no longer in the database.`
                      : 'No wire chosen: the plan sizes each feed by copper gauge.'}
                  </span>
                )
              }
            >
              <WirePicker
                analysis={analysis}
                wires={catalog.wires}
                onSelect={(id) => {
                  onChange({ wire: id });
                  onOpen(null);
                }}
              />
            </SlotRow>
          </div>

          <p className="designer-footnote">
            Full white is the datasheet maximum (every channel fully on); real shows draw less, but
            wiring must stay safe if every pixel ever lights fully. Rules of thumb used here:
            supplies run at no more than {fmtInt(SUPPLY_LOAD_FACTOR * 100)}% of their rating and no
            more than {SUPPLY_MAX_AMPS} A each; a fuse is rated at least{' '}
            {fmtInt((FUSE_MARGIN - 1) * 100)}% above its feed’s current; feed wire may lose up to{' '}
            {fmtInt(WIRE_DROP_FRACTION * 100)}% of the rail over {fmtMeters(design.wireMeters)} one
            way and must be rated for at least its fuse’s current.{' '}
            {stripped.length > 0
              ? `A strip’s copper is estimated at ${fmt(STRIP_OHMS_PER_METER, 2)} Ω per meter, power and ground together (strips measure about 0.24 to 0.4 Ω per meter), and the plan keeps the voltage lost in it under about ${fmtInt(STRIP_DROP_FRACTION * 100)}% of the rail.`
              : ''}{' '}
            {stripped.length < planned.length
              ? 'Voltage lost along a string is counted only for strips, once you enter their pixels per meter.'
              : ''}{' '}
            If white looks dim, yellow, or orange far from a feed, add feeds. These are starting
            points, not an electrical design.
          </p>
        </>
      )}
    </section>
  );
}
