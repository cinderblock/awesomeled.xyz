# The best list there is

## Goal

Cameron, 2026-12-30: "start a new thread to push this forward, milestone after milestone. let's make this the best dam list there is." Work through the milestones below without stopping between them, until <https://awesomeled.xyz> is the best list of LED hardware there is. This file is how the thread resumes: read it first.

## What "best" means

Each milestone is done when its measure holds, not when its list of tasks is empty.

1. **Right:** no open data finding in [ISSUES.md](../ISSUES.md) that a maker's document could settle. What no document settles is marked unconfirmed or left out.
2. **Complete:** for each category, the sources it was compared with are written down under "What was checked" below, with every product they name either in the list or left out for a stated reason.
3. **Useful:** of the entries still sold, at least 90% carry each fact in `bun run coverage:facts`, or the missing ones have a reason recorded here (quote-only, no distributor, or the maker publishes none).
4. **Buildable:** the designer finishes an outdoor 5 V design and a 48 V design with real parts for every slot.
5. **Current:** upkeep needs a person only for decisions. The monthly check says what went stale, and nothing it reports waits longer than a month.
6. **Fast:** on a throttled phone, the worst page blocks for less than 300 ms while loading.

## Baseline

`bun run coverage:facts`, 2026-12-30, entries still sold:

- Controllers (87): price 98%, photo 95%, input protocols 92%, pixels per output 87%, connector 91%, buffered output 79%, release year 34%.
- Adapters (22): price 82%, photo 68%, status 55%, outputs 82%, buffered output 0%.
- Pixels (60): price 33%, photo 50%, datasheet 88%, status 65%, idle current 60%, input threshold 53%.
- Pixel ICs (128): price 14%, datasheet 84%, status 46%, input threshold 23%.
- Connectors (51): status 0%, price 71%, photo 86%, datasheet 80%.
- Microboards (36): price 81%, photo 89%, datasheet 97%.
- Diffusive materials (43): status 0%, price 0%, photo 65%.
- Fuses (17): photo 18%, status 59%. Wire (20): photo 0%, price 85%.
- Pattern drivers (48): pricing 79%, photo 77%. Pixel decoders (10): datasheet 20%, status 60%.
- Not one entry in the list has a 2026 release year, and only four have 2025.

## Milestones

One at a time, in small batches, each pushed when `bun run check` passes. State checked against the repo on 2026-12-30.

### 1. Nothing on the page is wrong (done 2026-12-30)

- [x] Prices in the commercial systems' exports
- [x] Movement when less motion is asked for
- [x] ESPArtStick and three controllers that come with their board (PB Complete Controller, WB48, WB1616) no longer tell the designer to buy it again
- [x] Input thresholds and idle currents read from the stored copy of every linked datasheet with a text layer: 8 wrong thresholds fixed, about 65 missing ones filled
- [x] "Seen while reading datasheets for editions", "Seen in existing entries during the missing-parts pass", and both hand-off lists
- [x] ISSUES.md cut down to what is open

### 2. Nothing important is missing (done 2026-12-30, two rounds)

The first look at what is in the list shows gaps no visitor would expect. To confirm and fill, most used first:

- [x] Microboards: 19 added (Raspberry Pi Pico, Arduino, Espressif DevKit, Seeed XIAO, LOLIN, and Adafruit boards)
- [x] WLED and app controllers: 18 added (QuinLED, GLEDOPTO, Athom, SMLIGHT, DOMRAEM, Sperll, and Pimoroni)
- [x] Show and pro controllers: 18 added (Kulp, Falcon, ENTTEC, Advatek, Genius, Diamex, and SMLIGHT)
- [x] Drive libraries: 9 added
- [x] Pattern drivers: 8 added
- [x] Pixels and pixel ICs: 21 added (WorldSemi, Fuwei, Opsco, Titan, and TI), with three new protocols
- [x] Newer datasheets from WorldSemi and Opsco: WS2818B, SK6805, SK6812, SK6818, and SK9822 now follow the makers' 2026 sheets, WS2811F has its own entry, and the WS2812 and WS2813 entries describe the current generations
- [x] Connectors, adapters, level converters, decoders, power supplies, fuses, diffusers, and commercial systems: 44 added
- [x] Second round (done 2026-12-30): the parts marked "Left for later" under "What was checked"

