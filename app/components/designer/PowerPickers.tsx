import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Cable, PlugZap, ShieldCheck, Sparkles, SquareStack } from 'lucide-react';
import {
  costOf,
  feedNeeds,
  fmt,
  fmtAmps,
  fmtCost,
  fmtInt,
  fmtVolts,
  fmtWatts,
  FUSE_MARGIN,
  fuseRows,
  holderRows,
  isCopper,
  isPlugIn,
  isRetired,
  SUPPLY_LOAD_FACTOR,
  SUPPLY_MAX_AMPS,
  supplyRows,
  WIRE_DROP_FRACTION,
  wireRated,
  wireRow,
  wireRows,
  type Analysis,
  type Cost,
  type FuseOption,
  type HolderOption,
  type Rail,
  type Severity,
  type SupplyOption,
  type WireOption,
} from '~/lib/designer';
import { SeverityIcon, Thumb } from './parts';

/** "IP67" badge wording for a part form: "Enclosed", "Wall plug" */
function formLabel(form: string | undefined): string | null {
  return form ? form.replace(/-/g, ' ') : null;
}

function Note({ severity, children }: { severity: Severity; children: ReactNode }) {
  return (
    <span className={`designer-option-note designer-option-note--${severity}`}>
      <SeverityIcon severity={severity} size={13} /> {children}
    </span>
  );
}

function Price({ cost, units, none = '—' }: { cost: Cost | null; units: number; none?: string }) {
  return (
    <span className="designer-option-price">
      {cost ? fmtCost(cost.totalUSD, cost.totalMaxUSD) : none}
      {cost && units > 1 && (
        <small>
          {fmtInt(units)} × {fmtCost(cost.unitUSD, cost.unitMaxUSD)}
        </small>
      )}
    </span>
  );
}

interface OptionProps {
  id: string;
  selected: boolean;
  onSelect: () => void;
  image?: string;
  icon: ReactNode;
  name: ReactNode;
  meta: ReactNode;
  notes?: ReactNode;
  price?: ReactNode;
  /** Entry page; none for the automatic choice */
  path?: string;
}

function Option({
  id,
  selected,
  onSelect,
  image,
  icon,
  name,
  meta,
  notes,
  price,
  path,
}: OptionProps) {
  return (
    <li className={`designer-option${selected ? ' designer-option--selected' : ''}`} data-id={id}>
      <button type="button" aria-pressed={selected} onClick={onSelect}>
        <Thumb src={image}>{icon}</Thumb>
        <span className="designer-option-main">
          <span className="designer-option-name">{name}</span>
          <span className="designer-option-meta">{meta}</span>
          {notes}
        </span>
        {price}
      </button>
      {path && (
        <Link className="designer-option-link" to={path}>
          details
        </Link>
      )}
    </li>
  );
}

/** The first row of every power picker: hand the choice back to the designer */
function AutoOption({
  selected,
  onSelect,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <Option
      id="auto"
      selected={selected}
      onSelect={onSelect}
      icon={<Sparkles size={16} />}
      name="Let the designer choose"
      meta={children}
    />
  );
}

const Discontinued = ({ status }: { status?: string }) =>
  isRetired(status) ? (
    <span className="designer-badge designer-badge--warn">discontinued</span>
  ) : null;

// ---------------------------------------------------------------------------
// Supplies

interface SupplyPickerProps {
  rail: Rail;
  supplies: SupplyOption[];
  /** The supply in the slot now */
  current: SupplyOption | null;
  /** The builder chose it */
  chosen: boolean;
  outdoor: boolean;
  /** '' = let the designer choose */
  onSelect: (id: string) => void;
}

