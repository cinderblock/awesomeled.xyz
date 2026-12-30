# Roadmap

Current work queue for Awesome LED. The original data/UX overhaul
(per-category pages, rich datatypes, cross-links, images, pills, the System
Designer) shipped to production 2026-07-02 — see [plans/archive/OVERHAUL-PLAN.md](plans/archive/OVERHAUL-PLAN.md) for that
history. This is what's next.

The milestones being worked through now, in order, are in
[plans/best-list.md](plans/best-list.md).

## In flight

- **System Designer** — rebuilt and shipped 2026-11-18 (plan, link format
  and decisions: [plans/designer.md](plans/designer.md)). A parts-picker flow
  (pixels or a bare driver IC → strings → controller, dev board or adapter
  with its host board → level shifter, connector, pattern software) with
  compatibility checks at every step, a power plan (supplies, injection
  points, fuses, wire gauge, the ~20 W / ~200 W warnings), a priced parts
  list with CSV / Markdown / text export, a diagram that downloads as SVG or
  PNG with the design inside it, the whole design in the page's link, and a
  "Use in the designer" link on every part page it has a slot for. Since
  2026-12-11 the dev board under an adapter is the builder's choice (link
  key `h`); left alone it is the first board still on sale. Power supplies,
  fuses and wire are database categories since the same day, and the power
  plan picks real entries for them (link keys `s`, `fu`, `fh`, `wr`), each
  one the builder's to change, and prices them in the parts list.
  What's next for it:
  - **A wider set of power parts**: the starter set is 35 Mean Well
    supplies, 6 blade-fuse series with 11 holders and blocks, and 20 wires.
    There is no sealed 5 V supply yet, and no holder for the one fuse series
    rated above 32 V, so outdoor 5 V designs and 48 V rails get a note in
    place of a part
  - More adapters appear by themselves as they gain output counts and `host`
    links to /microboards (14 of 40 are offered today), and more checks
    sharpen as the facts in ISSUES.md ("Designer facts that depend on
    unrecorded data") are filled in

## Feature backlog

- Field-derived badges: keyOnly badges shipped (Standalone / FOSS fire only
  from structured fields, negation-aware; Differential added), and URLs are
  now stripped before the prose scan — vendor slugs can't badge products
  (they produced wrong badges: IP68 from a strip datasheet on a bare LED,
  Bluetooth from a different product's URL). Remaining: notes-prose badges
  still exist by design; migrate to fields opportunistically as data firms up
- Warranty / support-level column — blocked on a data pass (only ~5 entries
  record warranty today)

## Future goals

Cameron's calls of 2026-12-30; none of these is started.

- **Projects, a companion site**: existing LED installations, what tech each
  one was built with, and links from each part to its entry here. Probably its
  own site on a subdomain (maybe `projects.awesomeled.xyz`), not a section of
  this one
- **Named shortlists**: save a set of parts under a name ("Porch, 12 V") and
  come back to it. Everything stays in the browser's own storage: no account
  and no server. Today a bookmarked compare link comes closest, and it holds
  at most four parts
- **Excel export**: a real `.xlsx` beside the CSV, with numbers that sort as
  numbers, a frozen header, and working links

## Data backlog

- Prices still missing after the 2026-11-18 freshness pass (every one was
  searched; reasons in `plans/data-freshness/findings/`): 11 connector
  families (Binder 720, Chogori, EventCon, Hirschmann CA, LD16/20/28,
  Socapex, SP13/SP17, TeePlug, WAGO 221, Wieland RST — distributors block
  scripts), 23 pixel ICs and 20 pixels (no distributor stocks them; lot-only
  AliExpress listings), quote-only commercial systems (Lumisphere, Glasson,
  TMB, LEDSnaps, ENTTEC SMART PXL, Schnick-Schnack). The 169 pixel parts
  without a price were looked up at LCSC and JLCPCB again on 2026-12-30: 22
  got one. Five are listed but out of stock (NS107S-2020, SM16825E,
  LC8812B-RGBW, SK6808SIDE-A, and SK6851N-RG); the rest aren't listed.
  `node scripts/check-links.ts --prices` lists undated and stale prices;
  `node scripts/check-prices.ts` reads the recorded ones again at their shops
- Remaining images (2026-11-18 pass covered 73% of hardware entries; every
  skip has a reason in `plans/assets-research/`): molex.com /
  phoenixcontact.com block bots (XH, PicoBlade, Mini-Fit Jr, KK, MSTB),
  pixel ICs rarely have real chip photos, discontinued boards whose images
  were never archived. `bun run coverage:assets --missing` lists them
- The CHECK list in the rolling link-rot issue #2 (mostly distributor bot
  walls: Digi-Key, Mouser, Farnell, RS, eBay) needs a human with a browser
- Cross-links long tail (see `plans/cross-links.md`): `bun run validate`
  lists the names hardware entries use that match no entry. The 2026-12-11
  missing-parts pass (`plans/missing-parts.md`) took that list from 191 names
  (475 uses) to 81 (170 uses) with 64 new part entries and sourced aliases and
  variants on 22 existing ones. What is left has no maker document yet
  (TLS3002 ×8, SC6803, LX1203 ×5, WS2852, TM1825, TM1826, SM16715, LPD8809,
  LPD6813, HC1816, D707, D708, Brightek VF1212VGBCHN1 ×4), no source saying
  which part the name means (SM15055, PD9823 ×4, WES9412, WES943), or is a
  protocol, series or wildcard name ("DMX512-D", "UCS512" ×6, "TM180x") or
  software ("ChamSys" ×6); the plan lists each with what was searched.
  Controllers' `outputs.driver.IC` is filled on three entries only; most buffer
  ICs are linked through `related: uses` instead
- Connector refs: several controllers and decoders describe fixed screw
  terminals in free text (QuinLED Dig-Octa, K16000S, SP10xE, PiPixel, Plasma
  2040, …); each needs checking fixed vs. pluggable before pointing it at
  `connectors/pcb-screw-terminal-block` or `mtsb-combicon`

## Decisions parked (owner: Cameron)

- Connector line art (outline/locking icons) — needs art direction
- Real-device tilt test (Android: immediate; iOS: tap the rainbow logo);
  tilt sensitivity is one constant in RainbowContext.tsx

## Housekeeping

- Decide the fate of the merged `rich-schema` branch
- Remove the storage-key migration (`awesomeledlist_*` → `awesomeled_*`) in
  `app/root.tsx` and its test in `e2e/table.test.ts` after 2027-12-30
