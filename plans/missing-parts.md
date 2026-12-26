# Missing parts: entries for the names nothing answers to

## Goal

Hardware entries name the pixel parts they drive (`outputs.protocols`,
`supported_ics`, decoders' `inputs.protocols`). `bun run validate` lists the
names that match no entry's `name`, `aliases` or `variants[].name`. Work that
list from most-referenced down: a real part with a maker document gets a full
entry, a sourced alias or variant gets recorded on the entry it belongs to,
and a name with no source stays as it is, with the searches logged here.
Follows [plans/cross-links.md](cross-links.md) (ROADMAP "Cross-links long
tail").

## Environment

- Worktree `C:\Users\camer\.t3\worktrees\list.awesomeled.xyz\t3-e569cb38-9ea8f4941a6f5f32`, branch `t3/missing-led-parts-entries`.
- Ship: `bun run validate`, `lint`, `format:check`, `typecheck`, `test:unit`; `git fetch origin && git rebase origin/master`; validate again; `git push origin HEAD:master` (fast-forward only). Then watch "Test, Build, and Deploy".
- Counts: `bun run scripts/cross-link-stats.ts --json` (`unresolved` = name → uses).

## Decisions already made (don't re-ask)

- Names link by themselves: the referring entries keep the maker's spelling and the resolver matches it against `name` / `aliases` / `variants[].name`. So "linking" a new entry means making it answer to the name, not rewriting the controllers' lists.
- A full entry needs the maker's own document (datasheet or product page; a Wayback capture or a third-party-hosted copy of the maker's file counts). A controller manual grouping a name under a pixel type proves compatibility, not identity: no entry and no alias from that alone.
- `data.type` takes only values already in use (the `data.protocol` redesign is another thread's). A part whose protocol matches none has the field left out and the protocol described in `technical_notes`.
- `datasheet` uses the current block shape (`url`, `sources`); no `mirror` (CI adds it), no `editions`.
- Family wildcards and bare numbers ("WS28xx", "TM180x", "1903") are not parts and stay unresolved (see Open questions).
- One commit per new entry (entry + image + sourced links); sourced alias / variant additions are one commit per edited entry. All are reviews: none goes in `IGNORED_COMMITS`.

## Plan / steps

1. [x] Read conventions; baseline (below).
2. [x] Research wave 1: twelve agents, one per part family (effort high). All twelve were cut off after ~21 minutes by the account's weekly rate limit (2026-12-10 ~9:55 PM PST), before any wrote a report. They left 14 draft entries, one alias edit and ~1,800 evidence files (the documents they fetched, as PDF + text).
3. [x] Wave 1 drafts reviewed against the saved evidence (quoted passages grepped in the documents' text, values read against the quotes), fixed, committed one per entry, pushed.
4. [x] Research waves 2 and 3: fresh agents per family (4, then 8), starting from the saved evidence; each wrote its report as it went.
5. [x] Review, commit per entry, ship after each wave (pushed `7ef24a23`, `52868dd6`, `d315536f`).
6. [x] After-count, ROADMAP data-backlog line, side issues logged in ISSUES.md, final CI check.

## Baseline (2026-12-10, `ac3840f0`)

609 entries valid. Unresolved names: **191 distinct, 475 uses** (`cross-link-stats --json`).

After wave 1 (2026-12-11): **175 distinct, 426 uses**; 623 entries valid.

After wave 2 (2026-12-11): **138 distinct, 311 uses**; 643 entries valid.

After wave 3 (2026-12-11): **81 distinct, 170 uses**; 753 entries valid (other threads added entries meanwhile). About 30 of the 81 are software, hosts, logic chips and wildcards that no part entry can answer.

## Per-name disposition

### Wave 1 (committed)

| Name                                  | Disposition                                                 | Source                                                                                           |
| ------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| TLC5973                               | new `pixel-ics/tlc5973`                                     | TI datasheet SBVS225B                                                                            |
| TLC59711                              | new `pixel-ics/tlc59711`                                    | TI datasheet SBVS181A                                                                            |
| MBI6033                               | new `pixel-ics/mbi6033`                                     | Macroblock preliminary datasheet V1.00 (datasheet4u copy) + mblock.com.tw product table          |
| SPXL, ENTTEC SPXL                     | aliases of new `pixels/smart-pxl`                           | ENTTEC SMART PXL datasheets ("Control protocol: ENTTEC SPXL-16") + archived enttec.com SPXL page |
| LC8812                                | new `pixels/lc8812`                                         | LED Color specification A/20 (2020-9-1) + rev 01 (2018-07-09)                                    |
| SM16825                               | alias of new `pixel-ics/sm16825e`                           | Sunmoon datasheet IBSSZIV1.1 ("With the SM16825 built-in temperature compensation function")     |
| SM16705                               | alias of new `pixel-ics/sm16705pd`                          | Sunmoon brief IBSSZZV1.0; catalog has the one SM16705 part                                       |
| SM16823                               | alias of new `pixel-ics/sm16823e`                           | Sunmoon brief IBZOZIV1.5; NeoPixelBus keywords "SM16823" for its SM16823E code                   |
| SM8606                                | alias of new `pixel-ics/sm8606s`                            | Sunmoon brief ZIZZWZAV1.0; catalog lists SM8606S / SM8606SC only                                 |
| 16703                                 | alias on `pixel-ics/sm16703`                                | K-16000S listing "8205,8206,16703" vs its manual "SM1670\*"                                      |
| UCS512C4                              | new `pixel-ics/ucs512c4`                                    | Lianxinke datasheet ver 1.5 (Art LED copy)                                                       |
| UCS512CN, UCS512D, UCS512G4, UCS512G6 | new `pixel-ics/ucs512cn`, `ucs512d`, `ucs512g4`, `ucs512g6` | no datasheet PDF; the maker's own made-in-china.com listings + szucs.cn product table            |

### Wave 2 (committed 2026-12-11)

| Name                                                         | Disposition                                          | Source                                                                                                |
| ------------------------------------------------------------ | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| LPD1101                                                      | new `pixel-ics/lpd1101` (LPD6803 frame)              | 千彩科技 / Qiancai datasheet 2009-08 (dzsc.com copy)                                                  |
| UCS6912, UCS6912S                                            | new `pixel-ics/ucs6912` + alias                      | maker datasheet 'UCS6912 护栏管级联驱动电路说明书' (icdemi.com copy, covers UCS6912 / S / S2)         |
| LPD1882, LPD1882S                                            | new `pixel-ics/lpd1882` + alias                      | ColorWay manual (led2000.com via Wayback / datasheet4u); distributor listing for the S code           |
| GS8304, GS8304D                                              | new `pixel-ics/gs8304` (alias GS8304S), `gs8304d`    | Genesis Systech product table (no PDF)                                                                |
| GS8303                                                       | alias of new `pixel-ics/gs8303d`                     | Genesis Systech datasheet V0.4 (SuntechLite copy); ENTTEC / Advatek GS8303 pages describe the GS8303D |
| GS8205, 8205, 8206                                           | new `pixel-ics/gs8205` + alias; alias on `gs8206`    | maker's 2018-2022 pages (Wayback); K-16000S listing vs manual                                         |
| GW6205                                                       | new `pixel-ics/gw6205`                               | GW Semi product table + 3-page public datasheet V2.0                                                  |
| GW6201                                                       | alias of new `pixel-ics/gw6201b`                     | GW Semi product table (one GW6201 part)                                                               |
| FW1935                                                       | new `pixel-ics/fw1935`                               | Fuwei user manual V1.1 (maker-hosted)                                                                 |
| SJ1221                                                       | new `pixel-ics/sj1221` (UCS5603 family)              | Shiji datasheet + protocol document (FastLED issue 589 attachments)                                   |
| GS8208B                                                      | new `pixels/gs8208b`                                 | A/20 (2020-9-1) specification, LEDYi / Superlighting copies                                           |
| TM1815                                                       | alias of new `pixel-ics/tm1815b`; also new `tm1815a` | Titan datasheets V1.2; WLED 'TYPE_TM1815 ... (half speed TM1814)'                                     |
| TM1904, TM1908, TM1909, TM1912, TM1925, TM1926               | new `pixel-ics/tm19xx` entries                       | Wayback copies of titanmec.com's old downloads                                                        |
| TM1814RGBW                                                   | alias on `pixel-ics/tm1814`                          | RC4 Wireless pixel list (its RGBW-suffix spelling)                                                    |
| TM1914A                                                      | alias on `pixel-ics/tm1914`                          | Titan double-line table + TM1914A datasheet V1.2                                                      |
| WS2812D, WS2812-V4, WS2812B-V5, WS2812B-Mini-V3, WS2812-2020 | variants on `pixels/ws2812`                          | WorldSemi datasheets + catalog; NLED timing sheet for its 'WS2812-V4' spelling                        |
| WS2813A, B, C, D                                             | variants on `pixels/ws2813`                          | WorldSemi WS2813 datasheet V1.4 (four-column table)                                                   |
| WS2811S, WS2811M, WS2811F                                    | aliases on `pixel-ics/ws2811`                        | WorldSemi 2014 / 2017 pages, LCSC C3034986, WS2811 datasheet V2.2 (FSOP8)                             |
| WS2814F                                                      | alias on `pixel-ics/ws2814`                          | WorldSemi catalog + WS2814A datasheet V1.4                                                            |
| WS2818M                                                      | alias on `pixel-ics/ws2818a`                         | WorldSemi 2017 WS2818M page (CPC8, 5V) matching the WS2818A page; inferred, the note says so          |

Left for want of a source (searches in the agents' reports, summarized under Names left): LX1203, HC1816, GS8207, GS1903, SC6803, D707, D708, LPD6813, LPD8809, TM1825, TM1826, TM1814A, TM1834, WS2852, the bare 1101 / 6909 / 6912.

### Wave 3 (committed)

| Name                                         | Disposition                                                               | Source                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| LC8805B, LC8822, LC8806B, LC8816E            | new `pixels/lc8805b`, `lc8822`, `lc8806b`, `lc8816e`                      | LED Color specifications (A/20, A01) and product pages                                          |
| LC8812B                                      | variant on `pixels/lc8812` (plus its -2020, -3535, -4020, -3210 packages) | LED Color naming table: the LC8812 "without capacitor"                                          |
| CS8812B                                      | variant on `pixels/cs8812`                                                | Witop product page: version B has no built-in programme                                         |
| OSTW2020C1E                                  | new `pixels/ostw2020c1e`                                                  | OptoSupply datasheet VER A.1.0                                                                  |
| SK9816, SK6808, SK5812, SK6112               | new `pixels/sk9816`, `sk6808`, `sk5812`, `sk6112`                         | Opsco specifications (Normand editions, LCSC)                                                   |
| SK6812-RGB, SK6812GRB                        | aliases on `pixels/sk6812`                                                | HolidayCoro and SmartShow lists (their spellings)                                               |
| SKC6812, SK6812HV-4P, SK6812RGBP8            | variants on `pixels/sk6812`                                               | Opsco specifications SKC6812RV, SK6812HV-4P, SK6812RGBP8                                        |
| SK6812GRBW, SK6812RGBWP8                     | alias and variant on `pixels/sk6812-rgbw`                                 | SmartShow list; Opsco specification                                                             |
| SK6805-EC15                                  | variant on `pixels/sk6805`                                                | Opsco specification SK6805-EC15                                                                 |
| UCS3903, UCS5903, UCS7009, UCS8603, UCS1903B | new `pixel-ics/ucs3903`, `ucs5903`, `ucs7009`, `ucs8603`, `ucs1903b`      | Maker datasheets on icdemi.com and SuntechLite                                                  |
| UCS2904B, UCS8904RGBW, UCS9812S              | aliases on `pixel-ics/ucs2904`, `ucs8904`, `ucs9812`                      | Datasheet title; RC4's RGBW suffix; maker's two tables (inferred, note says so)                 |
| APA101, APA 101, APA-101                     | new `pixel-ics/apa101`                                                    | APA Electronic datasheet (Wayback)                                                              |
| CYT3005, CY3005                              | new `pixel-ics/cyt3005`, CY3005 as alias                                  | CYT datasheet V1.2 (Wayback); Falcon's spelling (inferred from the Falcon and SanDevices lists) |
| TLS3008, DM413                               | new `pixel-ics/tls3008`, `dm413`                                          | Teralane V1.0; Silicon Touch A.003 (Wayback)                                                    |
| NS107                                        | alias on `pixels/apa107`                                                  | Newstar listing titled "APA107 HD107 NS107"                                                     |
| NS107SA, HDS107S                             | variants (NS107S-SA, NS107SA) and alias on `pixels/hd107s`                | Newstar NS107S-SA specification; Deskontrol list; Lightkraken strip table                       |
| P9816, DMS9813                               | aliases on `pixel-ics/p9813`                                              | P9813 datasheet pin map (P9816-SSOP16); GLP's spelling (inferred)                               |
| UCS512C1, UCS512H4, UCS512B3                 | new `pixel-ics/ucs512c1`, `ucs512h4`, `ucs512b3`                          | Maker datasheets (SuntechLite copies), maker listings                                           |
| UCS512H5, UCS512B4, SM18512                  | aliases of new `pixel-ics/ucs512h5l`, `ucs512b4l`, `sm18512p`             | The maker has no part of the bare name; the alias notes say so                                  |
| DMX TTL                                      | alias on `pixel-ics/dmx512`                                               | DiGidot Performance Guide: DMX512 on one logic-level wire                                       |
| 16716                                        | alias on `pixel-ics/sm16716`                                              | Scenex PP4 manual (bare numbers) + SanDevices E682 manual (same sentence, prefixed list)        |
| TX1813N1                                     | variant of new `pixels/tx1813`                                            | TCWIN specifications on LCSC                                                                    |
| BS0815                                       | new `pixel-ics/bs0815`                                                    | Ningbo Dongli datasheet as shown on Alldatasheet                                                |
| 9PDOT, AHL003                                | new `pixels/9pdot`, AHL003 as alias                                       | ENTTEC product and protocol pages (Wayback), DIN PIXIE API                                      |
| P9823                                        | alias on `pixels/pl9823`                                                  | Datasheet titled P9823-F8/F5 with a drawing stamped PL9823-F5                                   |
| GE Color Effects, GE ColorEffects, GECE      | new `pixels/ge-color-effects-g35`                                         | GE Holiday Lighting pages (Wayback); protocol from deepdarc.com, labeled third party            |
| DycoLED PB3, PC5XS301V0500                   | new `pixels/dycoled-pb3`, `dycoled-pc5`                                   | KIRRON light components "Data & facts" page (Wayback)                                           |

### Names left (no source, or not a part)

What was searched for each, and what came back: [missing-parts-searches.md](missing-parts-searches.md). The short reasons:

- No maker document found: TLS3002 ×8, SC6803 ×5, LX1203 ×5, WS2852 ×4 (TME's PDF answers 403), TM1825 ×4, TM1826 ×4, SM16715 ×4, LPD8809 ×4, LPD6813 ×4, HC1816 ×4, D707 ×4, D708 ×4, Brightek VF1212VGBCHN1 ×4 (only Advatek's protocol page describes it), UCS2905 ×3, TM1814A ×3, BS0901 ×3, UCS8812 ×2 (probably Falcon's slip for LPD8812), SK6815 ×2, CX808 ×2, VS17822, DS189, BS0902, GS8207, GS1903, HX512A, MagiarLED III flex, DycoLED PB5 (KIRRON lists PB3, PC4 and PC5 only).
- Named, but the identity is not stated anywhere: SM15055 ×4 (Sunmoon has no such part; Advatek's figures fit both SM15155E and SM16825E), PD9823 ×4 (only a blog calls the PL9823's controller that), WES9412 / WES943 ×2 each (specs fit P9412 / P943, no source links them), TM1834 (Titan's TM1834 has no data pins), bare 6818, 9813, 9883, 1903, 1101, 6909, 6912.
- Protocol or series names: DMX512-D ×6, UCS512 ×6, APA 8192 ×2, MY994X.
- Wildcards and brand prefixes: TM180x, PB3-4-5xxx, PB3xxxxxx, PC4xxxxxx, PC5xxxxxx, P981x, LPD880x, UCS19xx, UCS290x, WS28xx, WS, SK, APA, NeoPixels.
- Not parts (software, hosts, logic chips): ChamSys ×6, ArtRender, BiblioPixel, Fadecandy, Resolume Arena 6, MA Lighting, 74HC541, and the like.

## Findings / gotchas

- **`datasheet.sources[].host` is `manufacturer | distributor | community`** (not "maker").
- **Agents die together.** Twelve parallel agents hit the weekly limit at the same moment and none had written its report: reports must be written incrementally, and waves kept small with a push between them.
- **Quote checking is cheap when the evidence is on disk.** `scratchpad/tools/quotecheck.py` normalizes whitespace and punctuation and greps every quoted passage of an entry's `sources` notes in the saved text of the documents; misses are then read by hand (most are table rows the PDF text extractor splits).
- Lianxinke (UCS) publishes no datasheet PDFs on szucs.cn; several UCS512 revisions are documented only by its own made-in-china.com storefront listings (seller 深圳联芯科微电子有限公司) and the product table at `szucs.cn/page151`. Those count as the maker's pages; each entry says so in `technical_notes`.
- Sunmoon publishes one-page briefs for most landscape-lighting chips ("full datasheet not public"); the frame layout is then unknown and `data.type` / `pixel_size_bits` stay out unless another source (LCSC's full datasheet for SM16825E, NeoPixelBus's driver code for SM16823E) shows it.
- No protocol family in use covers differential (A/B) DMX512 pixel chips (Advatek's "DMX512-D"), TI's EasySet (TLC5973), the TLC59711 or MBI6033 packets: `data.type` is left out on those entries for the `data.protocol` redesign to fill.

- **The datasheet `editions` shape landed mid-pass** (`17f0fedc`, another thread). That thread also restructured this pass's earlier entries on master, so a local restructure of the same blocks conflicted on rebase; upstream's version was kept and only the TM1926 version and language remained to add.
- **Other worktrees fetch into the same refs**: `origin/master` can move between a rebase and the next command, so `git diff origin/master..HEAD` is not a reliable list of this branch's files.
- Bare or respelled names were aliased only when a document shows what the spelling means, or when the maker has exactly one part the name can be (stated in the alias note): UCS512H5, UCS512B4, SM18512, CY3005, DMS9813, UCS9812S, HDS107S, WS2818M.

## Open questions

**Cameron, 2026-12-25: "all recommended".** Every recommendation below is approved as written; don't re-ask.

Settled 2026-12-25, now that the protocol entries exist:

1. **SMART PXL sits in two categories**: `pixels/smart-pxl` (the dots) and `commercial-systems/smartpxl` (the range as a system), linked by `related`. **Recommendation: keep both, and add no SPXL protocol.** ENTTEC lists SPXL as UCS8903B / UCS8904B compatible, and `pixels/smart-pxl` already names those two protocols (`ws2811-16bit`, `ws2811-16bit-rgbw`), so "SPXL" in a controller's list leads to the dots and from there to the protocol. A third entry would describe the same frame again. The two existing entries answer different questions (what the pixel is, and what the product range costs and includes). Nothing was restructured.
2. **Wildcard names** stay plain text.
3. **`pixel-ics/ucs512b`** is now the maker's 4-channel part (`szucs.cn/page159`: 17 mA default, 60 mA maximum, SOP16), with no datasheet, since none was found. The file it linked was already an edition on `pixel-ics/ucs512b3`, which now records it as V1.2, 2020-04-11, and takes over the Advatek link. DIN PIXIE and OCTO MK2 list "UCS512B", and ENTTEC's own page for that name describes the 3-channel chip; the list keeps ENTTEC's word, and both entries' notes explain the two uses.
4. **DMX512-D** resolves to the protocol `dmx512-d`, which answers to it as an alias. Both Advatek ("a differential, dual wire, DMX512 pixel chip") and ENTTEC ("the differential (RS-485) variant of the open DMX512 standard") describe it so. **UCS512 stays text**: the maker has no part of that name and makes both single-wire (UCS512B3, UCS512B) and differential (UCS512C, D, H) chips under it. Falcon's use is the single-wire kind (it is an alternative name of its DMX512P type, which already links through "DMX512"), but Deskontrol lists only "UCS512 Highspeed" and "UCS512 Lowspeed" and says nothing about the wiring.
5. **Brightek VF1212VGBCHN1** stays unlisted until a Brightek document turns up.
6. **Inferred aliases** stay.

## Things not to do

- Don't alias a name onto a part because a controller lists them together.
- Don't coin `data.type` values.
- Don't work ISSUES.md items or change site code here.
