# Issues

Side issues found while working on something else, plus cross-workstream
coordination notes. Each entry: what was seen, why it matters. Claim an entry
(`in progress — <thread/branch>`) before working on it; remove it or mark it
fixed with the commit hash when done. Workstreams: see
[plans/website-buildout.md](plans/website-buildout.md).

## Dev server took minutes to start on Windows — fixed (stream 3, FYI)

If an e2e run died with "Timed out waiting 60000ms from config.webServer", or
the dev server answered 500 with "transport invoke timed out after 60000ms …
/app/app.css": Vite was opening a file watcher for every file under the
root, twice (React Router runs a second Vite server), and a `build/` left by
`bun run build` tripled the count. `vite.config.ts` now keeps the watcher out
of `build/`, `database/` and `playwright-report/` (2026-11-20). Rebase to get
it; no need to delete `build/` before running e2e. YAML edits still show up
on refresh: the database is read with `fs`, not through Vite.

## Same product in two categories

**Fixed (stream 2).** Merged: QuinLED-Dig-Quad and Dig-Uno, the M4-PI
(three copies), M8-PI and the differential receiver (d487f110); the
"Silicone Sealant" row into Plastazote LD45 (fb3f9b76); ESPArtStick WLED
(2a3efbf1); the SM1616 stub, whose sheet row maps to `pixel-ics/sm16716`
(a2e23ddd); ElectroMage's two expanders into their controller entries
(f39db2f5); and the Raspberry Pi 3 Model B, which cross-links added as
`raspberry-pi-3b` while parity gave it `raspberry-pi-3-model-b` (63d7e346).
Each removed entry and the sheet row it came from: the removed-entry map in
[plans/database-review.md](plans/database-review.md).

## Coordination: link fields belong to cross-links (stream 4)