### 3. Every entry is worth opening (done 2026-12-30)

- [x] Prices, photos, and datasheets, where a new source existed: the gaps are listed under "What no source says" below. What was already searched: ROADMAP.md "Data backlog", [data-freshness/findings](data-freshness/findings/), and [assets-research](assets-research/)
- [x] Input thresholds and idle current from datasheets the list already links (done in milestone 1)
- [x] Diffusive materials: 17 of the 20 named products are confirmed as still sold, 10 have a price with its size, and 11 have the maker's own figure for light passed or diffusion angle. No price: BrightView, Luminit, HARMONIA, and Makrolon DQ sell by quote; Perspex Diffuse and G-Lux had none in a readable shop. 3M's site refuses scripts, and nobody says whether Lexan DLCW is still made. The table keeps its price band, since the pieces sold differ in size
- [x] Software: price, how it is paid for, and trial limits as separate facts, read again at each maker's page
- [x] Fuses: 11 photos. Statuses and prices for the pixel ICs, pixels, connectors, and fuses whose maker or distributor says so
- [x] Controllers' and adapters' buffer ICs: 55 looked up, 24 found

What no source says, so a gap here is final until something new turns up:

- **Pixel ICs and pixels without a status or price.** LCSC was searched for all 149 of them on 2026-12-30. Apart from SM16825E (price added), it has nothing. The rest have no maker page and no distributor that states whether they are still made.
- **Buffer ICs.** No photo, schematic, or statement names one for: aex2gis, alphapix-flex-with-expansion, aquax-wl1, athom-ls8p-dual, baldrick-dmx, deskontroller-lite-v3, digiled-strip-dmx-wav-sd-micro-player, dom-eth-804dm, elite-6d-exmu, falcon-f48v5, genius-pro-16-port, hinkspix-pro-v3, k16000s, led-player-dmx, madrix-nebula, pixlite-t16x-s-mk3, pixpoe, sonicx, sp105e, sp107e, sp110e, sp608e, sp611e, sp630e, sp801e, sp901e, meanwell-pdu, and rasppi-isolated-dmx. Unclear: sp530e has a 74HC245D that only a FAQ ties to the data line, and pocketscroller-v2 has one HCT541 for 36 lines. wemos-pwm-rgb-w has no pixel output.
- **Connectors' status (5%), diffusers' status (37%), and wire photos (0%).** Makers don't state the first two for most parts, and the wire entries describe a type of wire, not a product.

### 4. The designer can finish more designs

