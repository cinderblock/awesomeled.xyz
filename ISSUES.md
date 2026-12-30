# Issues

What is wrong or missing and not yet fixed, found while working on something else. Each entry says what was seen, how to see it again, and why it matters. Claim an entry (`in progress — <thread or branch>`) before working on it, and delete it once it is fixed: git keeps the history. Entries closed before 2026-12-30 are in this file's history, with their evidence in [plans/](plans/).

## The datasheet robot's pull request closes when one host is down

The "Mirror datasheets to R2" workflow rebuilds `ci/mirror-datasheets` from master on every run, so its pull request holds only what that run could download. On 2026-12-25 6:56 PM PST (2026-12-26 02:56Z) led-stuebchen.de timed out, nothing else was new, and PR #6, with three finished mirrors, was closed along with its branch. The files stay in R2.

To reproduce: leave the robot's pull request open, and push a database change while one of its hosts is down. It matters because an unmerged pull request can disappear, and each push downloads everything in it again.

## Pattern drivers' prices are free text

`pricing.price` holds "Expensive", "39/week +", "330+", and "Free - $399" beside plain numbers and "€53"; `pricing.demo.available` mixes booleans with "Free", "Open Source", "Watermarked demo", and "€15 Donation requested"; `pricing.license_type` is a sentence on several rows. To see it: `grep -rhE "^    available:|^  license_type:|^  price:" database/pattern-drivers | sort | uniq -c`.

It matters because "is it free?" and "do I pay once or every month?" are what people filter software on, and the table can't answer. Suggested shape: a kind of demo (free, trial, limited, or none) with its limits as text, a license type from a fixed list with the detail in notes, and prices only in the tiers.

## Makers' figures that don't fit a running chip

Some datasheets print an idle ("static") current of zero or about 1 µA, which no driver IC with a running oscillator draws: HD107S, HD108, NS107S, and NS108 (0), LC8822 (0.5 µA), GE1603 (1 µA), and the WS2813B-V6 (1 µA at most). The list leaves the field out for these, or keeps an older sheet's figure, so the designer reports their idle power as unknown. Wanted: a bench measurement of each, which goes under `measurements`. SK6851's sheet prints 40 mA idle and an input threshold (6.3 V) above its own 4.2 V supply, so neither is recorded.

## GS8208's PWM frequency has two answers

The linked V0.7 datasheet says 8 kHz, which the entries keep. The maker's 2022 product table is reported to say 6 kHz (<https://web.archive.org/web/20220129043646/http://genesis-systech.com/page259>). The Wayback Machine refused the page on 2026-12-30, so it hasn't been re-read. If the table does say 6 kHz, that goes in `pwm_frequency_notes`.

## Facts the designer has to call unknown

Where the designer says "verify" because the list is silent. Filling one makes its checks sharper with no code change.

- **`outputs.driver.buffered` on controllers.** No maker's statement was found for these (searched 2026-12-11: product pages, manuals, datasheets, schematics, and the Wayback Machine): alphapix-flex-with-expansion, hinkspix-pro-v3, deskontroller-lite-v3-32, -96, and -192, digiled-strip-dmx-wav-sd-micro-player, dmx-to-led-strip, k16000s, led-player-dmx, led-player-s, madrix-nebula, pixie, pixpoe, sp102e, sp105e, sp107e, sp108e, sp608e, sp801e, t1000s, wb1616, and uli-led-control.
- **`inputs.protocols` on controllers.** Still missing on pixelblaze-v3, pixblasters-ms1, blink-tape-controller, sp108e, the two ProtoPixel controllers, thunderpack-wearable, luminaxa, eth032f-pixel-breakout, and pixpoe, each with its reason in [plans/data-doubts.md](plans/data-doubts.md), question 8.
- **Adapters without an output count or a host board.** The designer offers an adapter only when it has both.
- **`electrical.wattage` on ws2815-rgbw and ws2851.** Without it the designer budgets them as parallel channels, which is two to three times too high if their colors are wired in series.
- **A fuse block above 32 V.** Only Littelfuse's low-profile MINI series and the FHM holders are rated for a 48 V rail.

## Products the list names but doesn't have

- Falcon F48V4, between the F48 and the F48V5. Sold out in the maker's store on 2026-12-30.

## WorldSemi and Opsco have newer datasheets than the ones linked

Seen 2026-12-30 on <https://www.world-semi.com/> and <https://www.opscoled.com/en/download.html>: WS2818B V2.3 (V1.5 is linked), newer revisions for WS2812, WS2813, and WS2815, and December 2026 sheets for SK6805, SK6812, SK6813, SK6818, and SK9822, some with new package variants. WS2813E is missing as a variant of WS2813. The WS2811F, an alias of WS2811, has its own sheet with 40 V outputs. WS2816 and WS2816A have left WorldSemi's product pages. It matters because a field follows the maker's current sheet.

## Output counts mean two things on boards that send pixels in software

`io.max_outputs` counts the lines a chip's own hardware drives at once. The 8-bit AVR boards have no such hardware, and their entries disagree: 1 on the Arduino Micro and Teensy++ 2.0, 54 (every pin) on the Mega 2560, 6 on the ATtiny85, and nothing on the Uno Rev3 and Nano. The nRF52840 Feather's 21 is every pin too. To see it: `grep -n max_outputs database/microboards/*.yaml`. It matters because the designer offers a board by this count, so it leaves out the Uno and thinks the Mega runs 54 lines at once.

## Product links that now lead somewhere else

- `diffusive-materials/rosco-diffusion`: the product page redirects to Rosco's myColor app
- `diffusive-materials/lumieo-2`: the product page redirects to ALP's list of specialty sheet and film

Seen 2026-12-30. Each needs the maker's current page, or a status if the product is gone.

## Fields the power-parts research wanted and the schemas lack

Not added, because each needs a second example first: `output.mode` (constant voltage or constant current), detail in `protections` such as hiccup or latch-off, `input.dc_voltage`, notes beside `full_load_temperature` and `output.ripple`, `wiring.lead_gauges[]` for holders sold with several lead sizes, `features.sealed`, `insulation.jacket_material`, `electrical.ampacity_ambient`, and `variants[]` for color and spool-length order codes.
