# Data doubts: resolve the suspected data errors logged in ISSUES.md

## Goal

Work through every ISSUES.md section that logs suspected data errors and
settle each item at the maker's own documents (datasheet, product page,
Wayback capture of the maker's file). A changed value gets a `sources` entry;
an item no maker document settles stays as it is, with what was searched
written back into ISSUES.md.

## Decisions already made (don't re-ask)

- Evidence is the maker's own document. Third-party tables (Advatek, ENTTEC,
  Falcon), forums and reviews are context, never the source.
- One commit per entry (or per tightly related group for one fact). These are
  reviews: they stay out of `IGNORED_COMMITS`.
- Out of scope, owned by the pixel-protocols thread: `data.type`, anything
  listed in [pixel-protocols/corrections.md](pixel-protocols/corrections.md),
  and the shape of the `datasheet` block (a `url` may be corrected).
- `electrical.output_voltage` on a pixel IC is the maker's rated (recommended
  maximum) port voltage, with the absolute maximum in `_notes`: the convention
  already used by tm1812, tm1903, tm1934, fw1906, lb1908, ucs2904.
- A field describes the maker's current sheet (the one `datasheet.url` links);
  what an older revision said goes in `_notes`.
- Sections of ISSUES.md already marked Processed / Fixed by stream 2 are not
  re-opened; their records are in
  [database-review-fixes/](database-review-fixes/).

## Steps

1. [x] Read ISSUES.md, CONTRIBUTING "Values", the schema README, the
       pass 2 / pass 3 asset research and corrections.md (for the exclusions).
2. [x] Pixel ICs and pixels from the makers' sheets: tm1804, tm1809,
       tm1803, ws2811, ws2812, apa102, apa102c, sk9822, ws2808, hd108,
       hd107s, ns107s, sk6813-hv, ws2815-rgbw (sk6818: no maker sheet
       exists).
3. [x] Research children: controller `outputs.driver.buffered` (40),
       controller `inputs.protocols` (24), microboard `power.gpio_voltage`
       (9), pattern drivers (grandma, hls, pharos, lightfactory), makers
       (ge1603, lpd6803/8803/8806, apa106, lb1908), ns8808's datasheet,
       ld1510's status. Each finding was re-fetched and re-checked before it
       was applied.
4. [x] Apply the children's findings, one commit per entry.
5. [x] ISSUES.md: every item marked fixed, or left with what was searched.
6. [x] Checks, rebase, push to master in batches; confirm CI. Pushed as
       `b1fa6307..69bbe93e`; "Test, Build, and Deploy" succeeded on
       `69bbe93e` (run 48772476240).

## Findings / gotchas

- `pdftotext` on this machine drops Chinese text (no poppler-data). PyMuPDF
  (`fitz`) keeps it; scanned sheets (WorldSemi's English WS2811 V1.52, the
  APA-106 sheet) have no text layer and are read as rendered pages.
- **Titan sheets print two "withstand" figures.** TM1804 V1.9: features
  "输出端口耐压30V", absolute maximum "驱动端口耐压 VOUT -0.5～+30.0 V", but
  recommended operating conditions "驱动端口耐压 Vout 最大值 24.0 V". TM1809
  V1.6 is the same (30 V features, "输出端耐压范围 OUT 24.0 V" recommended).
  TM1803 V1.5 says 24 V in both places. So the "24 V vs 30 V" reports are
  both right; the field keeps the recommended 24 V and the note carries 30 V,
  as tm1812 already does.
- WorldSemi's current English WS2811 (file `ws2811-2.5.pdf`, pages labelled
  V1.52): "The OUTR, G, B, and DOUT ports withstand a voltage of 20V, while
  the DIN port withstands 9.5 V"; absolute maximum VOUT 20 V; IOL 15.5 /
  16.5 / 17.5 mA at DIN FFh; quiescent 0.6 mA; "We offer SOP8、MSOP8
  package"; pin 7 is NC (the original sheet's SET pin). The original sheet
  (Adafruit copy): "Output port compression 12V", VOUT 12 V, SOP8 and DIP8.
  Neither has a current-setting pin, so the entry's "set by external
  resistor" is wrong.

- **HD108 / HD107S / NS107S print a static current of 0.** The entries'
  0.1 mA had no source, so it was removed; the sheets' printed 0 is quoted
  in `technical_notes`. The designer treats the missing value as unknown
  idle power.
- **NS8808: Newstar's two documents disagree.** Product page: 17.5 mA
  default, 9-15 V. "NS8808 LED" specification (SPC / NS8808 Rev. 02, a real
  PDF on ledstrip-newstar.com): "The default output constant current value
  is 9mA", 10.8-13.2 V, under a table headed "LC8808 RGB LED Series". The
  PDF is the datasheet link now; the values were left alone.
