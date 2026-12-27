# Improvement round, December 2026 (coordination)

## Goal

Cameron (2026-12-10): "can we keep improving the site? I've got tokens to
burn!" This thread coordinates the streams he picked; each keeps its own plan.

## Decisions already made (don't re-ask)

- Push `master` without asking (2026-12-10; in CLAUDE.md). Force-pushes still need a yes.
- Streams approved 2026-12-10: fix logged data doubts, add missing parts, designer upgrades (host-board picker; power supplies, fuses and wire as categories), a fresh site audit (findings only; Cameron picks), datasheet editions.
- Pixel protocols: Cameron wants the five questions walked through before deciding (see [pixel-protocols.md](pixel-protocols.md)).

## Streams

Each runs in its own worktree, rebases onto `origin/master` and pushes
fast-forward.

- [x] Data doubts: [data-doubts.md](data-doubts.md) (44 sourced fixes, `b1fa6307..49b46e2f`); nine owner questions there, relayed 2026-12-11
- [x] Missing parts: [missing-parts.md](missing-parts.md) (64 new entries, aliases on 22; unresolved names 191 → 81); five owner questions there, relayed 2026-12-11
- [x] Designer upgrades: [designer.md](designer.md) (host-board picker `fa66d544`; power supplies 35, fuses 17, wire 20 entries; the designer picks and prices them, `a95b6912..a9ca4393`)
- [x] Gemini 4 Neon copy review of the designer power parts, the three categories, and the datasheet links: done 2026-12-25, applied as one commit
- [x] Datasheet editions: [assets.md](assets.md) (`9b185708..f27be515`; 323 of 352 datasheets with a language, 64 entries with 99 editions); four owner questions there (4–7), relayed 2026-12-11
- [x] Site audit: [site-audit.md](site-audit.md) (`47bbf278`; 45 defects, plus ideas). Cameron picks what to fix; #1 (wrong "Reviewed" dates in production) and #6 (`/undefined` links) fixed and verified on production (`cbf5d9b7`, `0e891577`); #36 fixed, #12 (Vite) and #38 partly fixed by later threads, 2026-12-20 to 12-22
- [x] Pixel protocols: walkthrough sent 2026-12-10, approved and migrated 2026-12-25 (stage 2 below)

## Next round (Cameron, 2026-12-25: "all recommended")

One stage at a time, in this order: five at once used up the weekly limit on 2026-12-10.

1. [x] Audit quick wins, live 2026-12-25 (`6bb02423..5b336fac`): #2 search spellings, #3 trailing-slash redirects, #4 designer aliases, #5 designer overflow, #7 invisible keyboard stops, #8 compression and caching, #9 thumbnail size, #10 phone table search ([site-audit.md](site-audit.md))
2. [x] Pixel-protocols migration, live 2026-12-25 (`07a29f7a..a3b30448`; 56 protocols, 182 of 193 parts name one, 89 correction commits; Gemini copy review applied, with seven frame descriptions corrected against their sources), all five recommendations ([pixel-protocols.md](pixel-protocols.md)), with the ~80 corrections
3. [x] Stream follow-ups, live 2026-12-25; Gemini copy review applied, with power drawn in its own color on the diagram: data doubts 1–9 ([data-doubts.md](data-doubts.md)), missing parts ([missing-parts.md](missing-parts.md)), datasheet editions 4–7 ([assets.md](assets.md)), and supplies, fuses, and wire on the System overview diagram ([designer.md](designer.md))
       Pushed 2026-12-25 (`076ab0b6..21c82c61`, CI green). The bot's 115 datasheet copies (PR #7) checked by hash, source, and part, and merged as `c90e4c32`; of the 21 editions it could not fetch, PRs #8 to #10 brought 11 (checked the same way); 10 are left, retried on each database push.

## Third round (Cameron, 2026-12-25: "great. keep going")