export function SupplyPicker({
  rail,
  supplies,
  current,
  chosen,
  outdoor,
  onSelect,
}: SupplyPickerProps) {
  const rows = supplyRows(rail, supplies, outdoor);
  const best = rows[0]?.supply;
  return (
    <div className="designer-picker">
      <p className="designer-picker-count">
        The {fmtVolts(rail.voltage)} rail draws {fmtWatts(rail.designWatts)}. Kept at{' '}
        {fmtInt(SUPPLY_LOAD_FACTOR * 100)}% of a supply’s rating or less, that takes{' '}
        {fmtWatts(rail.designWatts / SUPPLY_LOAD_FACTOR)} of supply.
        {outdoor && ' Sealed supplies come first for an outdoor install.'}
      </p>
      {rows.length === 0 ? (
        <p className="designer-empty">
          The database has no {fmtVolts(rail.voltage)} supply yet. The parts list names the rating
          to look for instead.
        </p>
      ) : (
        <ul className="designer-options">
          <AutoOption selected={!chosen} onSelect={() => onSelect('')}>
            The fewest units of {SUPPLY_MAX_AMPS} A or less each, then the cheapest. Where one
            plug-in adapter is enough, it comes first.
            {best && ` Currently ${best.name}.`}
          </AutoOption>
          {rows.map(({ supply: s, count, cost, suitsSite, overCurrent }) => (
            <Option
              key={s.id}
              id={s.id}
              selected={chosen && s === current}
              onSelect={() => onSelect(s.id)}
              image={s.image}
              icon={<PlugZap size={16} />}
              path={s.path}
              name={
                <>
                  {s.name}
                  {count > 1 && (
                    <span className="designer-badge designer-badge--neutral">
                      {fmtInt(count)} needed
                    </span>
                  )}
                  {s.ip != null && s.ipText && (
                    <span className="designer-badge designer-badge--neutral">{s.ipText}</span>
                  )}
                  {isPlugIn(s) && (
                    <span className="designer-badge designer-badge--good">plugs in</span>
                  )}
                  <Discontinued status={s.status} />
                </>
              }
              meta={[
                fmtWatts(s.watts),
                fmtAmps(s.amps),
                formLabel(s.form),
                s.fan ? 'fan cooled' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              notes={
                <>
                  {s.mainsOnly != null && (
                    <Note severity={s.mainsOnly === 120 ? 'warning' : 'info'}>
                      {s.mainsOnly} V AC input only.
                    </Note>
                  )}
                  {s.watts230 != null && (
                    <Note severity="info">{fmtWatts(s.watts230)} on 230 V AC.</Note>
                  )}
                  {!suitsSite && (
                    <Note severity="info">Not sealed: outdoors it needs a rated enclosure.</Note>
                  )}
                  {overCurrent && (
                    <Note severity="warning">
                      Can deliver {fmtAmps(s.amps)} into a short between the supply and the fuses.
                    </Note>
                  )}
                </>
              }
              price={<Price cost={cost} units={count} />}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fuses

interface FusePickerProps {
  analysis: Analysis;
  fuses: FuseOption[];
  holders: HolderOption[];
  onSelect: (id: string) => void;
}

export function FusePicker({ analysis, fuses, holders, onSelect }: FusePickerProps) {
  const { demand, fuse: current, fuseChosen } = analysis.powerParts;
  const rows = fuseRows(demand, fuses, holders);
  const best = rows[0];
  const auto = best && best.voltageOk === true && best.covers ? best.fuse : null;
  return (
    <div className="designer-picker">
      <p className="designer-picker-count">
        {fmtInt(demand.feeds)} power feed{demand.feeds === 1 ? '' : 's'} of up to{' '}
        {fmtAmps(demand.maxFeedAmps)} at up to {fmtVolts(demand.maxVoltage)}. Each gets a fuse on
        its positive (+) wire at the supply end, rated at least {fmtInt((FUSE_MARGIN - 1) * 100)}%
        above its current so it doesn’t blow in normal use. The fuse’s DC voltage rating must be at
        least the rail’s voltage.
      </p>
      <ul className="designer-options">
        <AutoOption selected={!fuseChosen} onSelect={() => onSelect('')}>
          The common blade type where it is rated for the rail, then the cheapest.
          {auto
            ? ` Currently ${auto.name}.`
            : ' Nothing in the database fits this design, so the parts list names the ratings.'}
        </AutoOption>
        {rows.map(({ fuse: f, voltageOk, covers, hasHolder }) => {
          const unit = costOf(f.price, 1);
          return (
            <Option
              key={f.id}
              id={f.id}
              selected={fuseChosen && f === current}
              onSelect={() => onSelect(f.id)}
              image={f.image}
              icon={<ShieldCheck size={16} />}
              path={f.path}
              name={
                <>
                  {f.name}
                  <span className="designer-badge designer-badge--neutral">{f.fuseType}</span>
                  <Discontinued status={f.status} />
                </>
              }
              meta={[
                `${fmt(f.ratings[0], 1)}–${fmt(f.ratings[f.ratings.length - 1], 1)} A`,
                f.maxVoltage != null ? `rated ${fmtVolts(f.maxVoltage)}` : 'voltage rating?',
                hasHolder ? null : 'no holder for this type in the database',
              ]
                .filter(Boolean)
                .join(' · ')}
              notes={
                <>
                  {voltageOk === false && (
                    <Note severity="error">
                      DC voltage rating is below the {fmtVolts(demand.maxVoltage)} rail.
                    </Note>
                  )}
                  {!covers && (
                    <Note severity="warning">
                      Goes up to {fmt(f.ratings[f.ratings.length - 1], 1)} A; a{' '}
                      {fmtAmps(demand.maxFeedAmps)} feed needs a{' '}
                      {fmtAmps(demand.maxFeedAmps * FUSE_MARGIN)} fuse or larger.
                    </Note>
                  )}
                </>
              }
              price={
                <span className="designer-option-price">
                  {unit ? fmtCost(unit.unitUSD, unit.unitMaxUSD) : '—'}
                  {unit && (
                    <small>each{unit.tier.qty > 1 ? ` at ${fmtInt(unit.tier.qty)}+` : ''}</small>
                  )}
                </span>
              }
            />
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fuse holders and fuse blocks

interface HolderPickerProps {
  analysis: Analysis;
  holders: HolderOption[];
  onSelect: (id: string) => void;
}

export function HolderPicker({ analysis, holders, onSelect }: HolderPickerProps) {
  const { holderNeed: need, holder: current, holderChosen, fuse, demand } = analysis.powerParts;
  const rows = holderRows(need, holders);
  const best = rows[0];
  const auto =
    fuse && best && best.typeOk === true && best.voltageOk === true && best.ampsOk === true
      ? best.holder
      : null;
  return (
    <div className="designer-picker">
      <p className="designer-picker-count">
        One fuse per power feed: {fmtInt(demand.feeds)}
        {need.fuseType ? ` ${need.fuseType}` : ''} fuse{demand.feeds === 1 ? '' : 's'} of up to{' '}
        {fmtAmps(need.largestFuse)}. An in-line holder goes in one feed’s positive (+) wire. A fuse
        block feeds all its circuits from one shared positive input, so never share a block between
        supplies.
      </p>
      <ul className="designer-options">
        <AutoOption selected={!holderChosen} onSelect={() => onSelect('')}>
          The cheapest that fits these fuses and is rated for every feed; outdoors, a sealed one
          first.
          {auto
            ? ` Currently ${auto.name}.`
            : ' Nothing in the database fits this design, so the parts list names the type.'}
        </AutoOption>
        {rows.map(({ holder: h, units, cost, typeOk, ampsOk, voltageOk, suitsSite }) => (
          <Option
            key={h.id}
            id={h.id}
            selected={holderChosen && h === current}
            onSelect={() => onSelect(h.id)}
            image={h.image}
            icon={<SquareStack size={16} />}
            path={h.path}
            name={
              <>
                {h.name}
                <span className="designer-badge designer-badge--neutral">
                  {fmtInt(units)} needed
                </span>
                {h.ip != null && h.ipText && (
                  <span className="designer-badge designer-badge--neutral">{h.ipText}</span>
                )}
                <Discontinued status={h.status} />
              </>
            }
            meta={[
              h.kind === 'block' ? `fuse block, ${fmtInt(h.circuits)} circuits` : 'in-line holder',
              `${h.fuseType} fuses`,
              h.maxAmps != null
                ? `up to ${fmtAmps(h.maxAmps)}${h.kind === 'block' ? ' per circuit' : ''}`
                : null,
              h.maxTotalAmps != null ? `${fmtAmps(h.maxTotalAmps)} in total` : null,
              h.maxVoltage != null ? `rated ${fmtVolts(h.maxVoltage)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            notes={
              <>
                {typeOk === false && fuse && (
                  <Note severity="error">
                    Takes {h.fuseType} fuses; {fuse.name} is {fuse.fuseType}.
                  </Note>
                )}
                {voltageOk === false && (
                  <Note severity="error">
                    Voltage rating is below the {fmtVolts(need.maxVoltage)} rail.
                  </Note>
                )}
                {ampsOk === false && (
                  <Note severity="warning">
                    Rated for fuses up to {fmtAmps(h.maxAmps ?? 0)}; this design uses{' '}
                    {fmtAmps(need.largestFuse)}.
                  </Note>
                )}
                {!suitsSite && (
                  <Note severity="info">Not sealed: outdoors it goes inside an enclosure.</Note>
                )}
              </>
            }
            price={<Price cost={cost} units={units} />}
          />
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Wire

interface WirePickerProps {
  analysis: Analysis;
  wires: WireOption[];
  onSelect: (id: string) => void;
}

function conductorsLabel(count: number): string {
  return count === 1 ? 'single wire' : count === 2 ? 'two conductors' : `${count} conductors`;
}

export function WirePicker({ analysis, wires, onSelect }: WirePickerProps) {
  const { demand, wireChosen, wires: used } = analysis.powerParts;
  const feeds = feedNeeds(analysis.groups.map((g) => g.power));
  const total = feeds.reduce((sum, f) => sum + f.count, 0);
  const rows = wireRows(demand, feeds, wires);
  return (
    <div className="designer-picker">
      <p className="designer-picker-count">
        {fmtInt(demand.feeds)} power feed{demand.feeds === 1 ? '' : 's'} of {fmt(demand.wireMeters)}{' '}
        m one way, up to {fmtAmps(demand.maxFeedAmps)}. A feed wire must be rated for at least its
        fuse’s current and lose no more than {fmtInt(WIRE_DROP_FRACTION * 100)}% of the rail’s
        voltage. The wire you choose here is used for every feed.
      </p>
      <ul className="designer-options">
        <AutoOption selected={!wireChosen} onSelect={() => onSelect('')}>
          For each feed, the cheapest copper wire that meets both limits; outdoors, wire rated for
          it.
          {!wireChosen &&
            used.length > 0 &&
            ` Currently ${used.map((u) => u.wire.name).join(' and ')}.`}
        </AutoOption>
        {rows.map(({ wire: w, fits, overRated, dropFraction, suitsSite, purchase }) => {
          const row = wireRow(w);
          return (
            <Option
              key={w.id}
              id={w.id}
              selected={w === wireChosen}
              onSelect={() => onSelect(w.id)}
              image={w.image}
              icon={<Cable size={16} />}
              path={w.path}
              name={
                <>
                  {w.name}
                  <span className="designer-badge designer-badge--neutral">{w.awg} AWG</span>
                  {w.outdoor === true && (
                    <span className="designer-badge designer-badge--good">outdoor rated</span>
                  )}
                  <Discontinued status={w.status} />
                </>
              }
              meta={[
                conductorsLabel(w.conductors),
                w.material ?? null,
                wireRated(w) ? `max ${fmtAmps(row.amps)} here` : 'current rating?',
                w.spoolMeters != null ? `${fmt(w.spoolMeters, 1)} m spool` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              notes={
                <>
                  {overRated && (
                    <Note severity="warning">
                      Limited to less current than a feed’s fuse in this design.
                    </Note>
                  )}
                  {!overRated && fits < total && (
                    <Note severity="warning">
                      Loses {fmt(dropFraction * 100, 1)}% of the voltage on the worst feed; the
                      limit is {fmtInt(WIRE_DROP_FRACTION * 100)}%.
                    </Note>
                  )}
                  {!isCopper(w) && (
                    <Note severity="warning">
                      Not copper: carries less current and loses more voltage than copper of the
                      same gauge.
                    </Note>
                  )}
                  {!suitsSite && (
                    <Note severity="info">Not recorded as rated for outdoor use.</Note>
                  )}
                </>
              }
              price={
                <Price
                  cost={purchase.cost}
                  units={purchase.spools ?? 1}
                  none={w.price.tiers.length ? '—' : 'no price'}
                />
              }
            />
          );
        })}
      </ul>
    </div>
  );
}