- **Buffered outputs:** makers rarely say "buffered". Accepted as a maker
  statement: a named buffer IC, "5 V data output" on a 3.3 V MCU board, or
  differential line outputs. Rejected: readings of a part number in passing
  (t1000s's "245/spi signal") and a schematic of an older board revision
  (uli-led-control V3 against the V4 sold now).
- **GPIO voltage:** Xunlong never states a logic level in words for the
  Orange Pi Zero boards; the schematics' "VCCIO 3.3V" rail is the source.
  LilyGO states none for the T-ETH-Lite; the fitted ESP32-S3-WROOM-1's
  Espressif datasheet is.
- **Input protocols:** 19 of the 24 controllers without the field accept
  none of the vocabulary's protocols (SD card, own app, video, private
  serial). The schema cannot say "checked, none": an empty list reads as
  missing.
- **A data fix can break e2e.** `e2e/basic.test.ts` asserts SK9822's
  datasheet PWM by value; correcting it to 4.6 kHz failed master's e2e job
  ("unexpected value \"Datasheet4.6kHz\"") until the test was updated in
  `69bbe93e`. Run `bun run test:e2e` before pushing a value a test names.
  Locally the suite needs `--workers=1` to be trusted: ten unrelated tests
  failed under parallel load and all passed serially.
- gledopto.com and malighting.com need `curl --compressed`; without it the
  body comes back unreadable and a quote check falsely fails.
  lightfactory.net and pharoscontrols.com drop curl connections that send
  a Chrome User-Agent but answer Firefox's.
- Orange Pi's Google Drive files download from
  `drive.usercontent.google.com/download?id=<id>&export=download&confirm=t`.

## Progress

- Entries changed with a maker source: 44 commits, one per entry (14 pixel
  ICs and pixels, 17 controllers' output drivers, 9 microboards' GPIO
  voltage, 2 controllers' input protocols, 2 pattern drivers).
- Checked, nothing to change: lightfactory, pharos-designer, ge1603's
  creator, ws2821.
- Left open with what was searched (all in ISSUES.md): 22 controllers'
  output drivers, 22 controllers' input protocols, the LPD creators,
  apa106's and lb1908's creator, sk6818's datasheet.
- Handed to corrections.md's thread, untouched: ws2811 PWM, ws2812
  pin_count, tm1934, cs8812, lpd6803's creator, ge1603's datasheet, hd8808.

## Open questions

**Cameron, 2026-12-25: "all recommended".** Every recommendation below is approved as written; don't re-ask.

All nine are settled (2026-12-25):

1. [x] **`gpio.min` on ws2811 / ws2812** is 3.5 V, with the sheets' "0.7 VDD"
       quoted. The designer now warns when a 3.3 V board drives them directly and
       asks for a level shifter; with one, or on a 5 V output, it says nothing.
2. [x] **HD108 / HD107S / NS107S idle current** stays absent until someone
       measures one.
3. [x] **NS8808** keeps the product page's 17.5 mA and 9-15 V.
4. [x] **LPD6803 / LPD8803 / LPD8806**: `creator` dropped, Greeled under
       `vendors`. The designer stays unnamed; Advatek's "Qiancai" is quoted on
       lpd8803.
5. [x] **pixelblaze-v3** has no `inputs.protocols`; its notes say pattern
       software cannot send it pixels, with ElectroMage's DMX page as the source.
6. [x] **fadecandy** lists `OPC`, through the project's own fcserver.
7. [x] **luminaxa** stays without the field; no Pro entry was added.
8. [x] **An empty `inputs.protocols` list means "checked, accepts none".**
       Pages, tables, exports, and the compare page show "None" (`statedValue` in
       `app/lib/fields.ts`); in the designer `inputProtocols` is `[]` for none
       and `null` for unknown, and none rules out software that needs a protocol.
       Software in `software.works_with` still counts as reaching it. Eleven
       controllers are recorded so, one commit each. Left absent: pixblasters-ms1
       (it is a monitor to the computer, so any software reaches it),
       blink-tape-controller (its maker's page could not be read again), sp108e
       and the two ProtoPixel controllers (networked, protocol undocumented),
       thunderpack-wearable (takes whatever firmware is flashed), luminaxa,
       eth032f-pixel-breakout, and pixpoe.
9. [x] **Import notes.** Removed from ws2812, apa102, apa102c, and apa105.
       The claim that no linked sheet prints them was wrong for four others,
       which were corrected instead: apa104's sheet prints 49 mA as its data
       output's drive and 26 V as its port rating; the 26 V on sk6812 and
       sk6812-wwa and the 17 V on sk9822 are older revisions' output ratings.
       sk6812's `channel_current` became 12 mA, from its current sheet.

## Things not to do

- Don't touch `data.type`, `color.order` or anything in corrections.md.
- Don't restructure `datasheet` blocks.
- Don't add third-party values as if they were the maker's.
