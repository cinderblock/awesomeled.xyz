# Link-rot walkthrough (issue #2, report refreshed 2026-12-04)

Report: ok 2358 | dead 2 | check 131 | back 2; prices 293 dated, 2 stale, 40 undated.
CI run: https://github.com/cinderblock/list.awesomeled.xyz/actions/runs/47283449155

## Done

- Dead (2): fastled-esp8266-web-server source URL moved under `esp8266-fastled-webserver/` (fixed, configs re-read); hls got a `dead_links` entry for the `www` host.
- Stale prices (2): lightwalls (starter kit page 404, gone from store) and protopixel-create (pricing page redirects, no public price); last published prices kept. The date bump in f262db4b was wrong (CONTRIBUTING: bump `retrieved` only when the price is re-confirmed) and showed 2020 prices as current; 90042580 restored the 2020 dates, so both show as stale again (kept on purpose, see Decisions).
- Review (2026-12-22): dead and back fixes hold. The CHECK buckets came from curl only: counts are approximate, bucket A was not checked in a browser; newstar-ledstrip's 500s came from probing it in parallel (all 14 pages load one at a time). The connectors thread is splitting mt30-60 and xt60-90, which moves the flyingtech link in bucket B.
- Back (2): both false alarms, `dead_links` entries stay. solderlab.de still serves a placeholder ("test"); Amazon returns 404 to a browser UA (the checker's UA gets a soft 200).

## Check (131 reports, 117 unique URLs): proposed buckets

- A. Bot-walled, 403 to scripts, fine in a browser (about 75): raspberrypi.com, digikey, ebay, jst, microchip, tindie, phoenixcontact, waveshare, 3m, te.com, tme, alldatasheet, newstar-ledstrip (500 from here), etc.
- B. Moved or removed (3): flyingtech.co.uk, electronicspecifier.com (new paths); idealsealants.com article redirects to the homepage.
- C. Flaky from CI, answers now (about 25): orangepi-dmx.org, rocketlife.com, yarilo.pro, farnell/mouser PDFs, wallyslights, btf-lighting, edisonreport, mattmillman, reddit, cnx-software.
- D. Unconfirmed, needs a real browser (about 12 hosts): lightfactory.net, pharoscontrols.com, tmb.com/ims, ultralightsound.co.uk, ledlightinghut.com, raytac.com, datasheetspdf.com, edn.com, molex.com, analog.com, lightkraken.net (502), linux-sunxi.org (521).

## Decisions (Cameron, 2026-12-23)

- A: 403s from known script-refusing sites get their own BLOCKED section (`BLOCKING_DOMAINS` in `scripts/check-links.ts`), folded away in the issue. Not counted as ok.
- ProtoPixel Create keeps its 2020 price of €149/month.
- Light Walls keeps the starter kit example ("leaning towards keeping it").
- Push master without asking (2026-12-10).

## Results (2026-12-23)

- B: mt60 and harting-han-lectriflex follow the moved URLs; neutral-cure-silicone got a `dead_links` entry with a 2021 capture.
- C: left alone.
- D, in Chrome. Fine: lightfactory.net, pharoscontrols.com, tmb.com, ultralightsound.co.uk, ledlightinghut.com, edn.com, molex.com, analog.com. Still down: lightkraken.net (502, also on 2026-11-18; no Wayback copy), linux-sunxi.org (521; the three entries already carry a Wayback copy). datasheetspdf.com does not resolve (its DNSSEC is broken); it is only a second source for SM16711, which has a mirror. raytac.com returned an empty page.
- Still behind a bot check in Chrome too: digikey, tindie, ebay, flyingtech, rs-online.
- Not a frequency problem: the sweep is monthly, one request per second per site, and sites with a single link refuse it too.

## Next

- The 2027-01-03 run is the first with the BLOCKED section.