- [x] A sealed 5 V supply (Mean Well LPV-60-5 and LPV-100-5; 60 W is the most Mean Well seals at 5 V), and fuses with holders above 32 V (Littelfuse 58 V MINI in the FHM holders, Schurter SHT in the Bussmann S-8301-6 or Schurter FXP). An outdoor 5 V design and a 48 V design now fill every power slot with real parts
- [x] Supplies that run on only one kind of mains (LPV-150, LPVL-150) say so and rank behind those that run on both
- [x] Adapters without output counts or a host board: the ones still made that sit on a board are linked (the two Evil Genius shields, SparkFun's DMX shield, and the two ArtGateOne boards), and the boards they need were added (HUZZAH32, ESP32 Feather V2, Feather M4 Express, and SparkFun Thing Plus). What is left can't be: four amplifiers and receivers that take a data line, not a board; Plasma 2040, which is a controller by itself; a memory-card adapter; two eBay boards whose listings refuse to load; and discontinued boards
- [x] Boards that send pixels in software: output counts from the drivers' source (AVR 1, nRF52840 4, SAMD21 by its timer pins), and a pixel limit from the board's memory. What is left in ISSUES.md "Facts the designer has to call unknown" has no maker statement to cite

### 5. It stays true by itself

- [x] Read a year of the monthly report and list what a person did by hand: 14 dead links from 2026-07 to 2026-12 (archive copy and `dead_links`, still a person's call), moved links followed one by one (the report now lists them under MOVED), stale prices read again (`check-prices` does it), and links that refuse scripts looked at again and again (listed apart as BLOCKED)
- [x] The datasheet robot's pull request closed itself when one host was down: each run now starts from the mirrors the last unmerged run made
- [x] The monthly run reads prices again at their shops (`scripts/check-prices.ts`). On its first run, 2026-12-30: 283 of 379 confirmed, 19 LCSC prices rewritten, 8 corrected by hand, and 72 on pages with no readable price (Waytek (since fixed), Fisheries Supply, TI's single-piece prices, OSH Park, and Raspberry Pi's PDFs are most of them). Waytek's store data is read too since the same day: all 23 Waytek prices check out, after one that had gone up was corrected. Confirmed ones go in a pull request; changed ones are listed in the rolling issue

### 6. Speed and feel on a phone (done 2026-12-30)

Lighthouse mobile on the live site, 2026-12-30, is the measure: 95 to 100 on twelve pages, up from 63 to 88 on 2026-12-11, with 24 to 290 ms blocked. `/controllers`, the slowest, read 121 to 206 ms over five runs on a quiet machine (it was 2,600 to 3,000), and up to 384 ms while the machine was busy.

`bun run measure-speed` is for finding what to fix. It reads higher than Lighthouse, so compare its runs only with each other. It times the built site at phone size with the processor slowed four times and the network at slow 4G. Blocked time is the sum of every long task beyond 50 ms. Runs taken one after the other on the same machine, the lowest of three:

| Page                           | Blocked before | Blocked after |
| ------------------------------ | -------------: | ------------: |
| `/`                            |         383 ms |        284 ms |
| `/controllers`                 |        1073 ms |        669 ms |
| `/pixels`                      |         630 ms |        337 ms |
| `/pixel-ics`                   |         852 ms |        437 ms |
| `/controllers/quinled-dig-uno` |         400 ms |        366 ms |
| `/pixels/ws2812`               |         636 ms |        334 ms |
| `/protocols`                   |        1379 ms |        695 ms |
| `/designer`                    |         750 ms |        622 ms |
| `/system-overview`             |         304 ms |        304 ms |
| `/search?q=ws2812`             |         532 ms |        661 ms |

These are one session on a busy machine: `/protocols` read 383 ms in an earlier one, and `/controllers` 593 ms.

- [x] The page is laid out once: Inter no longer replaces the fallback font after the page is up (`font-display: optional`; it is preloaded, so it is nearly always there in time)
- [x] What is off screen on the first page is laid out when it is scrolled near (`data-first-page`, styles/layout.css). Off after the first page, on a reload, and with a #section, because going back to a place needs every size above it
- [x] The dates in a table's rows change to "3 days ago" in small steps (`useNow`), not all at once
- [x] Icons that every row repeats are drawn once per page (`SharedIcon`), and pills get their look from the stylesheet: the controllers page is a quarter smaller, with no clear change in blocked time
- [x] Whole numbers get their commas without the browser's number formatter, which took 60 ms to start (`formatNumber`)

Tried without effect: low priority for the scripts, and the stylesheet ahead of them (that one also breaks hydration). Most of what is left on small pages is the browser's first use of a font, which a page of one line has too.

## Decisions already made (don't re-ask)

- Push `master` without asking. Never force-push. New pages, infrastructure changes, spending, and anything posted outside this repo need Cameron's yes each time.
- No combined list of pixels and pixel ICs.
- `io.max_outputs` on a microboard counts the lines its chip's own hardware drives at once (ESP32 8, ESP32-S3 4, ESP32-C3 2). WLED reaches more on some chips by adding I2S, which goes in `max_outputs_notes`.
- A board that comes with a product is a `uses` link, and one the buyer has to supply is a `host` link (CONTRIBUTING.md, "Links between entries").
- The earlier decisions in [improvement-round-2026-12.md](improvement-round-2026-12.md), [data-freshness.md](data-freshness.md), [data-doubts.md](data-doubts.md), and [missing-parts.md](missing-parts.md) still hold.

## What was checked

One line per source: what it lists, the date, and what was left out and why. All 2026-12-30.

- **Boards.** Espressif's dev-kit pages, the Arduino store, Adafruit's product feed, Seeed's store and wiki, and wemos.cc. Added what people use for pixels; the makers' sensor, camera, and display boards were left out as off topic.
- **WLED controllers.** The WLED docs' controller list, quinled.info and its shop, gledopto.com and gledopto.eu's comparison page, athom.tech, sperll.com, domraem.com, and Pimoroni's product data. Added in the second round (2026-12-30): GLEDOPTO GL-C-008WL, 010WL, 012WL, 014WL, 015WL, 016WL-D, 310WL, Elite 1D2P-EXMU, GL-MC-001WL, GL-DR-010WL, and GL-DM-001W, and its signal amplifier GL-BS-001WL (level converters); DOM-ETH-802DM, 806DM, and 815DM, and DOM-WLE-306DM and SFQ; Athom LS11P-Dual, LS8P433, LS3P, LS3PS, and LS2812-C3. Left out: GLEDOPTO's 211WL and 611WL, which only dim plain strip, DOMRAEM's other DOM-WLE models, which repeat these with fewer features, and other Sperll models. Then the rest of the WLED list: cod.m WLED Controller, WLED LAN Controller, and WLED Range Extender (level converters); Zedfy WLED Controller; and LedBox V3. LichtBit's Art-Net node came from a CNX Software article. Left out: srg74's ESP32 universal controller, which Tindie marks discontinued. Sperll no longer lists SP511E, SP617E, and SP621E, and Pimoroni's Plasma Stick 2040 W is sold out.
- **Software.** GitHub projects by stars with a commit since 2025-06-01, for ws2812, neopixel, ws281x, apa102, sk6812, and ambilight. Left out: apa102-pi (one chip, one board), and Syncronorm's Depence, which runs fountains and stages and doesn't name pixels. A search found no pixel tool named Diffuse, and no standalone fppconnect; FPP Connect is a part of xLights.
- **Show controllers.** The stores of PixelController, Kulp Lights, Advatek, ENTTEC, HolidayCoro, Diamex, SMLIGHT, Baldrick, and Experience Lights, and xLights' `resources/controllers/*.xcontroller`. Added in the second round (2026-12-30): Kulp K2-Pi-Servo, K8-B-Scroller, OctoPlus, PocketScroller V3, and PocketScroller-16, all from the board manuals at kulplights.com/manuals; ENTTEC Pixelator Mini 70067; and Diamex LED-Player S3, F, F2, FE, and T, and MATRIX-Player. Then the smaller makers: Light-O-Rama Pixie4, Pixie8, Pixie16, and Aurora Core; Baldrick Scene, Input8, and DMX Pro; Hanson HE123 Mk2, HE123D, rPi-28D+, rPi-MFC, and Octoscrolla Mk2B; Scott Hanson's PB16v2 and BBB16v2; and RGB2Go Duo2Go. Left out: Baldrick Switchy, Input1, Audio, and Signals, and the PB 8 DMX, which have no pixel output; the PB_16 repository's Flex, Mini, and Expansion variants, which are the same circuit in another shape; RGB2Go Solo2Go, Tetra2Go, and Octa2Go, whose maker's shop answers scripts with "410 Gone" and which no readable store lists; YPS VIVID 8 and PowerDMX, which only xLights' file mentions; and Wasatch, whose shop asks for a browser check. Sold out: Falcon F48V4. No category fits receivers sold on their own (Falcon, Advatek, Kulp's KRX and SRx, Genius, and ENTTEC's PLink Injectors). hinkspix.com and mattosdesigns.com couldn't be read.
- **Pixels and pixel ICs.** WorldSemi's site map, Fuwei's product list, Opsco's products and downloads, Titan's single-line drivers, Genesis, UCS, Normand, and Sunmoon's 2023 guide, plus the chips named by WLED, FastLED, and NeoPixelBus. Added in the second round (2026-12-30): TM1814B, TM1923, LB1934A, and SK5705. Left out: TM1935 and TM1906, whose sheets describe bare dies that LED makers seal inside a lamp, and TM1990, which Titan lists with no color channels. No sheet anywhere: FL19038, which 20 controllers name (searched at LCSC and in English and Chinese). No sheet on the maker's site: WorldSemi's WS2816 driver chips (SOP8 and SOT23-8, on its WS2816 family page), SK6840, SK9815, and everything from Genesis and UCS that is missing here (such as UCS2903B, UCS8903B, and UCS512E and F). Not opened: eight Titan and thirteen Sunmoon parts. LC-tech has no working site.
- **Level converters, adapters, connectors, and decoders.** Adafruit's product API, and the stores of PixelController, Kulp Lights, QuinLED, Wired Watts, HolidayCoro, Experience Lights, and Electromage. Left out: SN74AHCT1G04, one inverter, which is no use alone for pixel data; Pimoroni's Yukon LED module, which works only in the Yukon robotics platform; and Seeed's COB LED driver, which switches or dims plain strip, not pixels. Added in the second round (2026-12-30): AM26C31, AM26C32, AM26LS31, SN65HVD75, SN74LVC1T45, SN74AHCT14, SN74AHCT541, SN74HCT541, 74HC541, Pixel2P10 (a pixel decoder for HUB75 panels), JST EH, ZH, GH, YL, and RCY, and QuinLED Diff-Solo, Diff-Adv (Sender-4 and both Receiver-Midpoints), and Data-Booster-Maxi. QuinLED Diff-Power is announced for 2026 but not on sale. Maker's page wouldn't load: Molex SL and Micro-Fit 3.0, and WAGO 243. Then the 3.5 mm and 3.81 mm COMBICON plugs, which many controllers use and which were linked to the 5.08 mm MSTB; entries that state a pitch now link the right one, and the rest still link MSTB with no stated pitch. M5Stack sells boards and strips of LEDs that are already here. SparkFun sells Inolux's IN-PI554FCH, which was added to the pixels. PJRC's adapter is already here. Not looked into, because no entry names them: other strip clips, HT3.96, KF2EDG, Amphenol LTW, and Higo; and Ideal, which only the WAGO 221 entry mentions.
- **Power supplies and fuses.** Mean Well's product and end-of-life lists, Bussmann catalog 1007 (June 2017), and Schurter's site. Added in the second round (2026-12-30): LPV-35-5, LPV-60-24, HLG-240H-24A, HLG-480H-48A, XLG-75-12-A, and ELG-150-12. The ELG-150-12 gives 84 W, not 120 W, on US outlets; `output.power_120v` records that, and the designer plans with it. The other ELG-150 models have the same kind of limit. Bolt-down fuses followed: MIDI, MEGA, and MRBF, each with a holder or block, so the designer has a fuse for feeds of 40 A and more. 10x38 mm is left out: those are 600 V fuses for solar and mains, with no use on a pixel rail. Littelfuse's and Blue Sea's sites refuse scripts; Waytek's store data (`/api/v1/catalogpages?path=/product/<slug>`, then `/api/v2/products/<id>`) has their sheets and prices.
- **Commercial systems.** The US stores of Govee, Nanoleaf, and Twinkly, and four makers of film lights (Astera, Aputure, Nanlite, and Quasar Science). Added in the second round (2026-12-30): Twinkly Permanent Lights, Curtain, Dots, and Strings HD; Nanoleaf Multicolor Lightstrip, Holiday String Lights, and PC Screen Mirror Lightstrip; Nanlite PavoTube II 30XR; and Astera Helios Tube. Left out: Philips Hue, whose own page says "you can't control each light individually"; Nanoleaf Outdoor String Lights, with no bulb count from the maker; Nanoleaf Rope Light and Twinkly Light Tree, sold out; and Twinkly Line and Flex, with no LED count from the maker. Govee's other kits (Curtain Lights Pro, Permanent Outdoor Lights 2 Pro and Prism) are left out because its store now asks for a browser check, and so do Twinkly's, Nanoleaf's, and Nanlite's product pages; their store data (`/products.json`) answers. Quasar Science's Rainbow 2 and Double Rainbow followed the same day. Year-round eave lights followed: JellyFish Lighting, EverLights ClickLights, Trimlight, and Oelo, whose makers all say each light is controlled separately. Gemstone is left out: its FAQ never says so.
- **Diffusers.** ACRYLITE, Wired4Signs, and Muzata. Left out for lack of a sheet with measured figures: Muzata, Klus, silicone neon, Chemcast, and TAP. LEE publishes the share of light each gel passes, now in its entry (7.6-85%), but gives none for the Zircon filters made for LEDs. Rosco's site answered with an error.

### Independent fact audit, 2027-01-01

Seventeen read-only passes re-read the entries against their own cited sources, and the designer's electrical logic from first principles. Each finding was opened again at its source before anything changed. Corrected: 194 entries across 14 categories, and the designer (see [designer.md](designer.md)).

A second round the same day read the other 101 software entries in full and compared 369 of 395 shop prices with the shops. Corrected: 34 software entries and 18 prices.

What it didn't settle, so the next pass can start here:

- **Shop prices.** Not compared, because the shop refuses scripts: the ten Ancor wires (Fisheries Supply), the seven Belden wires (Markertek), epix-flex-drive (Full Compass), raspberry-pi-2-model-b, raspberry-pi-zero-v1-2, orange-pi-lts, tc4427, attiny85, attiny10, and lichtbit-artnet-node, and everything from BTF-Lighting, ALLNET China, Tindie, eBay, AliExpress, the Light-O-Rama store, DMXking, Pimoroni, Vilros, SoundPro, and Wally's Lights. Advatek's page for pixlite-t8-s-mk3 no longer gives a US price ($1,150 here), and the coated versions of pixlite-a4-s-mk3, pixlite-e4-s-mk3, and pixlite-e16-s-mk3 show none. The confirmed prices keep their old `retrieved` dates, since their notes weren't re-read.
- **Controllers, figures with no source found:** netpixel-one, pixie, replay, netpixel-quad, both ProtoPixel controllers, pixlite-4-mk2-eco, pixlite-16-mk2-eco, and pixelbox (prices); m8-port-pixel (30 A, year); k4-pb (20 A); k16a-b (60 A); lightbox (6 A); luminaxa (1 A, connector); lightboard-mini (1,000 pixels); and pb-complete-controller (1,400 per output). Pages that wouldn't open or had no specs: fp48f, eth032f-pixel-breakout, sp102e, apd-2-500-12v-art, dom-eth-802dm, dom-wle-sfq, lichtbit-artnet-node, and flex-pixel-driver.
- **Pixels and pixel ICs:** bs0815, gs8202, 9pdot, dycoled-pb3, dycoled-pc5, and ge-color-effects-g35 (sources refused or rate-limited), the PL9823's threshold and PWM rate, and the scanned WS2812 V6 and V7 sheets.
- **Connectors and power:** ic5-ec5, ld16-20-28, m12, pigtails, and rj45 have ratings that no opened source confirms. Littelfuse's, Eaton's, and Blue Sea's sheets refuse scripts. Search summaries agree with the entries, with two doubts: the FHAC0001 holder (20 A here, 30 A in the 2022 brochure) and the FHM holders (58 V here, 32 V in older sheets).
- **Adapters:** esp-level-shifter, esp-pixnode-sdcard-adapter, and pixel-string-pihat-zero (pages gone), and the 10 A of wled-wemos-shield and ip67-controller-for-wled.
- **Software:** faith-chapel (its pages wouldn't open), and the chips visuino's library supports. Values no opened source confirms: the prices of arkaos and vvvv, Ebyte boards on bekonix, audio and video input on dylos, the Robe and Insta outputs of madrix-5, and protopixel-create's trial watermark and Art-Net input.
- **Systems and diffusers:** four Nanoleaf entries, festoonlight-q4, lightwalls, and the household materials.

## Open questions

Of the audit's leftover ideas ([site-audit.md](site-audit.md), "Ideas"), Cameron approved two on 2026-12-30: the "What's new" feed and "Suggest a correction" on each fact. The Excel export is a future goal, not needed now. Named shortlists: Cameron said "build it" on 2026-12-30, and they are built (`/shortlists`, and "Save" on entry pages, the compare tray, and the compare page). They stay in the browser's storage (`awesomeled_shortlists`), with no way to share or move one yet. A projects site (existing installations, with links to the parts used) is a new future goal, probably on its own subdomain. The export and the projects site are in [ROADMAP.md](../ROADMAP.md), "Future goals".

The datasheet mirror was full at 1024 MB. Cameron raised the repo variable `MIRROR_BUDGET_MB` to 1536 on 2026-12-30 ("We can grow in the future"). All 24 waiting sheets now have a copy (1231.4 MB stored, 80%). Another 21 have none because their hosts refuse or stall CI: Farnell, Eaton, Littelfuse, and Schurter. Raising it again needs a new yes.

## Findings and gotchas

- Text pulled out of a datasheet PDF can scramble its tables. FW1906's gave 3.0 V where the page prints 3.5 V. Look at the rendered page when the row reads oddly.
- Scanned sheets with no text layer, so not read for thresholds: APA106, PL9823, WS2815-RGBW, APA101, UCS2904 (second edition), WS2808 (first edition), WS2811 V1.52.
- Fuwei Electronics (fuweidianzi.cn, plain HTTP) publishes datasheets for its FW parts. ENTTEC's pixel-protocol pages, 404 on 2026-12-11, answer again.
- Browser tests: `rbuild` on the build host runs three e2e files in 2 minutes with 3 workers. `PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright-awesomeled` has to be set.
- `eslint --fix` used to rewrite words inside quotation marks and break `''` escapes. Fixed 2026-12-30, so a source's words now stay as written. Older quotes may still say "Wi-Fi" where the page says "WiFi".
- With the build host busy (load 57 on 24 threads), four tests in `e2e/table.test.ts` time out or fail. They pass alone with one worker, and in CI.
- On Windows, two iPhone tests in `e2e/mobile.test.ts` always fail, with or without a change (2026-12-30): the footer's About link, and the part picker. Playwright's WebKit there ignores the tap. Both pass in CI on Linux.
- LCSC's search is a POST to `wmsc.lcsc.com/ftps/wm/search/v3/global`. Exact hits are in `exactMatchResult`, not in `productSearchResultVO`.
- Titan's PDFs open only with a titanmec.com Referer, so a plain request makes them look dead.
- The local server for the built site used to serve `/Pixels` on Windows, where Cloudflare answers 404. It minds capitals now.

## Things not to do

- Don't write a value no source states, and don't copy a shop's figure where the maker's document has one.
- Don't repeat a search that is recorded as failed without a new source.
- Don't start more than two or three research agents at once.
