# Issues

What is wrong or missing and not yet fixed, found while working on something else. Each entry says what was seen, how to see it again, and why it matters. Claim an entry (`in progress — <thread or branch>`) before working on it, and delete it once it is fixed: git keeps the history. Entries closed before 2026-12-30 are in this file's history, with their evidence in [plans/](plans/).

## Makers' figures that don't fit a running chip

Some datasheets print an idle ("static") current of zero or about 1 µA, which no driver IC with a running oscillator draws: HD107S, HD108, NS107S, and NS108 (0), LC8822 (0.5 µA), GE1603 (1 µA), and the WS2813B-V6 (1 µA at most). The list leaves the field out for these, or keeps an older sheet's figure, so the designer reports their idle power as unknown. Wanted: a bench measurement of each, which goes under `measurements`. SK6851's sheet prints 40 mA idle and an input threshold (6.3 V) above its own 4.2 V supply, so neither is recorded.

## GS8208's PWM frequency has two answers

The linked V0.7 datasheet says 8 kHz, which the entries keep. The maker's 2022 product table is reported to say 6 kHz (<https://web.archive.org/web/20220129043646/http://genesis-systech.com/page259>). The Wayback Machine refused the page on 2026-12-30, so it hasn't been re-read. If the table does say 6 kHz, that goes in `pwm_frequency_notes`.

## Facts the designer has to call unknown

Where the designer says "verify" because the list is silent. Filling one makes its checks sharper with no code change.

- **`outputs.driver.buffered` on controllers.** No maker's statement was found for these (searched 2026-12-11: product pages, manuals, datasheets, schematics, and the Wayback Machine): alphapix-flex-with-expansion, hinkspix-pro-v3, deskontroller-lite-v3-32, -96, and -192, digiled-strip-dmx-wav-sd-micro-player, dmx-to-led-strip, k16000s, led-player-dmx, led-player-s, madrix-nebula, pixie, pixpoe, sp102e, sp105e, sp107e, sp108e, sp608e, sp801e, t1000s, wb1616, and uli-led-control.
- **`inputs.protocols` on controllers.** Still missing on pixelblaze-v3, pixblasters-ms1, blink-tape-controller, sp108e, the two ProtoPixel controllers, thunderpack-wearable, luminaxa, eth032f-pixel-breakout, and pixpoe, each with its reason in [plans/data-doubts.md](plans/data-doubts.md), question 8.
- **`electrical.wattage` on ws2815-rgbw and ws2851.** Without it the designer budgets them as parallel channels, which is two to three times too high if their colors are wired in series.

## The designer doesn't count the voltage a strip loses in its own copper

It counts the drop in the feed wire only, and the power panel's footnote says so. Seen 2027-01-01 with `/designer?p=ws2812&x=1&n=300&c=&b=25`: 3.7 A goes in at one end of a 5 m strip (60 pixels per meter), and nothing warns about it. At 0.12 to 0.2 Ω per meter for both rails together, such a strip loses 1.1 to 1.9 V on the way. The far end then sits under 4 V, where blue and green dim first and white turns orange. It matters most for designs dimmed enough to need one feed. Counting it takes the strip's pixels per meter, which the designer doesn't ask for.

## SK6813-HV: series or parallel dice

The designer budgets 324 mW per pixel at 12 V (three channels of 9 mA); the maker's sheet says 200 mW. That fits neither three parallel channels (324 mW) nor one series string (108 mW). See `/designer?p=sk6813-hv&x=1&n=100&c=`. The higher figure is the safe side, but it may ask for 1.6 times the supplies and fuses needed. Wanted: the maker's circuit diagram, or a measurement of one pixel at full white.

## Products the list names but doesn't have

- Falcon F48V4, between the F48 and the F48V5. Sold out in the maker's store on 2026-12-30.

## Fields the power-parts research wanted and the schemas lack

Not added, because each needs a second example first: `output.mode` (constant voltage or constant current), detail in `protections` such as hiccup or latch-off, `input.dc_voltage`, notes beside `full_load_temperature` and `output.ripple`, `wiring.lead_gauges[]` for holders sold with several lead sizes, `features.sealed`, `insulation.jacket_material`, `electrical.ampacity_ambient`, and `variants[]` for color and spool-length order codes.