1. [x] #16, the GitHub Pages backup: a build of its own, with its own browser tests
2. [x] Small audit findings that need no decision: #11 reduced motion, #13 controller order, #14 filter finder, #27 `color-scheme`, #28 exports, #29 empty search, #30 fact labels, #33 touch targets, #35 unknown filter fields, #37 names, #39 image sizes
3. [x] The Gemini copy review of that work (fact wording, page descriptions, the downloads' README), and a line in the designer where the controllers that need a host board begin. Datasheet copies: PR #11 (9)

## Fourth round (Cameron, 2026-12-26: "yes, keep going")

Findings from [site-audit.md](site-audit.md).

1. [x] Keyboard and screen readers: #17 focus after Escape and after navigation, #20 compare and the row shortcuts
2. [x] #19 print sheets for tables and entries
3. [x] #32 tooltips on touch
4. [x] #12 dependencies: updates within the current majors, Dependabot (`bun` and `github-actions`), then the majors one at a time
   - `bun audit`: 165 known vulnerabilities to 3 moderate ones, all under textlint, ESLint, and typescript-eslint, which pin the old packages.
   - Now on React Router 8, Vite 8, TypeScript 6, ESLint 10, lucide-react 1, marked 18, textlint 16, cspell 10. The live and backup builds have the same files and the same text on every page as before.
   - TypeScript 7 waits for typescript-eslint, which allows versions below 6.1.

## Fifth round (Cameron, 2026-12-26: "yes, keep going")

The rest of [site-audit.md](site-audit.md).

1. [x] CI and the repo: #21 speed, #22 flaky tests, #23 WebKit, #41 spelling, #42 leftovers, #43 (`bun run check` instead of a hook, which would change every clone's git settings), #44 content policy (HSTS is a zone setting, Cameron's), #45 copy and menus on phones
2. [x] Entry pages: #18 card layout, #31 structured data and titles, #34 404s and alias addresses
3. [x] Phones and controls: #24 page length, #40 native controls
4. [x] #26 page speed
5. [x] #25 a filter for a white channel (pixels and pixel ICs in one list would be a new page: needs Cameron's yes)

What each stage changed is under "Fixed" in the audit.

## Open questions for the user

1. ~~Borderline image calls~~: keep all seven (Cameron, 2026-12-27; [assets.md](assets.md), question 2).
2. HD108 color order: Rose Lighting's sheet says RGB, Newstar's says GRB. The entry keeps RGB. Its page is marked "Color order not confirmed" and asks owners to test it (Cameron, 2026-12-26; the `unconfirmed` field, CONTRIBUTING "Unconfirmed values"). When a result comes in, remove the key and record it under `measurements`.
3. ~~Delete the stored datasheet files no entry references?~~ Done 2026-12-27 (Cameron): 71 deleted, 9 kept ([assets.md](assets.md), "Unreferenced objects").

Settled 2026-12-26 (Cameron's yes): HSTS for this host in `public/_headers`; our own contributor agreement check (`scripts/cla.ts`) instead of the archived action; the data agreement allows other licenses too; and 16 contributors are thanked by name on the About page.

Settled 2026-12-26: plain links ignore saved filters (#15), Contribute is in the header (#37), and no combined list of pixels and pixel ICs (#25).

Freezing the Google Sheet is Cameron's to do (recommended; steps in [spreadsheet-parity.md](spreadsheet-parity.md)).

## Findings / gotchas

- 2026-12-10 evening: all five streams stopped on the account's weekly usage limit (reset 2:00 AM PST); restarted 2:41 AM PST (10:41Z) in their own threads. Their subagents died without reports, so each was told to review half-done work first and push in small batches.

- Never style table rows with `tr:has(:focus-visible)`: the browser restyled every row five times per load. The row with the focus has a `data-focused` attribute instead.
- Speed is compared on the built site with a 4× throttled phone, old and new build side by side on one machine; numbers from different days or machines do not compare.
- Since 2026-12-02 GitHub blocks `pull_request_target` on public repositories unless an Actions policy allows it (`startup_failure`, with the reason only on the run's web page). `cla.yml` starts from `workflow_run` instead, so no policy is needed.
- Browser tests on the Linux build host: Playwright 1.66 supports its Ubuntu release, so `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE` is no longer needed. Three dev servers with five workers each timed out 14 of 163 tests; the same 14 passed with one server and three workers. Part of that was the dev server bug below.
- A page that never hydrates on a fresh dev server: Vite found a package late, bundled again, and answered the open pages with "504 (Outdated Optimize Dep)". Any new package the browser loads belongs in `optimizeDeps.include` (`vite.config.ts`).
- Vite's `resolve.tsconfigPaths` doesn't cover imports inside MDX files, so `~/` stays an alias in `vite.config.ts`.
- React Router renames the 404 fallback to `index.html` when the site is in a folder (the GitHub Pages build); `react-router.config.ts` puts the name back.
- Playwright on the build host deletes browser versions other projects don't use from its shared cache. Set `PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright-awesomeled` there and run `bunx playwright install --only-shell chromium` if it is empty.
- Radix (dismissable-layer 1.3.1) closes a menu or popover on touch only after a `click`, and iOS sends none for a tap on plain page. `Layout.tsx` keeps an empty click listener on `<html>`, which makes iOS send it.
- Run the iPhone tests on the built site (`bun run build`, then `E2E_BUILT=1`): WebKit times out loading many pages from the dev server.
- WebKit reports a tap's click as `pointerType: "mouse"`; its `pointerdown` says `touch`.
- WebKit doesn't start on the build host (missing system libraries); `--project=iPhone` runs on the development machine and in CI.
- The WS2816A V1-B and V2-B differ by one header bit, so strictly they are two protocols. They share one file with a warning in its notes; split it if a controller ever lists them apart.
- Since stage 1, pages answer without a trailing slash (`/pixels`), and `/pixels/` redirects to it. The GitHub Pages backup answers both forms.
- `.claude/skills/deploy/check-deploy.ts` has no `.env.local` on the development machine, so Cloudflare Pages build status can't be read here; deploys are confirmed by the GitHub Actions run and by probing https://awesomeled.xyz.

## Things not to do

- Don't work the streams' files from this thread's tree while they run.