Stream 4 researched and filled these fields across the database
([plans/cross-links.md](plans/cross-links.md)): controllers'
`outputs.protocols`, `software.firmware` / `works_with`,
`inputs.requires_host`, `outputs.driver.IC` and the free-text
`outputs.connector` values; drive libraries' `supported_ics` (pixel parts
only; control protocols moved to `protocols`); every entry's `related`
(including adapters' `host` boards), `aliases` and `sources`; pixels' and
pixel ICs' `data.type` protocol families. The legacy `related_*` arrays are
retired: the schemas reject them. Please don't batch-edit those fields; log
findings here instead. Spelling variants ("APA-106" vs "APA106", "WS2812b")
don't need rewriting: `app/lib/relations.ts` matches names case- and
punctuation-insensitively, through `aliases` and `variants[].name`.

## Entry-page and table changes from cross-links (stream 7, FYI)

Entry pages now have a "Works with" section (driven by, supported by, runs on,
host for, used in, same protocol) and a "Related products" section, both from
`app/components/ui/EntryLinks.tsx`; they replaced the old "Related Products",
`related_*` and "Used by …" sections. Name-list fields render as link pills in
their card (a long list shows 12, then a tap-to-expand "+N more"), and
`sources` provenance renders under the field it documents as "source: host,
date", with the source's own words behind a "note" toggle. "Related products"
ends with "More from <maker>", minus what its other rows already show.
Table pages now load entries through `loadCategoryTableData`, which drops
`sources` (a quarter to a half of a researched entry, never shown in a
table); exports and entry pages keep it.
Stream 4 also added compatibility columns through `app/lib/columns.tsx` only
(no `DataTable` / `ColumnFilter` internals): controllers and adapters get
"Pixel ICs" (filter `linked.pixels`, which matches same-protocol parts and
firmware-supported ones, e.g. `/controllers?f=linked.pixels:WS2815`); pixels
and pixel ICs get "Hardware" and "Libraries" counts; pattern drivers and
drive libraries "Hardware"; connectors "Used by"; microboards "Add-ons". The
values come from `entry.linked`, derived at load time in `relations.ts`.
Shout here if that collides with the browse-UX work.

## Schema changes from database review (stream 2, FYI)

Validation (`bun run validate`, also in CI) rejects the old shapes, so a
rebased branch with entries in them fails until they're converted: run the
migrations in `scripts/migrations/` again after rebasing (they're no-ops on
migrated data, and stop on a value they don't know). How to change a schema:
[database/\_schema/README.md](database/_schema/README.md); how to write
values: CONTRIBUTING.md, "Values". Field-by-field detail:
[plans/database-review.md](plans/database-review.md).

- Packages: `physical.packages`, LCSC-style (`SOP-8`, `QFN-16`; LEDs `5050`,
  `5mm`).
- Controllers and adapters share `outputs` / `power` shapes;
  `outputs.clocked` is `false`, `selectable` or `always`; inputs use a fixed
  vocabulary. Mains-powered units: `power.ac`, `power.output_voltage` (d1d23db4).
- Pixels and pixel ICs: `color.channel_bits` (one or a list),
  `color.brightness_control {bits, method, scope}`,
  `electrical.supply_voltage`; `aggregate_bits` is gone. `electrical.wattage`
  is the maker's whole-pixel figure (52de8d86).
- Pattern drivers: I/O directions `Input` / `Output` / `Both` / `false`, other
  I/O as tag lists, visualizer `1D` / `2D` / `3D`, `language` one or a list.
  Drive libraries: `language` likewise; `links.url` for a website, `links.repo`
  for code only (8c69b346).
- Typed connectors, microboards, diffusive materials, commercial systems and
  level converters; attribution (`creator`, `manufacturers`, `vendors`) is one
  shared definition (6bae2012); quantities drop trailing zeros (`20mA`).

## Sheet's Controllers "Interface" column is scrambled — don't restore from it

**Done (stream 2)**: every controller's `inputs` re-checked against makers'
docs (de0730ff; evidence in
[plans/database-review-inputs-audit.md](plans/database-review-inputs-audit.md)).

In the Google Sheet's Controllers tab the Interface column was sorted on its
own: its values run alphabetically down the sheet (" ", "ArtNet Ethernet",
"Bluetooth" ×4, … "DMX" …, "Ethernet" …, "FPP" …, "SD Card" ×3, "Switch
Trigger", "TTL Serial" ×2, "USB" …, "WiFi" …) while every other column follows
the rows, which are sorted by price. Rows added after the sort (GLEDOPTO,
SpiNode, deskontroller V3, …) are fine. So for most original rows the sheet's
Interface value belongs to some other controller: Fadecandy "DMX", PixLite 4
Rugged "USB", Qolorpix "WiFi", Flex Pixel Driver "Ethernet" (the issues.txt
"wrong interfaces"). The nested migration researched some entries but kept
the sheet's value on others (e.g. `controllers/pixlite-4-rugged-mk2` inputs
are USB only; `octo-mk2` lists USB and Wi-Fi).

Why it matters: `inputs.physical` / `inputs.protocols` drive the Protocols
column, badges and the designer's controller facts. **Parity (stream 1):
please don't restore or compare controllers' interfaces from that column**;
treat it as unknown. Other Controllers columns follow their rows.

Parity (stream 1): the parity tool no longer compares this column (1381b72).
Parity's research also checked 16 controllers' inputs against maker docs
(c17aa57: DiGidot C4 Live 12 and C4 Extended 8, Falcon F16V4, Genius Pro 32,
K16000S, LED Ethernet Controller 3, LeDMX4 MAX, MagWLED-1, Octo Mk2,
Pixelator Mini, Pixelblaze V3, PixOut Server, ProtoPixel 1-ch Wi-Fi,
QuinLED-Dig-Quad, SmartShow Pro ONE, SPI Matrix). Where stream 2's pass
(de0730f) recorded the same facts, its encoding was kept on rebase and both
citations merged.

## Two "controllers" drive no pixels (parity / standardization) — fixed (stream 2)

**Fixed (stream 2).** On Cameron's call both moved to pattern drivers as
players (`b97322c5`): `pattern-drivers/dmx-core` and
`pattern-drivers/pixout-server`, with pattern drivers' new `kind` field
(`1de71b94`). They are out of the controllers table and the designer.

Found by cross-links research (stream 4), from the makers' own pages:

- `controllers/dmx-core`: a network show controller (Raspberry Pi CM4
  appliance, gigabit Ethernet/PoE, up to 800 Art-Net/sACN/KiNET universes),
  no pixel outputs. <https://dmxcore.com/dmx-core-100>
- `controllers/pixout-server`: Art-Net recorder/player; PixOut's FAQ says
  direct SPI pixel output "is not available yet", so its 8 × 1024 pixel
  outputs are wrong. <https://pixout.lighting/products/recorder/>

Why it matters: they show up in "what drives my pixels" filters and the
designer. Keep (with outputs removed) or move out of controllers: the
category call isn't stream 4's.

Parity (stream 1): PixOut's outputs and 24 V are gone, with the 2019 FAQ and
the current product page cited (caf6035); the category call is still open.
Its `requires_host: Raspberry Pi` is doubtful for the boxed unit, which has
the Pi inside.

Stream 2: DMX Core 100's pixel outputs are gone too (899dc868); the PixOut
entry carries its maker's name ("Pixout ArtNet DMX Recorder"), the D-100's
four DMX outputs and its 12 V supply (899dc868, b4389253). Where both belong
was Cameron's call, tied to the parked pattern-driver kinds: open questions
1-2 in [plans/database-review.md](plans/database-review.md) (answered).

Designer (stream 3, 2026-11-20): an entry whose `outputs` block lists only
`auxiliary` outputs is no longer offered as a pixel controller, so the PixOut
recorder and Baldrick DMX are out of the designer wherever they end up. DMX
Core 100 has no `outputs` block at all, which reads as "not recorded": it is
still offered, with a note that its pixel outputs are unknown.

## Pixels' `electrical.wattage` is one channel's power, not the pixel's (stream 2)

**Fixed (stream 2).** `wattage` is now the maker's whole-pixel figure
(52de8d86); per-channel values were replaced by datasheet figures or
removed where the maker gives none (f8749eae). The designer already
prefers `channel_current`; a lone wattage is now spread over the channels.

## Designer facts that depend on unrecorded data (FYI, streams 2 / 4 / 6)

Not bugs — where the designer says "verify" because the database is silent.
Filling any of these makes its checks sharper with no code change:

- `outputs.driver.buffered` was unrecorded on 40 controllers, so the designer
  couldn't say whether they need a level shifter. **2026-12-11:** 17 filled
  from maker documents (16 buffered, ThunderPack direct from its 3.3 V GPIO),
  each with its quote under `sources`. No maker statement was found for the
  other 22 (searched: product pages, manuals, datasheets, schematics, Wayback):
  alphapix-flex-with-expansion and hinkspix-pro-v3 (HolidayCoro names a
  "buffer chip" only for the AlphaPix Classic), deskontroller-lite-v3-32 /
  -96 / -192, digiled-strip-dmx-wav-sd-micro-player, dmx-to-led-strip,
  k16000s (maker site down), led-player-dmx, led-player-s, madrix-nebula
  ("SPI TTL" only), pixie, pixpoe, sp102e / sp105e / sp107e / sp108e / sp608e
  / sp801e (Sperll publishes no output stage), t1000s (its manual's
  "TTL signal（245/spi signal）" hints at a 74x245 but doesn't say so), wb1616
  (remote ports are differential; nothing on its 16 local ports) and
  uli-led-control (the maker's V3 schematic has ADuM1400 isolators on a 5 V
  rail; the V4 board sold now is undocumented). baldrick-dmx has no pixel
  outputs, so the field doesn't apply.
- `power.gpio_voltage` was unrecorded on nine dev boards. **Fixed
  2026-12-11:** all nine filled, each with its quote under `sources`
  (Arduino Mega 5 V; Teensy 4.1, E73-2G4M08S1C, ESP32-S3 ETH, T-ETH-Lite,
  Feather nRF52840 and the three Orange Pi boards 3.3 V). Two rest on the
  maker's schematic alone (orange-pi-zero, orange-pi-lts) and one on the
  fitted module's datasheet (t-eth-lite), since those makers state no logic
  level in words.
- `inputs.protocols` was missing on 24 controllers, which makes every pattern
  source "verify" for them. **2026-12-11:** checked all 24 against the
  makers' documents. Two filled (elite-2d-exmu, elite-4d-exmu, from GLEDOPTO's
  WLED build). The other 22 stay without the field:
  - 19 accept none of the protocols the field can name, so absent is right
    as the schema stands: an SD card, the maker's own app, remote or
    software, video, or a private serial / USB format (blink-tape-controller,
    digiled-strip-dmx-wav-sd-micro-player, electromage-8x-driver,
    electromage-pro-8x-driver, fadecandy, lightboard-mini, lightbox, luminaxa,
    pixblasters-ms1, protopixel-1-channel-ethernet,
    protopixel-8-channel-controller, replay, sp102e, sp105e, sp107e, sp108e,
    sp608e, t1000s, thunderpack-wearable). The field has no way to say
    "checked, takes none"; an empty list reads the same as a missing one.
  - pixelblaze-v3: ElectroMage lists "Art-Net, E1.31 (sACN)" as control
    protocols, but its DMX page says "Pixelblaze does not accept raw pixel
    data over DMX": a console can only set dimmer, speed, playlist and
    pattern controls. Recording them would make the designer offer it as a
    pixel receiver, so the field stays absent. Needs a decision.
  - fadecandy: the board takes only its own USB protocol; the project's
    bundled fcserver is what speaks OPC. Needs a decision on whether a
    maker's host program counts.
  - luminaxa: the regular Luminxa's page names no protocol; the maker's Pro
    page says the Pro "has all features of Regular Luminxa + E1.31 sACN".
    The entry is the regular one.
  - eth032f-pixel-breakout (go3d.fr is gone and its product page was never
    archived) and pixpoe (EMP Designs' page names no protocol and links no
    manual): no maker document found.
- Connectors: 34 of 45 families now carry a representative-SKU price
  (2026-11-18); binder-720, chogori, eventcon, hirschmann-ca, ld16-20-28,
  socapex, sp13, sp17, teeplug, wago-221 and wieland-rst still have none.
- Level converters: done for the eleven parts that shift logic levels
  (stream 3, 2026-11-18 and 2026-11-20, the second pass for SN74HCT125,
  SN74HCT245 and TXB0104). `electrical.input_high_voltage` (+ `_notes`) is
  the datasheet's VIH min in the 3.3 V → 5 V role; `io.buffered` says whether
  the outputs can drive a cable (the schema now spells that out: TI calls the
  TXB0104 "a buffered architecture", but its outputs sit behind 4 kΩ and are
  rated for 70 pF, so it is `false`). Both carry `sources` quotes. The
  designer flags 74HC245 (3.5 V threshold), TXS0108E and TXB0104 (weak
  outputs) from them. A new converter entry without the two facts is offered
  unjudged, after the ones that have them; `io.direction: auto` alone is
  enough for the weak-output warning. MAX3485 (`io.differential`) is set
  apart like the differential receiver, not offered as a buffer.
- Adapters: the designer offers an adapter once it has `outputs.count` and a
  `host` link to a /microboards entry: 22 of 40 after cross-links' new-entry
  pass (2026-11-18), which added the Wemos D1 Mini / Pro, BeagleBone Green,
  Pi 3 B, Pi 5, Pi Zero 2 W, PocketBeagle 2 and Orange Pi Zero entries and
  linked the D1 Mini shields, wled-wemos-shield, espartstick and
  orange-pi-dmx. Still without one, for lack of a source naming a board in
  the database: wemos-esp32-driver-board (an ESP32 D1 Mini), 16x-led-shield
  (NodeMCU-32S), 8x-led-shield (any Feather), esp-level-shifter (no source
  survives), pipixel ("the Raspberry Pi family") and pixel-string-pihat-zero
  (no maker text). `outputs.driver.buffered` is recorded on one adapter
  only: an adapter whose `related` has `uses: level-converters/…` counts as
  buffered (13 adapters now name their 74HCT245 / 74HCT125 / TXB0104), the
  rest say nothing about level shifting. Since 2026-11-20 the converter has
  to be one that can put 5 V logic on a data line: a MAX3485 on the same
  board is there for DMX and proves nothing about the pixel outputs.
- Hardware whose `outputs.protocols` lists only matrix-panel interfaces
  (HUB75, HUB75E, HUB08…) is no longer offered by the designer
  (`adapters/pocketscroller-v2` today). A panel driver recorded with no
  protocol list at all would still be offered.
- FYI, one row corrected by stream 3 (2026-11-20):
  `controllers/pixlite-4-rugged-mk2` had `max_per_output: 85`, which made
  the designer reject it for any string over 85 pixels. Advatek's manual
  gives 4 universes on each of 4 outputs, halved on 8 in expanded mode, so
  340 for the 8 outputs the entry counts (quote under `sources`). The other
  PixLite rows follow the same arithmetic and looked right.

## Suspected data errors seen while sourcing images & datasheets (stream 5)

**Processed (stream 2).** Every bullet was re-checked at the maker's page or
datasheet: records in
[stream5-boards.yaml](plans/database-review-fixes/stream5-boards.yaml) and
[stream5-parts.yaml](plans/database-review-fixes/stream5-parts.yaml), applied
in b4389253, f8749eae, 219a1408 (most were already fixed by earlier passes).
What belongs to other streams is under "Hand-offs from the database review".

**Processed (2026-12-10 and 2026-12-11):** stream 5's second pass, after the
review above. Each bullet says what was fixed, what needed no change, and
what no maker document settles (with what was searched). Plan and findings:
[plans/data-doubts.md](plans/data-doubts.md).

- **Pixel ICs** ([pass2-pixels-ics.md](plans/assets-research/pass2-pixels-ics.md)):
  ge1603's Greeled may be its vendor, not its designer. **Left as is:**
  Greeled's own "GE1603R Mini IC" datasheet (archived, 2023) names only
  Greeled ("GREELED ELECTRONIC LTD" on its last page) and no IC house, so
  nothing contradicts the entry and nothing names another designer. Linking
  that sheet is item 10 of
  [corrections.md](plans/pixel-protocols/corrections.md).
  - **Fixed:** tm1804. Titan prints both figures: 24 V is the recommended
    maximum, 30 V the feature line and the absolute maximum (V1.9 and V2.3
    alike). The field keeps 24 V with the 30 V in its note, as tm1812 does;
    DIP-8 and SOT-23-8 added to its packages.
- **Pattern drivers** ([pass2-pattern-drivers.md](plans/assets-research/pass2-pattern-drivers.md)),
  all four checked 2026-12-11:
  - **Fixed:** grandma's link and two source URLs now point at
    `/special/grandma3-software/`, where the old address redirects; the
    quotes are still on that page.
  - **Fixed:** hls's notes now say a later installer, `HLS_Install_26A.zip`
    (2018-08-21 in Joe Hinkle's directory listing), followed the last
    release-notes entry, 25A. The file itself was never archived.
  - Nothing to fix: lightfactory's six URLs all answer 200. The site drops
    connections from curl sending a Chrome User-Agent (so does
    pharoscontrols.com) but answers Firefox's and curl's own, so a link
    checker faking Chrome will call both dead.
  - Nothing to fix: Pharos Designer 3 is only announced ("Designer 3
    launches in 2027"; "Designer 2 remains supported"). The current
    download is Designer 2, as the entry says.
- **Maker-first datasheet pass, 2026-11-27** (pass 3: values from the makers'
  own sheets that differ from the entries; spec fields not edited):
  - [pass3-vendor-cdn.md](plans/assets-research/pass3-vendor-cdn.md):
    the LPD entries' `creator: Greeled Electronic` looks doubtful. **Open,
    needs a decision:** no maker document names the designer of the LPD6803,
    LPD8803 or LPD8806, so the entries are unchanged. What the documents do
    show: Greeled's company profile says it "was established in 2010"; the
    LPD6803 sheet on Adafruit's CDN was created 2008-11-15 and the Chinese
    LPD880X original 2009-06-08 (PDF metadata), and neither names a company;
    the English LPD8806 sheet with Greeled's watermark is a 2012 re-typeset.
    Qiancai is named only by third parties (Advatek). Recommendation: drop
    `creator` on the three and list Greeled under `vendors`. lpd6803's is
    also in [corrections.md](plans/pixel-protocols/corrections.md). No
    creator was found for `pixels/apa106` either: nothing on APA
    Electronic's site or its archived product pages mentions an APA106 (its
    archived PDFs were not all opened).
    - **Fixed:** apa102 and apa102c follow APA's own sheets: 18 mA per channel, 20 kHz
      PWM. cpldcpu's 19.2 kHz is now a measurement beside it, and his 2014
      article replaces the APA-109-RGBW page as `third_party_testing`.
    - **Fixed:** ws2811. WorldSemi's current English sheet (V1.52): 20 V on
      OUTR/G/B and DOUT (12 V in the original), a fixed 16.5 mA (18.5 mA in
      the original) and 0.6 mA quiescent. The entry's "current set by an
      external resistor, 3-60 mA" was wrong: neither sheet has a
      current-setting pin.
    - **Fixed:** sk9822's PWM is 4.6 kHz in the linked rev 07 sheet (p5, a
      clean table in the PDF's text layer); rev 01's 1.2 kHz stays in the
      note. cpldcpu's 4.7 kHz measurement agrees with rev 07. Its wattage
      follows rev 07 too (0.3 W; rev 01 said 0.2 W).
    - **Fixed:** ws2812's `channel_current` is the WS2812S V1.4 sheet's
      16.5 mA (18.5 mA was the original WS2812 sheet's figure, kept in the
      note).
    - **Not this section's:** ws2811's 2 kHz PWM (the sheet says 4 kHz) and
      ws2812's `pin_count: 4` are in
      [corrections.md](plans/pixel-protocols/corrections.md), which the
      pixel-protocols thread applies.
  - [pass3-aggregators-distributors.md](plans/assets-research/pass3-aggregators-distributors.md):
    - **Fixed:** ld1510 is `active`: LDT's LED Driver IC page lists it as
      "Mass Production".
    - **Fixed:** ws2808 lists SOT-23-8 beside SOP-8 and FSOP-8 (WorldSemi's
      Chinese V1.2, 2026-07-16), and its note now tells the two "V1.2" files
      apart (the szlcsc one is titled WS2808F, dated 2025-12-02).
  - [pass3-ledyi-superlighting.md](plans/assets-research/pass3-ledyi-superlighting.md):
    tm1934 (14 mA vs 15 mA), lb1908 is probably a relabelled Titan part and
    cs8812 a Genesis part (their sheets carry those makers' disclaimers).
    tm1934 and cs8812 are in
    [corrections.md](plans/pixel-protocols/corrections.md). **lb1908 left
    without a creator:** no maker-hosted LB1908 document exists. Its sheet
    copies Titan's TM1934 sheet (the same SOP8 pinout and Titan's ESD
    paragraph word for word) but its current, supply and PWM figures
    differ, so it may be a Titan variant or a clone.
    - **Fixed:** tm1809 now records `output_voltage: 24V`, the recommended
      maximum in V1.6 and V1.8, with the 30 V feature line and absolute
      maximum in its note (same reading as tm1804).
    - **Fixed:** tm1803 lists DIP-8 beside SOP-8 and records its 24 V
      output rating (V1.5: 24 V in the features and the recommended
      conditions, 30 V absolute maximum).

## Datasheet URLs that serve HTML instead of a PDF (stream 2)

**Fixed.** `connectors/pcb-screw-terminal-block` links Degson's own DG301-5.0
drawing (5abe3867); `pixel-ics/tm1804` and `pixels/tx1818` already had direct
PDFs from stream 5 (f4c36200).

**Fixed (2026-12-11):** `pixel-ics/ns8808`'s `datasheet.url` was an archived
HTML product page, which the datasheet mirror rejected ("not a PDF"). Newstar
does publish a PDF, on its second site: the NS8808 LED specification (SPC /
NS8808 Rev. 02) linked from `ledstrip-newstar.com/download/`. It is the
url now (`mirror-datasheets --check` passes; the next mirror run adds the
copy). That sheet contradicts the product page the entry's figures came
from (9 mA and 10.8-13.2 V against 17.5 mA and 9-15 V) and is itself a
relabelled LC8808 sheet, so the values stand and the disagreement is in
`datasheet.discrepancies`. The same PDF is the LED's sheet for
`pixels/hd8808`, whose "8kHz per the datasheet" note is in
[corrections.md](plans/pixel-protocols/corrections.md).

## Connector and diffuser spec corrections (stream 2 or 6)

**Processed (stream 2).** Every item verified at the maker's datasheet or
catalog: 61 applied with sources (c014d639, efdd7703 for the Perspex sheet
size, 8ca4f3e0 for JST SM's dual-row housings), 8 already fixed, 4 unverifiable,
1 rejected. Records:
[connectors.yaml](plans/database-review-fixes/connectors.yaml).

## Spec errors seen during the price/status research pass (stream 2)

**Processed (stream 2).** The ~120 "(d) Wrong facts" in
[plans/data-freshness/findings/](plans/data-freshness/findings/) were each
re-read at the maker and applied with sources: controllers (899dc868),
microboards and pixel decoders (4d013eb7), pixels and pixel ICs (a2e23ddd),
software (3bf00c3a), adapters and commercial systems (f39db2f5). Records,
including rejected and unverifiable ones:
[plans/database-review-fixes/](plans/database-review-fixes/). Hand-offs below.

## Spec contradictions found while writing new entries (stream 2)

**Processed (stream 2).** WS2818B: first datasheet May 2017, R/G/B ports
rated 20 V since V1.3, one chip for 12 V and 24 V strips (5abe3867); LPD8806 7
bits per channel (04566515); NodeMCU v2 three WLED outputs (5abe3867); Orange
Pi Zero LTS is H3 (4d013eb7). P9883 / P9813 keep their makers' names: only
Advatek says Power MOS was DMS (hand-off below). Records:
[issues-final.yaml](plans/database-review-fixes/issues-final.yaml).

## Facts to check, found by parity research (stream 2)

**Processed (stream 2).** LEDs Master's platforms, DiGidot C4 Extended 8's
pixel capacity (its 4096-channel licence: 1365 RGB pixels) and supply, and
Genius Pro 32's editions (eFuses 2024, Power Banks 2025) (5abe3867); Pixelator
Mini's 9-48 V (3b973400) and ProtoPixel 1-ch Wi-Fi's specs and status were
already right; Genius Pro's connector name was fixed in 943342f5. Mains
supplies have a convention (d1d23db4); `aggregate_bits` is gone (da15001b).
LEDs Master's "FOSS" price and QLC+'s contribution are stream 6's (hand-off
below). Records:
[issues-final.yaml](plans/database-review-fixes/issues-final.yaml).

## HD108's quiescent current is unsourced (parity research)

**Resolved by removal (2026-12-10).** `pixels/hd108` had
`quiescent_current: 0.1mA` from the import, with no source, and the sheet's
two rows for the part disagree (HD108 0.1 mA, NS108 1.0 mA). The datasheets
back neither: static IDD typical 0 (Newstar NS108 spec Rev. 04 p6,
<https://voron.ua/files/pdf/led/NS108_5050.pdf>), typical 0 / maximum 1 µA
(Rose Lighting HD108 V1.1.0 p5, the entry's datasheet). `pixels/hd107s` and
`pixel-ics/ns107s` carried the same unsourced 0.1 mA, and their sheets
print 0 mA too. A printed zero isn't an idle current, so the field is now
absent on all three (the designer reports their idle power as unknown) and
each entry's `technical_notes` quotes what its sheet prints. **Still
wanted:** a bench measurement, which goes under `measurements`. (The parity
report acknowledges the sheet's 1 mA by pointing here.)

## Link fields for cross-links, from parity research (stream 4)

- `inputs.requires_host`: PB16 says BeagleBone Black, but it's a PocketBeagle
  board; WB1616 lacks its BeagleBone Black; K2-Pi0's maker names the Pi Zero
  2 W.
- Successors for `related`: Pixelator → `controllers/pixelator-mini-px1-8d`;
  not in the database yet: Diamex LED-Player-ME (the LED-Player-M's
  successor), Falcon F48V4/V5, Kulp K16/K32 Pro/Max.
- FYI, slug renames: `microboards/teensy-2-0` → `teensy-plus-plus-2-0` and
  `raspberry-pi-3-model-b` → `raspberry-pi-3-model-b-plus` (8b59374); the old
  slugs now hold the real Teensy 2.0 and Pi 3 Model B (387602d). Three
  `related` refs that meant the B+ follow it (10fc268); the rest mean the Pi
  3 family and stay.

## Hand-offs from the database review (streams 3, 4, 5, 6)

Found while verifying other streams' reports; each has its source and quote
in the named file under [plans/database-review-fixes/](plans/database-review-fixes/).

- Stream 4 (links, aliases, sources):
  - `microboards/ebyte-nrf-52840`: renamed to its module, E73-2G4M08S1C; an
    alias "Ebyte nRF52840" keeps the old name findable
    (microboards-decoders.yaml).
  - `microboards/orange-pi-lts`: its only alias now equals its name
    (microboards-decoders.yaml).
  - `pixel-decoders/led-strip-driver-module`: diymore's P9813 board;
    `inputs.protocols: [P9813]` and a `uses` link to `pixel-ics/p9813`
    (microboards-decoders.yaml).
  - `pixel-decoders/ws2811-mosfetdriver`: `sources.outputs.count.url` drops
    "-output" from the product slug (stream5-boards.yaml).
  - `pixels/ws2816`: WorldSemi now lists the WS2916 series where the WS2816
    was (pixels.yaml).
  - `controllers/electromage-8x-driver`: `outputs.connector` "Solder/3 pin
    servo"; the maker documents 5 mm screw terminals or 0.1" headers
    (adapters-commercial.yaml).
  - Makers: only Advatek says Power MOS Microelectronics (`pixel-ics/p9883`)
    is the former DMS Microelectronics (`pixel-ics/p9813`); every maker
    document says DMS. A maker alias in `app/lib/relations.ts` would put both
    under one "More from" row (issues-final.yaml).
- Stream 3 (designer): **done 2026-11-20.** 12 V "series" pixels run R, G
  and B on one current, so a pixel draws its channel current once, not
  three times (CS8812: "It is RGB LED series structure ... the LED constant
  current is 18mA"; stream5-parts.yaml: cs8812, gs8208, ws2815). The
  designer no longer puts a WS2815 at 0.36 W. No flag was needed: a part
  counts as series when the maker's whole-pixel `wattage` is about one
  channel's `channel_current` x `led_voltage` on a rail of 9 V or more
  (six parts today: cs8812, gs8208, hd8808, lc8808b, tx1818, ws2815).
  `sk6813-hv`, `ws2815-rgbw` and `ws2851` record no maker power, so they
  are still budgeted as parallel channels, two to three times high if they
  are series parts too; recording `electrical.wattage` settles each one.
  **2026-12-10:** `sk6813-hv` now has its maker's 0.2 W (with 9 mA per
  channel, 2 mA idle, VIH 4 V). WorldSemi's WS2815B-RGBW-V1 sheet (V1.3)
  prints no power figure: `ws2815-rgbw` gains its 12 mA working current,
  2 mA idle and 3.0 V input threshold, but still no `wattage`. `ws2851`
  has no datasheet at all (see corrections.md).
- Stream 5 (datasheets, images):
  - `pixels/apa102`: its image's source page (Adafruit 2343) now sells the
    SK9822 (pixels.yaml, stream5-parts.yaml). Its `third_party_testing`
    link is fixed (cpldcpu's 2014 APA102 article).
  - `pixels/sk6818`: `datasheet.url` is a strip's one-page spec sheet, not
    the part's (pixels.yaml).
- Stream 6 (prices, statuses, product links):
  - Pattern-driver pricing: MADRIX 5's tiers, TouchDesigner's
    non-commercial limits, ELM's and Smode's demos, Smode's license, QLC+'s
    Raspberry Pi contribution (EUR 20), artnet_led_mapper's tiers, LEDs
    Master's "FOSS" (no license file) (software.yaml).
  - ElectroMage's two expanders are sold out at the maker; the passes used
    different rules for that (adapters-commercial.yaml).
  - `microboards/esp-01` and `esp-32s`: Ai-Thinker pages for `creator.page`
    (microboards-decoders.yaml).
  - `diffusive-materials/rosco-diffusion` and `lumieo-2`: product links that
    redirect elsewhere; Pi Hat's dead Microcyb page (stream5-parts.yaml,
    stream5-boards.yaml).

## Pattern drivers' pricing fields are still free text (stream 6, recommendation)

Database review (stream 2) typed the pattern drivers' I/O, visualizer and
language but left `pricing` alone: prices are stream 6's. What's loose now
(2026-11-18 census):

- `pricing.demo.available` mixes booleans with prose ("Demo", "Free",
  "Limited Demo", "30 day trial", "Watermarked demo", "<1000 LEDs free,
  various paid options", "Open Source", "w/PixelBlaze purchase", "€15
  Donation requested"). Suggested shape: `demo.kind`: `free` / `trial` /
  `limited` / `none` (plus `demo.limitations` text, which exists), with
  "Open Source" moving to `license` and donations to `license_type`.
- `pricing.license_type` is prose on 2 of 5 rows ("Free for small projects;
  larger commercial projects need a license"). Suggested enum: `free`,
  `perpetual`, `subscription`, `donationware`, `freemium`, with the prose in
  notes.
- `pricing.price` is a string on free rows ("Free", "Free - $399"): the
  tiers already carry the numbers.

Why it matters: "free to try?" and "subscription or perpetual?" are the
questions people filter software on, and the sheet couldn't answer them.

## Pixel protocols (stream 8): nav entry, schema proposal, hand-offs

New page `/protocols` (plan: [plans/pixel-protocols.md](plans/pixel-protocols.md)):
animated explainer of single-wire, clocked, backup-line and DMX512 signals,
every datasheet's timing on one chart, and "Who speaks what": every pixel and
pixel IC filed under one of 37 on-the-wire protocols, from datasheet research
in [plans/pixel-protocols/](plans/pixel-protocols/).

- **Stream 7 (FYI):** the header has a "Protocols" link next to "Designer",
  hidden below 520 px (one rule in `app/styles/search.css`; the footer has
  "Pixel protocols" for phones), plus a search-palette page and a sitemap
  line. `/protocols` is in the a11y and phone-width e2e lists. A home-page
  "start with a question" link ("Is my pixel the same as …?") would fit, if
  you want one.
- **Stream 2 (schema, waiting on Cameron):** proposed `data.protocol` (one id
  or a list) replacing the free-text `data.type` on pixels and pixel ICs,
  validated against new reference files `database/protocols/<id>.yaml`
  (schema `protocol.json`), plus `data.protocol_basis: datasheet | claim`.
  Details and the full mapping: "Data-model proposal" in the plan. Nothing is
  migrated until Cameron approves; please don't reshape `data.type` meanwhile.
- **Stream 2 (corrections):** the research found about 80 errors in pixel and pixel
  IC entries (channel orders, reset times, merged part revisions, wrong
  makers, PWM rates), each with a quote:
  [plans/pixel-protocols/corrections.md](plans/pixel-protocols/corrections.md).
  The protocol fields (`data.*`, `color.order`) are this stream's to apply
  with the migration; anything else there is yours if you want it first.
- **Stream 3 (FYI):** `/protocols` links to `/system-overview` and
  `/designer`. After the migration, `compat.ts` can match on protocol ids
  instead of parsing "WS2811/12" (`familyTokens`); that change will be
  coordinated here first.

## Found while resolving the data doubts (2026-12-10)

Seen in the makers' sheets while checking other items
([plans/data-doubts.md](plans/data-doubts.md)); not changed, each needs a
decision or is another thread's.

- **`gpio.min: 3V` on `pixel-ics/ws2811` and `pixels/ws2812`** (ws2811's
  note says "0.6\*VDD at 5V supply"). Every WorldSemi sheet read prints VIH
  0.7 VDD, which is 3.5 V at 5 V: the original WS2811 and WS2812 sheets
  (p3) and the current WS2811 V1.52 and WS2812S V1.4 (p3). `ws2813` and
  `ws2818b` carry the same 3 V and were not re-read. Left alone because
  3.5 V makes the designer ask for a level shifter between a 3.3 V
  controller and the most common pixels: right by the datasheet, but a
  visible change in advice that wants a yes first.
- **Import notes that no linked sheet supports:** "Datasheet claims max
  49mA", "graph for 5050 package shows R=19mA, G,B=22mA" and "26V Vds, Max"
  (`pixels/ws2812`, `apa104`, `apa105`, `sk6812`, `sk6812-wwa`; "17V" on
  `sk9822`; the "26V" note also on `apa102` and `apa102c`). Neither WS2812
  sheet, neither APA sheet nor SK9822 rev 07 prints any of those figures.
  The `channel_current` values and notes on ws2812, apa102 and apa102c were
  replaced with the sheets' own; the remaining `led_voltage_notes`,
  `datasheet.discrepancies` and `technical_notes` lines still repeat them.

## Seen while reading datasheets for editions (2026-12-10, datasheet-editions thread)

Not fixed there: the thread only records each document's version, language
and date.

- **WS2811 `color.pwm_frequency` and `electrical.output_voltage` trail the
  current sheet.** The entry says 2kHz and 12V. WorldSemi's current English
  sheet (V1.52, 2026-07-28, `datasheet.url`) says on page 1: "The PWM control
  unit supports 256-level adjustment with a scanning frequency of 4 kHz" and
  "The OUTR, G, B, and DOUT ports withstand a voltage of 20V". To reproduce:
  open the entry's datasheet, page 1, "Main Features". It matters because the
  entry page now names that sheet as the primary.
- **A stalled download ends the whole mirror run.** In
  `scripts/mirror-datasheets.ts`, `download()` reads the body with
  `await res.arrayBuffer()` outside its `try`, under the same 60 s
  `AbortSignal.timeout` as the request. When a host sends headers and then
  stalls, the script exits with `TimeoutError: The operation timed out.`
  instead of trying curl or the next `datasheet.sources` copy. Seen
  2026-12-10 calling `download()` on
  `https://media.ledyi.com/fw1906-datasheet_27ce…fe22.pdf` and
  `https://www.artleds.com/images/Specs/gs8208-datasheet.pdf` with eight
  downloads in flight. It matters because one slow host would fail the
  "Mirror datasheets to R2" workflow for every entry after it.
- **The NS108 datasheet is a cut-off file.** `pixel-ics/ns108`'s
  `datasheet.url` (a Wayback capture of Newstar's
  `20220705164520116.pdf`) and our mirror of it are exactly 1,048,576 bytes
  and end mid-stream, with no `%%EOF`; `pypdf` reports "Stream has ended
  unexpectedly" and no page opens. To reproduce: download
  `datasheet.mirror.url` and open it. The same capture is an edition on
  `pixels/hd108`. The Voron copy (`voron.ua/files/pdf/led/NS108_5050.pdf`,
  18 pages, Rev. No. 04) is complete. It matters because the entry's primary
  datasheet link opens a broken PDF.
- **`pixel-ics/ws2811-v1-4` is named "WS2811 V1.4" but links the V1.5
  sheet.** `WS2811_V1.5_EN.pdf` prints "V1.4" in its page footers, and its
  Modify Records table ends at "V1.5 M Typical Application Circuit 20190920".
  The entry now records `version: V1.5`. To reproduce: open the datasheet,
  last page. It matters if the entry is meant to describe V1.4 specifically.
- **`microboards/teensy-plus-plus-2-0`'s primary is not the newest
  edition.** PJRC's copy of the AT90USB1286 datasheet is revision 7593K
  (11/09); Microchip's own (`doc7593.pdf`, now an edition) is 7593L (09/12).
- **The WT32-ETH01 datasheet disagrees with itself about its version.**
  `microboards/wt32-eth01`'s `datasheet.url` prints "Version 1.3" and
  "23 October, 2019" on its title page, while its revision history ends at
  "V1.4 … Jan.30,2023". The entry records `version: V1.3` (the title page)
  and no date. To reproduce: open the datasheet, pages 1 and 2.

## Power supplies, fuses and wire: schema notes (2026-12-11, designer power-parts thread)

Three categories landed with their own schemas (`power-supply.json`,
`fuse.json`, `wire.json`) and one new shared quantity, `resistance`
(`common.json`; µΩ to kΩ, "ohm" spellings accepted, parsed to ohms by
`app/lib/quantity.ts`). For other threads:

- **`datasheet` on the new entries is the plain `{url}` block.** None carries
  `editions` yet; the datasheets thread may add them. Littelfuse's datasheet
  URLs are `/assetdocs/…?assetguid=…` and the site answered plain `curl` with
  403 during research, so the datasheet mirror may not be able to fetch them.
- **No `release_year` on any of the 72 entries**: the makers don't publish
  one. `status: active` means the maker's current-series listing names the
  model on 2026-12-11; entries whose maker gave no such listing have no status.
- **Supply photos are series photos** from page 1 of the datasheet, so the
  label in the picture can show a sibling voltage (the LRS-350-5 picture is
  the LRS-350 series photo).
- **Fuse prices are for one rating** of the series (10 A; 40 A for MAXI), with
  the distributor's minimum quantity as the first tier. Wire prices are per
  spool, and `spool_length` says how long that spool is.
- **Belden's ampacity column is not monotonic** as printed (20 AWG 3 A,
  22 AWG 6 A). The values are recorded as printed; the designer uses the lower
  of the maker's figure and its own per-gauge rating.

Fields the researchers wanted and the schemas don't have (not added: each
needs a second example first): `output.mode` (constant voltage / constant
current), `protections` detail such as hiccup vs latch-off, `input.dc_voltage`,
notes fields beside `full_load_temperature` and `output.ripple`,
`wiring.lead_gauges[]` for holders sold with several lead sizes,
`features.sealed`, `insulation.jacket_material`, `electrical.ampacity_ambient`,
and `variants[]` for colour and spool-length order codes.

Looked at and left out of the starter set: Eaton's 15600 fuse block, Eaton's HHG
and HHM holders (the maker's own sources disagree on their ratings), 5x20 mm
cartridge fuse series, and Daburn and Southwire wire. A fuse block for a
48 V rail is the visible gap: only Littelfuse's low-profile MINI series and
the FHM holders are rated above 32 V.

## Seen in existing entries during the missing-parts pass (2026-12-11)

Noticed while reading maker documents for new entries
([plans/missing-parts.md](plans/missing-parts.md)); none was changed there.

- **`pixel-ics/ucs512b` describes the UCS512B3.** It has 3 channels, SOP-8 and
  a datasheet titled UCS512B3, while the maker's table (`szucs.cn/page159`)
  lists UCS512B as a 4-channel SOP16 part of up to 60mA. `pixel-ics/ucs512b3`
  now holds the 3-channel chip, so the two entries overlap until `ucs512b` is
  rewritten as the 4-channel part or removed.
- **`pixel-ics/gs8202`** gives the creator as Shenzhen Greesit Technology and
  an 8kHz PWM; the maker's product table (Genesis Systech, 深圳君略科技) has
  4kHz. **`pixels/gs8208`** has 8kHz where the same table has 6kHz.
- **`pixel-ics/fw1906`** has no creator; the FW parts are Fuwei's
  (深圳市富微电子, fuweidianzi.cn).
- **`pixel-ics/tm1914`** lists no SOP-8, the package of the TM1914A that is
  now its alias. **`pixel-ics/p9813`** could gain SSOP-16 the same way (the
  P9816 in its own datasheet's pin map).
- **`pixels/pl9823`** has an 800Hz PWM; the P9823-F8/F5 sheet cited for its
  new alias prints 400 Hz.
- **`pixel-ics/ucs9812`** PWM frequency differs from the maker's table at
  `szucs.cn/page140`.
- **`pixels/sk6812`** lists a `'2040'` package where Opsco's side-emitting
  part is 4.0 x 2.0mm (`pixels/sk6112` writes `'4020'`); its
  `sources.data.type` note, and those of `pixels/sk6812-rgbw` and
  `pixels/sk9822`, end mid-sentence ("specification Rev.").
- **`pixels/lc2823-2020`** holds `name: LC8823-2020`: the file name says 2823.
- **`pixels/tx1818`**: the second `datasheet.sources` item is a different
  document, so it belongs under `editions`.
- **Three deskontroller LITE V3 entries** cite the V3 manual for UCS2905,
  HD108, CS8812B and WS2805, and the manual's text contains none of the four.
- **`controllers/twinpixx16`** lists "DycoLED PB5"; DMX4ALL's own product
  page for it says "DycoLED PC5", and KIRRON made no PB5.
- **ENTTEC controller entries** cite `enttec.com/pixel-protocols/...` pages
  that now answer 404 (Wayback has them).

## Installing Playwright's browser hangs under Node 26

2026-12-20, Windows, Playwright 1.58: `playwright install chromium` run with
Node 26.14 downloaded the zip, then sat for 7 minutes without unpacking it.
The same command under Node 24.23 finished in seconds. It matters because the
e2e suite can't start on a machine without the browser. To reproduce: remove
`ms-playwright/chromium_headless_shell-1208`, then install with Node 26.

## The sorting e2e test can fail in a full run

2026-12-20: "one click on a header sorts, the next reverses, the third clears"
(`e2e/table.test.ts`) failed once in a full run with 4 workers: `aria-sort`
never appeared after the first click. Alone it passed 5 times out of 5. It
matters because a full run then reads like a regression.

## Pages on a cold e2e dev server sometimes never hydrate

2026-12-22, Windows, sentinel and CI: in a run of many e2e tests, a few fail in
`gotoReady` (`e2e/helpers.ts`), waiting for `html[data-hydrated]` until the test
times out. It is mostly the first tests of the run, `/controllers` above all,
and which ones varies. 5 of 53 failed with 3 workers here; the same tests alone
right after passed. CI shows one on most runs and passes it on a retry, both
before and after Vite 7.3.8. It matters because local runs have no retries, so
they read like a regression, and each one costs CI up to 90 seconds.
