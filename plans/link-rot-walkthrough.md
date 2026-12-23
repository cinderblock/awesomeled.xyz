# Link-rot walkthrough (issue #2, report refreshed 2026-12-04)

Report: ok 2358 | dead 2 | check 131 | back 2; prices 293 dated, 2 stale, 40 undated.
CI run: https://github.com/cinderblock/list.awesomeled.xyz/actions/runs/47283449155

## Done

- Dead (2): fastled-esp8266-web-server source URL moved under `esp8266-fastled-webserver/` (fixed, configs re-read); hls got a `dead_links` entry for the `www` host.
- Stale prices (2): lightwalls (starter kit page 404, gone from store) and protopixel-create (pricing page redirects, no public price); last published prices kept. The date bump in f262db4b was wrong (CONTRIBUTING: bump `retrieved` only when the price is re-confirmed) and showed 2020 prices as current; 90042580 restored the 2020 dates, so both show as stale again until question 6 is settled.
- Review (2026-12-22): dead and back fixes hold. The CHECK buckets came from curl only: counts are approximate, bucket A was not checked in a browser, and newstar-ledstrip's 500 is a server error, not bot-walling. The connectors thread is splitting mt30-60 and xt60-90, which moves the flyingtech link in bucket B.
- Back (2): both false alarms, `dead_links` entries stay. solderlab.de still serves a placeholder ("test"); Amazon returns 404 to a browser UA (the checker's UA gets a soft 200).

## Check (131 reports, 117 unique URLs): proposed buckets

- A. Bot-walled, 403 to scripts, fine in a browser (about 75): raspberrypi.com, digikey, ebay, jst, microchip, tindie, phoenixcontact, waveshare, 3m, te.com, tme, alldatasheet, newstar-ledstrip (500 from here), etc.
- B. Moved or removed (3): flyingtech.co.uk, electronicspecifier.com (new paths); idealsealants.com article redirects to the homepage.
- C. Flaky from CI, answers now (about 25): orangepi-dmx.org, rocketlife.com, yarilo.pro, farnell/mouser PDFs, wallyslights, btf-lighting, edisonreport, mattmillman, reddit, cnx-software.
- D. Unconfirmed, needs a real browser (about 12 hosts): lightfactory.net, pharoscontrols.com, tmb.com/ims, ultralightsound.co.uk, ledlightinghut.com, raytac.com, datasheetspdf.com, edn.com, molex.com, analog.com, lightkraken.net (502), linux-sunxi.org (521).

## Open questions

1. A: leave, or teach `scripts/check-links.ts` to treat 403 from known bot-walled hosts as ok? (recommend: teach it)
2. B: update the two moved URLs and add `dead_links` for idealsealants? (recommend: yes)
3. C: leave? (recommend: yes)
4. D: let me verify in Chrome and report? (recommend: yes)
5. ~~Push to origin?~~ Cameron (2026-12-10): push master without asking, now in CLAUDE.md. Pushed as `ac3840f0`.
6. Archived prices on active entries (protopixel-create, lightwalls starter kit): set ProtoPixel's price to `contact` with the 2020 figure in the notes, and drop the Light Walls kit example? (recommend: yes)
