# Site audit: findings, 2026-12-11

## Top picks

1. **Every "Reviewed" date is the last deploy's time** (#1, high, S; fixed in `cbf5d9b7`): 605 of 605 sitemap `lastmod`s, every entry page, table, and export.
2. **Search treats spelling variants as different words** (#2, high, M; fixed in `6ffe46dd`): "artnet" 17 results, "art-net" 128; "12v" 26, "12 v" 287.
3. **Every page but the home page redirects to a trailing slash** (#3, high, M; fixed in `28be32b3`): canonical, sitemap, and all internal links point at URLs that 308.
4. **The designer's pixel picker does not know aliases** (#4, medium, S; fixed in `75c6a141`): "ws2812b" finds nothing there, though global search finds it.
5. **`/designer` scrolls sideways on phones** (#5, medium, S; fixed in `6bb02423`): one `white-space: nowrap` link, up to 98 px too wide.
6. **The last entry of each category links to `/<category>/undefined`** (#6, medium, S; fixed in `0e891577`): 12 broken links, one line of code.
7. **The home page has 14 invisible keyboard stops before the search box** (#7, medium, S; fixed in `a7418712`).
8. **Route data is served uncompressed and nothing is cached past 4 hours** (#8, medium, S; fixed in `4b23ad70`): `controllers.data` is 267 kB on the wire.
9. **Table thumbnails are six times larger than shown** (#9, medium, S; fixed in `18b6c601`): about 1 MB of images on the desktop controllers table.
10. **On a phone the table search box is 70 px wide and zooms the page when tapped** (#10, medium, S; fixed in `31ba1807` and `3ec071c7`).

## About this audit

- Scope: the live site at https://awesomeled.xyz and the code on `master`. Findings only; nothing was changed.
- Measured 2026-12-10 evening to 2026-12-11 early morning PST, mostly against the build of commit `b1fa6307` (597 pages). Findings #1, #3, and #6 were checked again after the `7ef24a23` deploy (611 pages) and still hold. File and line references are as of `ac3840f0`.
- Tools, all headless: Playwright 1.66 (Chromium and WebKit, iPhone SE and iPhone 15 sizes, Pixel 7), axe-core 4.14, Lighthouse 13, plain `fetch` for headers, and one polite pass over every sitemap URL.
- Lighthouse ran once per page on a busy machine, so blocking-time numbers are indications, not benchmarks. Layout, byte, and count figures are exact.
- Two phone findings could only be seen in headless WebKit and need a real iPhone before anyone acts on them (#45).
- Counts: 45 defects (3 high, 23 medium, 19 low), then ideas, listed apart.
- Each finding has a severity (how much it hurts a visitor or the project) and an effort (S: under an hour or two, M: about a day, L: several days). The order is value over effort.

## Defects, ranked

### 1. Every "Reviewed" date is the last deploy's time

- **Fixed:** `cbf5d9b7`, 2026-12-11. The build deepens a shallow clone itself and fails if it cannot; a committed entry with no reviewing commit fails the build too. No Cloudflare setting was needed. Proven on a Cloudflare branch preview before `master`.
- **Severity / effort:** high / S
- **Seen:** `/pixels/ws2851` shows "Reviewed 2026-12-11" (`dateTime="2026-12-11T10:49:43.000Z"`, the author time of head commit `7ef24a23`), but `database/pixels/ws2851.yaml` was last committed 2026-11-20 (`f8749eae`). The same wrong time is on every entry page, every table "Reviewed" cell ("today"), the compare page, the CSV and JSON exports, the home page ("last review today", and "Recently reviewed" is just the first entries by name), and all 605 `<lastmod>` values in `sitemap.xml`.
- **Cause:** the production build runs in a shallow clone, so `git log` in `getGitTimestamps()` (`app/lib/data.ts:192-226`) sees only the head commit, in which every file counts as added. The GitHub build job is shallow too (`.github/workflows/deploy.yml:92` and `:128` have no `fetch-depth: 0`; only the lint job does).
- **Why it matters:** the home page promises "a review date on every entry". It is the site's trust signal, and today it says everything was checked this morning.
- **Fix:** make the build unshallow itself (`git fetch --unshallow` when `git rev-parse --is-shallow-repository` is true), set `fetch-depth: 0` on the test and build jobs, and fail the build when history is still shallow instead of falling back to `new Date()` (`app/lib/data.ts:353`, `:388`). Any Cloudflare build setting is the owner's to change.

![Home page saying "last review today"](site-audit/home-last-review-today.webp)

![Phone cards, each "Reviewed today"](site-audit/cards-reviewed-today-phone.webp)

### 2. Search treats spelling variants as different words

- **Fixed:** `6ffe46dd`, 2026-12-25, with unit and e2e tests. The index and the query are read the same way (`app/lib/search-text.ts`), and the site search, the table search, and the designer's pickers share it. Exact spellings still rank first. Letters typed while the address was updating used to be lost on `/search` and in the tables; fixed in `8c01565d`.
- **Result counts at `/search`, before → after** (718 entries):
  - "artnet" 17 → 131, "art-net" 128 → 131, "art net" 132 → 131
  - "wifi" 6 → 51, "wi-fi" 48 → 51, "wi fi" 178 → 51
  - "e131" 2 → 104, "e1.31" 12 → 104, "sacn" 103 → 104
  - "12v" 30 → 50, "12 v" 370 → 50, "12-volt" 0 → 50, "5v" 40 → 71, "5 v" 472 → 71
  - "ws-2812" 14 → 161, "ws2812" 161 → 161, "ws 2812" 154 → 154, "ws2812b" 93 → 93
  - "rpi" 6 → 44, "raspberry pi" 40 → 40, "raspberrypi" 14 → 40, "raspberry-pi" 15 → 40
  - "wifi controller" 1 → 16, "wi-fi controller" 15 → 16, "esp-32" 8 → 51, "esp32" 51 → 51
  - "18 awg" 16 → 3, "18awg" 3 → 3. "1.5a" 1 → 0 and "1.2v" 2 → 0: the old results only held those characters inside another number.
- **Severity / effort:** high / M
- **Seen** at `/search?q=…` (result counts): "artnet" 17, "art-net" 128, "art net" 132. "wifi" 6, "wi-fi" 50. "e131" 2, "e1.31" 12, "sacn" 101. "12v" 26, "12 v" 287. "ws-2812" 14, "ws2812" 160. "rpi" 6, "raspberry pi" 40. "wifi controller" returns one result.
- **Why it matters:** people type these the way forums and vendors spell them, get a short list, and assume the database is thin.
- **Fix:** normalise both the index and the query the same way (case, hyphens, dots, and spaces between a number and its unit), and add a small synonym list (Art-Net, Wi-Fi, E1.31 and sACN, Raspberry Pi and RPi). The entries' `aliases` already work ("ws2812b" finds WS2812).

### 3. Every page but the home page redirects to a trailing slash

- **Fixed:** `28be32b3`, 2026-12-25, with browser tests of the built site. `buildEnd` flattens `x/index.html` to `x.html`, so Cloudflare Pages answers `/x` itself and sends old `/x/` links to it. Proven on a Cloudflare branch preview before `master`: category pages that are also folders, entries, page data, the 404 page, and `_redirects`. On the GitHub Pages backup, `/x` now answers directly too, but old `/x/` links get its 404 page: GitHub Pages does not redirect them.
- **Severity / effort:** high / M
- **Seen:** `GET /pixels` returns `308 Location: /pixels/`. So do `/search`, `/compare`, `/designer`, and every entry: 596 of 597 sitemap URLs redirect. The canonical tag, `og:url`, sitemap, JSON-LD, and every internal link use the form without the slash, so the canonical never equals the URL that is served. Lighthouse's `redirects` audit puts the cost at roughly 800 to 960 ms on throttled mobile and 250 to 360 ms on desktop for each hard navigation.
- **Why it matters:** every visit from a search result, a shared link, or a refresh pays for a redirect, and search engines are told the preferred URL is one that redirects.
- **Fix:** pick one form. Either flatten `x/index.html` to `x.html` in `buildEnd` (`react-router.config.ts`), which Cloudflare Pages serves at `/x` with no redirect, or switch canonical, sitemap, and links to the trailing-slash form. Check the 404 fallback and hydration on a preview deploy.

### 4. The designer's pixel picker does not know aliases

- **Fixed:** `75c6a141`, 2026-12-25, with an e2e test. All the designer's pickers match aliases and variant names, with the same rules as the site search.
- **Severity / effort:** medium / S
- **Seen:** on `/designer`, typing "ws2812b" in "Pick pixels" gives "No pixel types match “ws2812b”." Global search and the home page's own "WS2812B" chip find WS2812 through its alias.
- **Why it matters:** WS2812B is the most common name for the most common pixel, and this is the first step of the designer.
- **Fix:** match the pickers against `aliases` and `variants[].name`, the same way the search index does.

### 5. `/designer` scrolls sideways on phones

- **Fixed:** `6bb02423`, 2026-12-25; the phone overflow test now covers `/designer`.
- **Severity / effort:** medium / S
- **Seen:** the empty designer is wider than the screen in WebKit by 98 px at 320, 43 px at 375, and 25 px at 393 (Chromium: 39 px at 375). The offender is the intro link "New to pixel systems? See how the parts fit together." (402 px wide), from `.designer-intro a { white-space: nowrap }` at `app/styles/designer.css:108-110`. No other page type overflows at 320, 375, 393, 430, or 667×375.
- **Why it matters:** the whole page slides sideways on the owner's own kind of phone.
- **Fix:** drop the `nowrap`.

![Designer on a 375 px phone, link cut off](site-audit/designer-phone-overflow.webp)

### 6. The last entry of each category links to `/<category>/undefined`

- **Fixed:** `0e891577`, 2026-12-11, with an e2e test.
- **Severity / effort:** medium / S
- **Seen:** the crawl found 12 broken internal links, one per category, for example `/pixels/ws2851` links to `/pixels/undefined` (404). `app/routes/entry.tsx:410` builds `nextEntry` whenever `orderIndex >= 0`, so the last entry gets `{ id: undefined }`.
- **Why it matters:** pressing `j` or the "next" arrow on the last entry lands on a 404, and crawlers follow the link.
- **Fix:** guard the upper bound the way line 409 guards the lower one.

### 7. The home page has 14 invisible keyboard stops before the search box

- **Fixed:** `a7418712`, 2026-12-25, with an e2e test.
- **Severity / effort:** medium / S
- **Seen:** on `/` the category strip is hidden with `max-height: 0; opacity: 0; pointer-events: none` (`app/styles/layout.css:174-181`) but its 12 tabs and 2 scroll arrows stay focusable and stay in the accessibility tree. It takes 23 Tab presses to reach the hero search, 13 of them with nothing visibly focused. On every other page the strip's scroll arrows are hidden the same way (`app/components/layout/CategoryNav.tsx:86-100`) and are also still focusable.
- **Why it matters:** keyboard and screen-reader users start every visit in a run of invisible controls (WCAG 2.4.7 Focus Visible, 2.4.3 Focus Order).
- **Fix:** use `visibility: hidden` or `inert` on the hidden strip, and `tabIndex={-1}` or `visibility` on the hidden arrows.

### 8. Route data is served uncompressed and nothing is cached past 4 hours

- **Fixed:** `4b23ad70`, 2026-12-25, with browser tests of the built site. On production `controllers.data` went from 280,834 B to 81,842 B with Brotli, and `/assets/*` is `max-age=31536000, immutable`. Files whose names have no hash keep their old lifetimes: pages and page data are revalidated each time, and images, icons, and CSV files after the zone's 4 hours.
- **Severity / effort:** medium / S
- **Seen:** `.data` files (what a client-side navigation downloads) are served as `application/octet-stream` with no `content-encoding`: `controllers.data` 267,490 B, `pixel-ics.data` 130 kB, `pattern-drivers.data` 84 kB, `pixels.data` 82 kB. Brotli would make the first about 65 kB. Hashed `/assets/*`, fonts, and images get `cache-control: public, max-age=14400, must-revalidate`, not a long `immutable` lifetime. The repo has no `public/_headers`.
- **Why it matters:** clicking a category on a phone downloads four times more than it needs to, and returning visitors revalidate every asset after four hours.
- **Fix:** add `public/_headers` with `Cache-Control: public, max-age=31536000, immutable` for `/assets/*` and a compressible `Content-Type` for `/*.data`; confirm both on a preview deploy.

### 9. Table thumbnails are six times larger than shown

- **Fixed:** `18b6c601`, 2026-12-25, with unit and e2e tests. Desktop `/controllers` loads 102 thumbnails as before: 967,816 B of a 1,418,662 B page became 229,848 B of 678,751 B on production.
- **Severity / effort:** medium / S
- **Seen:** table rows show a 40×30 px thumbnail but load the 240 px wide "sm" file (4 to 19 kB each; `THUMB_SIZES` in `app/lib/images.ts`, made by `scripts/thumbs.ts`). With dense rows the browser's lazy-load margin pulls 107 of them on desktop `/controllers`: 974 kB of a 1,409 kB page.
- **Why it matters:** two thirds of the biggest page's weight is pixels nobody sees.
- **Fix:** add an 80 px size for table cells (with `srcset` for 2× screens).

### 10. On a phone the table search box is 70 px wide and zooms the page

- **Fixed:** `31ba1807` and `3ec071c7` (card view), 2026-12-25, with e2e tests. The search box has the first row to itself, and fields are 16 px and in Inter on phones and touch screens.
- **Severity / effort:** medium / S
- **Seen:** at 375 px in table view the search input shrinks to about 70 px, showing one letter of its placeholder, and the Share button wraps to its own row. The input's text is 14 px, so iOS Safari zooms the page on focus (every category page). `/protocols` has a 13 px range input and two 15 px selects; the designer has 13 px inputs. Text inputs also do not inherit Inter: `app/styles/base.css:154-155` sets `font-family: inherit` on `button` only, so WebKit draws the placeholders in a serif face.
- **Why it matters:** search is the main tool on a table of 134 rows, and on a phone it is the hardest control to use.
- **Fix:** `font: inherit` and `font-size: 16px` minimum on inputs and selects at phone widths; let the search box take the full first row.

![Phone table toolbar: one-letter search box](site-audit/table-toolbar-phone.webp)

### 11. Motion never stops, even when the visitor asked for less

- **Fixed:** 2026-12-26, with browser tests. With reduced motion the rainbow keeps its colors but stops turning, by itself or with the mouse, as soon as the setting changes; pages replace each other without a slide; and the signals running through the icons on `/system-overview`, the only other endless animation, hold still. The protocol figures already waited for the Play button.
- **Severity / effort:** medium / S
- **Seen:** the rainbow logo and headings are driven by a permanent `requestAnimationFrame` loop (`app/context/RainbowContext.tsx:103-128`, 60°/s) on every page, with no `prefers-reduced-motion` check. The view transitions in `app/styles/base.css:190-235` are not wrapped in a reduced-motion query either. Only six places in the app honour the setting.
- **Why it matters:** WCAG 2.2.2 (Pause, Stop, Hide) for anything that moves longer than five seconds; some people get ill from it. The loop also costs main-thread time on every page (see #26).
- **Fix:** freeze the hue and skip view transitions under `prefers-reduced-motion: reduce`.

### 12. The dev server has known file-read advisories, and nothing watches dependencies

- **Severity / effort:** medium / S for the patch bumps and Dependabot, L for the majors
- **Seen:** `bun audit` lists 173 advisories (2 critical, 76 high), mostly build-time. The one that matters here: Vite 7.3.1's dev-server file-read and `server.fs.deny` bypasses, fixed in 7.3.8; this project's dev server listens on the LAN. Also `yaml` below 2.8.3. There is no `.github/dependabot.yml`. Majors behind: React Router 7.13 → 8.5, Vite 7 → 8, TypeScript 5.9 → 7.0, ESLint 9 → 10, lucide-react 0.563 → 1.89, marked 17 → 18. `@playwright/test` is 1.58.1 against 1.66.0, the reason the test job is pinned to `ubuntu-24.04`. Workflow actions are behind too: `actions/checkout@v4` (latest v7), `upload-artifact@v4` (v7), `upload-pages-artifact@v3` (v5), `deploy-pages@v4` (v5), `configure-pages@v5` (v6).
- **Why it matters:** a LAN-reachable dev server that can be made to read files is the one real exposure; the rest is drift that gets harder the longer it waits.
- **Fix:** bump Vite and `yaml` within their majors now; add Dependabot (`package-ecosystem: bun`, plus `github-actions`); take the majors one at a time.
- **Fixed:** 2026-12-26. 165 known vulnerabilities down to 3 moderate ones in the linters, every major version taken except TypeScript 7 (typescript-eslint doesn't allow it yet), the workflow actions current, and Dependabot on for both.

### 13. The designer's controller list leads with boards that need another board

- **Fixed:** 2026-12-26, with unit and browser tests. In the default sort, everything that needs a host board comes after everything that works on its own (dev boards included), each group cheapest first; the other two sorts are unchanged.
- **Severity / effort:** medium / S
- **Seen:** for 300 WS2812 the controller picker's default sort, "Total price", starts with the 4x LED Mini Shield, OctoWS2811 Adaptor, Orange Pi DMX, and 6x LED Shield: add-on adapters that need a host board, some with no pixels-per-output limit recorded. The first standalone controller is fifth.
- **Why it matters:** a newcomer picking the top result gets half a controller. (ROADMAP's "Choose the host board" item covers the picker for the host, not this ordering.)
- **Fix:** rank standalone controllers first by default, or price adapters with their cheapest host.

![Controller picker: adapters first, native select](site-audit/designer-controller-picker.webp)

### 14. The filter drawer's finder matches field names only, and some names are garbled

- **Fixed:** 2026-12-26, with unit and browser tests. The finder matches the values a field can be filtered on as well as its name, with the search's spellings ("wifi" finds "Wi-Fi"): the field shows which values matched, opens by itself when there are only a few, and lists them first. The four labels are now "Compatible controllers", "Compatible adapters", "Pixel ICs via firmware", and "Mains powered"; a check of all 15 categories also renamed "Pixels max total" to "Max pixels in total" and "Current programmable" to "Programmable current", and a unit test now looks for broken identifiers in every label.
- **Severity / effort:** medium / S
- **Seen:** on `/controllers`, Filters → typing "ethernet" gives "No matching fields"; the value lives under "Interfaces". The field list also has labels that read like broken identifiers: "HardwareBy controllers" and "HardwareBy adapters" on `/pixels`; "PixelsVia" and "Ac" on `/controllers`.
- **Why it matters:** with 48 fields a visitor searches for the thing they want (Ethernet, RGBW), not for the column it is filed under.
- **Fix:** let the finder match option values and jump to the field that has them; give the four labels real names.

### 15. A saved filter silently changes what a clean link shows

- **Fixed:** 2026-12-26 (Cameron's call), with a browser test. A plain link never brings an old filter, sort, or search back. An entry opened from a filtered list shows that list's filters, and pressing them leads back to it, in the same tab and visit only. The chosen columns are still remembered.
- **Severity / effort:** medium / S (needs a decision)
- **Seen:** after visiting `/controllers?f=linked.pixels:SK9822`, opening plain `/controllers` later came up as "3 of 134" with the filter put back from `localStorage` (`app/lib/table-state.ts:84`, `DataTable.tsx:78-108`). It is by design (`plans/browse-ux.md`), but it never expires.
- **Why it matters:** someone who follows a link to "the controllers table" days later sees three rows and no hint why, and two people looking at the same URL see different tables.
- **Fix:** restore only within the browser session, or keep it and show a "Restored your last filters · Reset" notice.

### 16. The GitHub Pages backup has no CSS or JavaScript

- **Fixed:** 2026-12-25. CI builds that copy with `SITE_BASE=/awesomeled.xyz/`, and `bun run test:backup` fails if any page names an address outside the folder or one that doesn't exist. Links with and without a trailing slash both work there. The site is still built twice per CI run, but no longer in a job of its own (#21).
- **Severity / effort:** medium / S
- **Seen:** `https://cinderblock.github.io/list.awesomeled.xyz/` returns 200, but its HTML asks for `/assets/root-….css` and `/assets/manifest-….js` at the domain root, which is 404 there (the files are under `/list.awesomeled.xyz/assets/`).
- **Why it matters:** README calls this deploy the backup; if Cloudflare Pages were down, the backup would be an unstyled page with dead links.
- **Fix:** build that copy with the repo path as its base, or stop calling it a backup and drop the job.

### 17. Keyboard focus falls back to the page after Escape and after navigation

- **Fixed:** 2026-12-26, with browser tests. Following a link moves the focus to the new page's heading; closing the search palette gives it back to whatever opened it; Escape in a table's search box clears the box and stays there. Also found: the category strip's scroll arrows could take the focus and then fade out with it, so they left the Tab order.
- **Severity / effort:** medium / M
- **Seen:** focus lands on `<body>` after Escape in the table search (which also clears the query), after closing the search palette with Escape (it should return to the button that opened it), and after every client-side route change (the title updates, but nothing moves focus or announces the new page).
- **Why it matters:** keyboard users restart from the top of the page each time; screen-reader users are not told that the page changed.
- **Fix:** return focus to the trigger on close, and on route change move focus to the `h1` (or announce the title in a live region).

### 18. Entry pages squeeze facts into four narrow cards

- **Fixed:** `65cedcd7`, 2026-12-26, with unit and browser tests. Facts flow in columns that fill the page, a limit is one range with its unit, a note stands under the value it explains, long text takes the card's full width, and a label with a description explains itself when pressed.
- **Severity / effort:** medium / M
- **Seen** at 1280 px on `/controllers/falcon-f16v5`: four cards about 300 px wide (`app/styles/components.css:299`); "1024" wraps as "102" / "4" (`.detail-value { overflow-wrap: anywhere }` at `:346`); the Features text runs down a 130 px column as one comma-joined sentence, while the compare page shows the same field as a bullet list; "Voltage Min 5 Max 13" has no unit; "Active" appears twice. On `/pixels/ws2815`, "Supply voltage 5V" sits next to "LED voltage 12V" with the explanation in a separate notes row, and labels such as "Pixel size bits" and "Pixel rate max 33.3 kpx/s" go unexplained. (`plans/browse-ux.md` lists the number wrap and the double "Active" as known before that work; both are still live.)
- **Why it matters:** the entry page is where a search visitor lands, and its key numbers are the hardest thing on it to read.
- **Fix:** wrap numbers whole (`overflow-wrap: break-word` plus `white-space: nowrap` on numeric values), let long text fields span the card row as lists, and print the unit with every voltage.

![Entry page: narrow cards, "1024" split over two lines](site-audit/entry-narrow-cards.webp)

### 19. Printed pages include the toolbar and lose the table's right side

- **Fixed:** 2026-12-26, with browser tests. Tables print without controls, whole, with the column names on every sheet, the active filters, and dates instead of "15 days ago"; a list of cards prints as a table (17 fuses: one sheet instead of eight). Entries print upright in two columns, without buttons (Falcon F16V5: two sheets instead of four).
- **Severity / effort:** medium / M
- **Seen** with print media emulated: category pages hide the header but still print the search box, Filters, Columns, Dense, Cards, "Hide discontinued", "Share & export", and the compare checkboxes, and the table is cut off at the page's right edge. Entry pages print the Compare, "Use in the designer", and "Copy link" buttons and keep the four-card grid, so notes break mid-word ("Datas" / "heet"). The designer has its own print sheet (`plans/designer.md`) and was not re-checked.
- **Why it matters:** a parts table or a datasheet-like entry page is exactly what people print or save as PDF for a build.
- **Fix:** a print sheet for tables (hide controls, shrink type, wrap cells, landscape hint) and entries (hide actions, two columns).

![Category page as printed](site-audit/print-category.webp)

![Entry page as printed](site-audit/print-entry.webp)

### 20. Compare and the row shortcuts are out of reach of a keyboard or screen reader

- **Fixed:** 2026-12-26, with browser tests. `j` and `k` move the focus itself from name to name, and Enter or the down arrow goes from the search box to the first row; `x` picks the row, each pick is announced, and `c` opens the comparison from anywhere (the tray's button shows the key). The search palette announces its result count.
- **Severity / effort:** medium / M
- **Seen:** `/controllers` has 444 Tab stops. After ticking a compare checkbox, the tray's "Compare" button is 394 Tabs away, because the tray sits after the footer in the DOM. The `j`, `k`, and `x` row shortcuts only change how a row looks: focus stays on `<body>` and nothing (`aria-current`, selection) is exposed. The search palette does not announce its result count.
- **Why it matters:** compare is a headline feature, and it works only with a mouse or a finger.
- **Fix:** move focus to the tray (or announce it) when the first box is ticked and add a shortcut to open it; make the highlighted row a real roving focus.

### 21. CI takes 14 minutes, a third of it avoidable

- **Fixed:** `362eb8d9`, 2026-12-26. About 5 minutes instead of 14: one build, tested side by side (desktop in three parts, iPhone, the built site, the backup copy). The link check left the push workflow; the monthly sweep covers it.
- **Severity / effort:** medium / M
- **Seen** over the last 60 `deploy.yml` runs (2026-11-19 to 2026-12-11): successful runs take a median 13 m 59 s (9 m 24 s to 31 m 51 s). The site is built twice per run (test job 1 m 09 s, build job 1 m 29 s). The Playwright browser install is not cached: median 1 m 03 s, worst 18 m 51 s. The link check (2 m 03 s, `continue-on-error`) runs on every push. The e2e suite runs with one worker (5 m 56 s).
- **Why it matters:** the GitHub Pages copy and the green check arrive a quarter of an hour after a push, and one slow download doubles that.
- **Fix:** build once and share the artifact, cache `~/.cache/ms-playwright`, move the link check to a schedule, and try two workers.

### 22. Two e2e tests pass only on retry

- **Fixed:** `41981e50`, 2026-12-26. The tests wait for the page and for the address to settle instead of for a quiet network.
- **Severity / effort:** medium / M
- **Seen** in 6 sampled green runs: `e2e/table.test.ts:24` ("one click on a header sorts, the next reverses, the third clears") was flaky in 4, and `e2e/a11y.test.ts:76` ("Accessibility, light theme › /controllers") in 2. CI's two retries hide both.
- **Why it matters:** a test that fails two times in three stops telling you anything, and retries are part of #21's minutes.
- **Fix:** wait for `html[data-hydrated]` and the URL state to settle before clicking; run with `--repeat-each` locally to confirm.

### 23. The test suite never runs in WebKit

- **Fixed:** `3bf18281` and `362eb8d9`, 2026-12-26. The `iPhone` project runs `e2e/mobile.test.ts` in WebKit on every push.
- **Severity / effort:** medium / M
- **Seen:** `playwright.config.ts` has a Chromium project only. Every phone finding here (#5, #10, #45) is WebKit behaviour.
- **Why it matters:** the owner's phone, and every iPhone browser, is WebKit.
- **Fix:** add a WebKit iPhone project for a small smoke set (overflow check, table toolbar, designer flow).

### 24. Phone pages are very long

- **Fixed:** `80a6d9a5` and `2fcf16cd`, 2026-12-26, with browser tests. Phones get short cards (name, maker, a line of key facts, price, and whatever the list is sorted or filtered by), with a button for full ones: `/controllers` went from 40,369 px to about 15,500 px. The designer's part lists scroll by themselves under a pinned search box.
- **Severity / effort:** medium / M
- **Seen:** in card view a card is about 296 px tall, so `/controllers` is 40,534 px: roughly two cards per screen for 134 entries, each spending a row on "Reviewed today". The designer's pickers are inline lists 8,052 px (pixels) and 11,076 px (controllers) tall.
- **Why it matters:** scanning and comparing, the point of a database, turns into a long thumb scroll.
- **Fix:** a compact card (name, maker, two key facts, price on two lines), and a capped, scrollable picker list with its search box pinned.

### 25. A question that spans attributes or categories cannot be asked in one place

- **Fixed:** in part, `2e706462`, 2026-12-26, with unit and browser tests. Pixels and pixel ICs have a "Color type" (RGB, RGBW, or RGBCCT), and the site search knows voltages and yes/no features: "rgbw 12v backup" finds the WS2815 RGBW. One list of both categories was turned down (Cameron, 2026-12-26: pixels and pixel ICs don't belong together).
- **Severity / effort:** medium / L
- **Seen** for "a 12 V RGBW pixel with a backup line": global search gives 2 results for "12V RGBW" and none for "rgbw 12v backup". On `/pixels` the filters exist (Backup Line: Yes 12), but RGBW needs two ticks, "GRBW" and "RGBW", under Color Order, and `?q=RGBW&f=data.backup_line:yes` gives 0. Bare driver ICs of the same kind are a separate table (Pixel ICs), so the question has to be asked twice.
- **Why it matters:** this is the kind of question the site exists to answer; today it needs insider knowledge of how the data is filed.
- **Fix:** a derived "white channel" (or channel count) facet, and a way to see pixels and pixel ICs in one filtered list (see Ideas).

### 26. Pages are slow to become responsive

- **Fixed:** `9a1ea413`, 2026-12-26. On a 4× throttled phone `/controllers` spends 413 ms on styles while loading instead of 1,255 ms and blocks for 728 ms instead of 1,032 ms; an idle page uses about 7% of the processor instead of 43%; pages load 12 to 18 script files instead of 39 to 51. The home page does less work in all (about 790 ms instead of 1,375 ms) but in one longer task, so its blocking time rose from about 130 ms to 350 ms.
- **Severity / effort:** medium / L
- **Fixed:** 2026-12-30. Lighthouse mobile on the live site reads 95 to 100 on twelve pages, with 24 to 290 ms blocked. What changed is in [best-list.md](best-list.md), milestone 6.
- **Seen** (Lighthouse mobile, 4× CPU throttle, busy machine): total blocking time is about 1.0 s on the home page (417 DOM nodes), 2.6 to 3.0 s on `/controllers` (7,024 nodes, all 134 rows rendered), and 2.0 to 3.6 s on entry pages. Mobile performance scores run 63 to 88. In traces `RainbowText` and the rainbow loop cost about 450 ms. Every page loads 30 to 40 JS chunks (about 230 kB gzipped, many of them sub-kilobyte icon chunks) and one 149 kB stylesheet for all routes. LCP is good everywhere (1.1 to 2.5 s) and CLS is 0 except on `/search` (#29).
- **Why it matters:** on a mid-range phone, taps on filters and sort lag for the first seconds.
- **Fix:** drive the rainbow with a CSS animation instead of a React context, use `content-visibility: auto` (or virtual rows) for long tables, and group icon imports into one chunk.

### 27. The theme toggle does not set `color-scheme`

- **Fixed:** 2026-12-26, with browser tests: each theme sets its `color-scheme`, and paper is always light.
- **Severity / effort:** low / S
- **Seen:** `.dark` (`app/styles/base.css:79`) and `.light` set colours but not `color-scheme`; only the `prefers-color-scheme` block at `:102-123` does. With the site in dark and the OS in light, the default focus ring computes to `rgb(16, 16, 16)` on a dark page, and scrollbars and form controls follow the OS.
- **Fix:** `color-scheme: dark` on `.dark`, `light` on `.light`.

### 28. Exports: no BOM in the CSV, no licence in the zips

- **Fixed:** 2026-12-26, with unit and browser tests. Every CSV (static files, table and parts-list downloads, and the zip) starts with a byte-order mark; both zips carry `LICENSE` and a `README.txt`, and the templates stay out. The "Reviewed" dates came right with #1.
- **Severity / effort:** low / S
- **Seen:** `/controllers.csv` is UTF-8 with no byte-order mark, so Excel mis-decodes "µ", "°", and "–". `database.yaml.zip` (603 files) includes the `_example.yaml` templates and has no LICENSE or README inside, though the data is ODbL and the JSON export does carry `license` and `source`. The exports' "Reviewed" column carries #1's wrong dates.
- **Fix:** write a BOM, add `LICENSE` and a short `README` to both zips, and leave `_example.yaml` out.

### 29. `/search` with no results is a dead end, and the footer jumps

- **Fixed:** 2026-12-26, with unit and browser tests. A search without results offers shorter versions of itself that do find something (or the home page's examples), and the table's "Not on the list?" line. The results area always fills the window, so the footer no longer moves in view.
- **Severity / effort:** low / S
- **Seen:** "Nothing matches “zzzzqqq”." with nothing else; the "Not on the list?" link exists only in the table's empty state (`app/components/data/DataTable.tsx:837`). `/search` also has the site's only layout shift, CLS 0.169: the footer moves when results appear after the URL-state hold-back.
- **Fix:** add the contribute link and a few suggestions; reserve the results area's height.

### 30. Key facts are shown without labels, in search results and in Google

- **Fixed:** 2026-12-26, with unit tests. Every fact says what it is ("LED 5 V · logic 5 V · 8-bit color", "8 outputs · up to 680 pixels per output") in search results, page descriptions, and link previews; `app/lib/fact-wording.ts` holds the words, and a test fails when a new default column has none. Descriptions read "INK1002 is an addressable LED by Greeled Electronic: …" and name no maker for "Unknown" or "Generic".
- **Severity / effort:** low / S
- **Seen:** search result subtitles read "RGB · 12V · 5V", "3.6-5.5V · 5V · 8", "Channels 3 · 8 · 1.2kHz". Entry meta descriptions, which are what a search engine shows, read "SK6822: RGB, 5V, 5V, 8.", "PEX Pipe: XLPE, tube, 4, 2.", "TC2811 by Unknown: Channels 3".
- **Fix:** label each fact ("LED 12 V · logic 5 V · 8-bit") and write the description as a sentence; drop "by Unknown".

### 31. Structured data and titles are close but not eligible for much

- **Fixed:** `968aff38`, 2026-12-26, with unit tests. Offers point at the page their price came from and name the seller; availability is given only for discontinued, end-of-life, and limited parts, since the site doesn't know a shop's stock. Long titles drop the category, then the site name.
- **Severity / effort:** low / S
- **Seen:** `Product` JSON-LD is on 221 priced entries; its `offers.url` points back at this site and it has no `availability`. `og:type` is `website` on every page. 46 titles are longer than 60 characters (longest 86), and two descriptions exceed 160 (`/designer` 238, `/protocols` 183). Everything else is in order: unique titles and descriptions, canonical, one `h1`, Open Graph image, and breadcrumbs on all 597 pages.
- **Fix:** point `offers.url` at the vendor link and set `availability` from `status`; shorten the long titles.

### 32. Tooltips do not open on touch

- **Fixed:** 2026-12-26, with browser tests. A tap opens the tooltip of a badge or a price; links and buttons keep doing what they say. An entry's price in another currency is followed by its dollar equivalent.
- **Severity / effort:** low / M
- **Seen:** on phones the icon badges and the 31 price cells with a currency conversion show nothing on tap (a tap on a price follows the row link).
- **Why it matters:** converted prices and badge meanings are unreachable on a phone.
- **Fix:** open on tap (popover), or print the conversion on the entry page.

### 33. Several touch targets are under 24 px

- **Fixed:** 2026-12-26, with a browser test. 24 px each: the compare checkbox (in a label around it), the footer's links, source links and their "note", and the protocol lists' part links; citation numbers get it on touchscreens, where they reach away from each other. Table rows are as tall as before.
- **Severity / effort:** low / S
- **Seen:** table compare checkboxes 16×16 (about 19 px effective in cards); footer links 19.5 px tall with 3.5 px gaps; entry "note" toggles 38.8×15; entry source links 15 px tall; protocol citation superscripts 4.9×15; protocol member links 34.9×17.
- **Fix:** pad the hit areas to 24 px (WCAG 2.5.8).

### 34. 404 pages: case, aliases, and a duplicate landmark

- **Fixed:** `b0cf9bd0`, 2026-12-26, with unit and browser tests. `/Pixels` goes to `/pixels` and `/pixels/ws2812b` to the WS2812; the two lists on the 404 page have names of their own.
- **Severity / effort:** low / S
- **Seen:** `/Pixels` and `/pixels/WS2812` are 404 with weak suggestions; alias slugs such as `/pixels/ws2812b` have no page (the 404 does suggest WS2812). axe's only violation anywhere on the site is `landmark-unique` on the 404 page, in both themes.
- **Fix:** try the lower-cased path and alias slugs before showing the 404; name the two landmarks.

### 35. Unknown filter fields show up as a chip

- **Fixed:** 2026-12-26, with unit and browser tests. Filters and sorts on fields the table doesn't have are dropped; the rest of the link still applies.
- **Severity / effort:** low / S
- **Seen:** `/controllers?f=nope:zzz&sort=bogus` shows a chip reading "nope:" and "Clear filters" over all 134 rows.
- **Fix:** drop unknown fields when parsing the URL.

### 36. Compare marks a row "differs" where both sides look the same

- **Fixed:** 2026-12-20. The compare page shows what each value says next to its pill ("Ethernet 2"), and list order no longer counts as a difference.
- **Severity / effort:** low / S
- **Seen:** comparing Falcon F16V4 with F16V5, "Interfaces (differs)" shows identical pills; the difference is in port counts that the pills do not show.
- **Fix:** show the counts in the pills on the compare page.

### 37. Copy: a few inconsistent names

- **Fixed:** 2026-12-26. The system overview says "Art-Net" and "Wi-Fi"; README and CONTRIBUTING name Bun only and leave the dev address to the server, which prints it; README says "Cloudflare". About's two were already right. Contribute is in the header since 2026-12-26 (Cameron's yes), on windows wider than 860 px, and in the footer everywhere.
- **Severity / effort:** low / S
- **Seen:** `/system-overview` says "E1.31 / Artnet" and "WiFi" where the rest of the site says "Art-Net" and "Wi-Fi". About says "Google Sheets's" and "memory-less" (README: "Memoryless"). README says "CloudFlare", says Node 18 and npm work (CLAUDE.md says Bun only), and gives `http://localhost:5173` as the dev address. Contribute and the system overview are linked only from the footer.
- **Fix:** one pass over these strings; add Contribute to the header.

### 38. About names a domain that does not answer, and does not mention analytics

- **Severity / effort:** low / S (one is a question)
- **Seen:** About gives the list's name as `awesomeledlist.com`; that host reset the connection from here (one network, not conclusive). Every page loads Cloudflare Web Analytics (`static.cloudflareinsights.com/beacon.min.js` and `/cdn-cgi/rum`), the site's only third-party request, and no page says so.
- **Fix:** confirm whether `awesomeledlist.com` should redirect or be removed from the copy; add one sentence on analytics to About.
- **Partly fixed:** 2026-12-20, About has an Analytics section. `awesomeledlist.com` does answer, over plain HTTP only: OVH (registrar and DNS) forwards it to the old Google Sheet, and HTTPS resets. Registered 2020-10-22, expires 2027-10-22. Parked (Cameron, 2026-12-20): the contributor who holds it is keeping the forward for now; raise it again once the new site is finished.

### 39. Images have no width or height

- **Fixed:** 2026-12-26, with unit and browser tests. An entry's picture carries its real size (read from the original, scaled by the same rule as `scripts/thumbs.ts`); images in a box of fixed size carry the box's. Drawn as before.
- **Severity / effort:** low / S
- **Seen:** 372 `<img>` elements across the crawl lack `width` and `height` (Lighthouse `unsized-images` on home and entry pages). Measured CLS is still 0 because CSS boxes reserve the space, so this is insurance.
- **Fix:** emit the dimensions `scripts/thumbs.ts` already knows.

### 40. Native selects and checkboxes remain in two places

- **Fixed:** `80a6d9a5`, 2026-12-26, with browser tests. Three buttons sort the controllers, the protocol page's parts are found by typing, and the designer's checkboxes are the site's own. The tables' checkboxes (compare, column filters, column picker) are still native.
- **Severity / effort:** low / M
- **Seen:** the designer's controller sort is a native `<select>` with three options and its two toggles are native checkboxes; `/protocols` has two native `<select>`s with 127 options each.
- **Why it matters:** the owner's stated preference is no native selects for small sets; the rest of the site uses Radix controls.
- **Fix:** a segmented control for the sort, and the site's combobox for the protocol pickers.

### 41. The spell check always passes

- **Fixed:** `4ed14c6d`, 2026-12-26. The check reads the names in the database, rejects British spellings, and can fail the build.
- **Severity / effort:** low / M
- **Seen:** the step is `continue-on-error` and reports 6,189 issues in 617 files, so a real typo cannot be told from part numbers.
- **Fix:** a project dictionary generated from entry names and makers, then make the step blocking for prose files.

### 42. Leftovers in the repo

- **Fixed:** `4f3a9ec8`, 2026-12-26. `bun run start` serves the build, finished plans are in `plans/archive`, dead exports and three unused packages are gone, and pull requests get a template.
- **Severity / effort:** low / S
- **Seen:** `package.json`'s `start` script runs `react-router-serve ./build/server/index.js`, which does not exist on an `ssr: false` site. knip reports `@radix-ui/react-select` as unused, plus `scripts/cross-link-stats.ts`, `gen-icons.ts`, `icon-art.ts`, `png.ts`, `serve-build.ts`, 13 one-off `scripts/migrations/*`, and 92 unused exports (leads, not checked one by one). `TODO.md`, `PLAN.md`, and `OVERHAUL-PLAN.md` at the top level are stale; ROADMAP has replaced them. There is no pull-request template.
- **Fix:** delete or archive after a look at each.

### 43. `master` went red on formatting once this week

- **Fixed:** `4f3a9ec8`, 2026-12-26. `bun run check` runs everything CI's first job does, in under a minute. No hook: it would change the git settings of every clone.
- **Severity / effort:** low / S
- **Seen:** run 48720719175 (`ac3840f0`) failed "Check formatting" on `plans/link-rot-walkthrough.md`; the next push fixed it. Four runs are `action_required` because the datasheet-mirror bot's pull requests wait for approval.
- **Fix:** a pre-push hook that runs `format:check` on changed files.

### 44. No HSTS or Content-Security-Policy header

- **Fixed:** `7d67c268`, 2026-12-26: a content security policy, and HSTS for a year, for this host only (Cameron's yes, same day), both in `public/_headers`.
- **Severity / effort:** low / S
- **Seen:** responses carry `x-content-type-options: nosniff` and a `referrer-policy`, but no `strict-transport-security` and no CSP. The site has no forms or accounts, so exposure is small.
- **Fix:** a CSP can go in the same `_headers` file as #8; HSTS is a Cloudflare zone setting and the owner's call.

### 45. Two phone behaviours to confirm on a real iPhone

- **Fixed:** `3bf18281`, 2026-12-26, with browser tests in WebKit. Copying falls back to plain text where a browser refuses the rich kind, and a menu closes when the page around it is tapped.
- **Severity / effort:** low / S to check
- **Seen** in headless WebKit only: "Copy for a spreadsheet" and "Copy as Markdown" showed "Could not copy — your browser blocked it" while "Copy link" worked (the `ClipboardItem` path in `app/lib/download.ts:23-39`), and the Sort dropdown did not close on an outside tap. Headless WebKit is strict about clipboard permission, so either may be fine on a device.
- **Fix:** try both on an iPhone; if copying fails there, fall back to `writeText`.

## Ideas (not defects)

- **"What's new" feed** (built 2026-12-30, `/feed.xml`, one item a day)**:** an Atom feed or changelog page of added and re-reviewed entries, built from the same git history as #1. S to M.
- **Alias URLs:** `/pixels/ws2812b` redirecting to `/pixels/ws2812`, so the names people type in the address bar and paste in forums resolve. S.
- **Saved views with names:** "my shortlist" instead of the silent restore in #15. M.
- **Share sheet on phones:** `navigator.share` behind "Share & export". S.
- **XLSX export:** sidesteps the CSV encoding problem in #28 and keeps units as numbers. M.
- **"Suggest a correction" on each fact** (built 2026-12-30)**:** a prefilled issue link next to a field, since the review date is per entry. M.
- **Keyboard shortcut for compare:** `c` opens the tray (pairs with #20). S.
- **`security.txt`** and a short privacy note (pairs with #38). S.
- **Designer:** a "cheapest complete system" preset per pixel type, and remembering the last design locally. M.

## Checked and fine

- **Hostnames:** `list.awesomeled.xyz`, `www.awesomeled.xyz`, and `http://` all 301 to `https://awesomeled.xyz` with path and query kept.
- **Crawl:** all sitemap URLs return 200; no duplicate titles or descriptions; `robots.txt` and the sitemap are valid; Open Graph images are 1200×630 JPEGs of 28 to 56 kB.
- **Console:** no errors, page errors, or failed requests on 17 page types in Chromium, and none in WebKit.
- **404:** a real 404 status with `noindex` and useful suggestions for near misses.
- **Accessibility scans:** axe (WCAG A and AA plus best practice) over 18 page types in both themes at 1280 and 390 px, and the designer with a design and with pickers open: 0 violations apart from #34. Lighthouse accessibility, best practices, and SEO are 100 on every indexable page. Tables have captions, `aria-sort`, and named sort buttons; dialogs and popovers are named; the page can be zoomed.
- **Deep links:** filter, sort, and column links restore; typing in table search adds no history entries; Back removes a pill-click filter; entry pages keep the filter context and `j`/`k` follow the filtered order; a broken designer link degrades with a clear message.
- **Task "which controller drives SK9822 over Ethernet":** four steps from the SK9822 page ("60 controllers →", Filters, Interfaces, Ethernet) to 43 controllers.
- **Task "design a 300-pixel install":** completes in the designer with a power plan (74.3 W, 14.9 A, 4 injection points) and a priced parts list; downloads (CSV, SVG, PNG) and re-opening a design from its PNG or SVG work on a phone.
- **Phones:** no sideways overflow anywhere except #5; the filters drawer locks background scroll; the image viewer closes on a backdrop tap.
- **Exports:** per-category CSV and JSON, both zips, and the filtered in-page export all download with sensible names.
- **Repo checks at `ac3840f0`:** validate (609 files), lint, typecheck, and 438 unit tests pass.

## Lighthouse numbers

Before the work of 2026-12-30. Since then: home 100 / 81 ms blocked, controllers 97 / 132 ms, pixels 99 / 110 ms, WS2812 98 / 24 ms, protocols 100 / 54 ms, designer 96 / 185 ms, system overview 100 / 49 ms.

Mobile (performance score / LCP / total blocking time / CLS), one run each:

- Home: 77 / 1.1 s / 1,073 ms / 0
- Controllers: 68 / 1.8 s / 3,029 ms / 0 (second run 63 / 2.5 s / 2,602 ms)
- Pixels: 72 / 1.5 s / 1,971 ms / 0
- Level converters: 71 / 1.4 s / 2,020 ms / 0
- Entry with image (QuinLED Dig-Uno): 70 / 2.3 s / 2,113 ms / 0
- Entry without image (WS2812): 65 / 2.3 s / 3,574 ms / 0 (second run 69 / 2.3 s / 2,063 ms)
- Protocols: 69 / 2.1 s / 1,734 ms / 0
- Designer: 71 / 1.4 s / 1,838 ms / 0
- System overview: 67 / 1.1 s / 3,226 ms / 0
- About: 87 / 1.2 s / 513 ms / 0
- Contribute: 88 / 1.3 s / 473 ms / 0
- Search: 71 / 1.1 s / 959 ms / 0.169
- Compare: 75 / 1.1 s / 1,354 ms / 0

Desktop (performance score / LCP / total blocking time):

- Home: 74 / 0.3 s / 694 ms
- Controllers: 75 / 0.7 s / 542 ms
- Pixels: 75 / 0.7 s / 552 ms
- Entry with image: 68 / 0.7 s / 942 ms
- Designer: 68 / 0.4 s / 973 ms
- Protocols: 99 / 0.6 s / 81 ms

## Already recorded elsewhere

- Designer host-board picker, and power supplies, fuses, and wire as categories: ROADMAP "In flight" and `plans/improvement-round-2026-12.md`.
- Missing prices, images, and cross-links: ROADMAP "Data backlog".
- Real-device tilt test for the rainbow: ROADMAP "Decisions parked".
- Data doubts and designer facts that depend on unrecorded data: ISSUES.md.
- The two Playwright failures on 2026-11-20 (Linux font metrics): `plans/browse-ux.md`.
- `check-deploy.ts` needing `.env.local`: `plans/improvement-round-2026-12.md`.
