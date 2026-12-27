# Project Notes for Claude

## Database Schema

YAML data files use these key fields for attribution (shared definitions in
`database/_schema/common.json`):

- `creator` - Who designed it (a name, or `{name, url, page}`)
- `manufacturers` - Who builds it, when that differs from the creator
- `vendors` - Who sells it (names, or `{name, url, page, warranty}`)

How to write values (units, ranges, lists, `_notes`) is in CONTRIBUTING.md
("Values"); how to change a schema and migrate the entries is in
`database/_schema/README.md`.

## ESLint YAML Key Order

Database YAML files enforce key ordering: `name`, `status`, `release_year`,
`creator`, `manufacturers`, `vendors`, `notes`, `inputs`, `outputs`, `power`,
then alphabetical.

## Batch commits and "Updated" timestamps

Entry pages and tables show "Reviewed" from each YAML file's last git commit —
it means "when this row was last specifically checked for accuracy". Any commit
that touches rows WITHOUT reviewing their data MUST have its hash added to
`IGNORED_COMMITS` in `app/lib/data.ts` in a follow-up commit. Keep structural
commits and per-entry data commits separate. (Commits whose hash isn't known in
advance — CI bots such as the datasheet mirror — carry a
`Not-A-Review: <reason>` trailer instead, which `app/lib/data.ts` honors.)

The test: did someone verify this row's facts? Ignore migrations, key
reordering, prettier passes, restructures, link-liveness sweeps, and batch
enrichment derived from the entries' own notes (e.g. family cross-links). Do
NOT ignore externally verified facts (vendor-confirmed statuses, published
prices, corrected values) or per-entry research commits.

The dates need the whole git history. A build in a shallow clone (Cloudflare
Pages, a default `actions/checkout`) deepens it itself with
`git fetch --unshallow`, and fails if it cannot. A committed entry with no
reviewing commit also fails the build, so never ignore the only commit that
ever touched an entry (the one that added it). A file that is not committed yet
is dated "now", with a warning.

## Pushing

Run `bun run check` first: it is everything CI's first job checks (database,
formatting, lint, types, unit tests, spelling), in under a minute. A new name in
an entry is known to the spell check by itself; other new terms go in
`.cSpell/words.txt`. The site writes American English.

Push `master` to origin without asking (Cameron, 2026-12-10). Watch the deploy
afterwards (`deploy` skill). Force-pushes still need a yes each time.
