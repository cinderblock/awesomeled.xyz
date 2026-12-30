# Datasheet mirroring (Cloudflare R2)

Datasheet PDFs are **not** stored in git. Each entry records:

- `datasheet.url` — the original URL at the manufacturer/author (attribution;
  the only thing a contributor needs to provide). It must be a **direct PDF**,
  not a product page or an HTML viewer.
- `datasheet.version`, `datasheet.language`, `datasheet.date` — optional:
  what the document at `url` prints about itself (CONTRIBUTING.md,
  "Datasheets").
- `datasheet.sources` — optional alternate hosts of **the same document**
  (`host: manufacturer | distributor | community`), tried by the mirror when
  `url` fails.
- `datasheet.editions` — optional other editions (older revisions,
  translations). Each has its own `url`, `sources` and `mirror`, and is
  mirrored like the primary. They are different documents: an edition is never
  a fallback for the primary, nor the primary for an edition.
- `datasheet.mirror` (and `mirror` on an edition) — a CI-managed copy on
  Cloudflare R2:

```yaml
datasheet:
  url: https://cdn-shop.adafruit.com/datasheets/APA102.pdf
  mirror:
    url: https://assets.awesomeled.xyz/datasheets/pixels/apa102-3f9c1a2b.pdf
    sha256: 3f9c1a2b... # full 64-char hash
    retrieved: '2026-06-13'
    source: https://cdn-shop.adafruit.com/datasheets/APA102.pdf
    fetched_from: https://... # only when `url` failed and a `sources` copy was used
```

The `datasheet` block is shared (`common.json#/definitions/datasheet`) by
pixels, pixel ICs, level converters, connectors, microboards and pixel decoders.

## Flow

1. A contributor adds/changes `datasheet.url` in a normal PR. No secrets, no
   special tooling — fork PRs work. `bun run mirror-datasheets --check --only
<category>/<id>` confirms the URL really downloads as a PDF.
2. After merge, `.github/workflows/mirror-datasheets.yml` runs
   `bun run mirror-datasheets`, which finds every primary and edition whose
   `url` differs from its `mirror.source` (or has no mirror), downloads the PDF
   (`%PDF-` magic check, 50 MB cap; falls back to each of its own `sources`),
   uploads it to R2 under `datasheets/<category>/<id>-<sha8>.pdf`, and writes the
   `mirror` block beside that `url` in the YAML (prettier + validate run
   afterwards). Primaries go first, so a nearly full bucket runs out on an older
   revision, not on a part's main datasheet.
3. The workflow opens a bot PR (`ci/mirror-datasheets`) listing what was
   mirrored. The maintainer reviews and merges — that's the approval step.
   Merge with **Rebase and merge** (or keep the trailer in a squash message): the
   bot commit carries `Not-A-Review: datasheet mirror references (CI)`, which
   `app/lib/data.ts` honors so mirrored rows keep their "Reviewed" dates.

Changing a `url` later re-mirrors automatically (the `source` field no longer
matches). When the primary and an edition swap places, move each `mirror` block
with its document: it still matches, so nothing is downloaded again. Objects are
content-addressed (`-<sha8>` suffix), so nothing is overwritten. Stale objects
stay until someone deletes them: Actions → _Mirror datasheets to R2_ → _Run
workflow_, with their keys (`datasheets/<category>/<id>-<sha8>.pdf`) in the
`delete` field. The run deletes nothing if an entry references any of them, or
while a bot PR is open. The keys are in the logs of the runs that uploaded them.

PRs opened by the workflow's default `GITHUB_TOKEN` don't trigger other
workflows, so the bot PR shows no CI checks; the mirror job already ran
prettier and `bun run validate` on its output.

## Local use

```sh
bun run mirror-datasheets --check            # download + PDF-check every datasheet (no upload, no writes)
bun run mirror-datasheets --check --only pixels/apa102
bun run mirror-datasheets --dry-run          # list what would be mirrored
bun run mirror-datasheets --limit 3          # mirror a few (needs the R2 env vars)
```

Env: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`,
`R2_PUBLIC_BASE_URL`. Optional: `MIRROR_BUDGET_MB` (default 1024), `R2_ENDPOINT`
(any S3-compatible endpoint; the unit test points it at a local mock), and
`MIRROR_SUMMARY_FILE`.

`tests/unit/mirror-datasheets.test.ts` (`bun run test:unit`) runs the whole CLI
against a local PDF host and a mock S3 endpoint. It covers uploads, keys,
content type, the YAML written, the `sources` fallback, failures leaving YAML
untouched, `editions` mirrored as themselves (never a fallback for the primary,
and after it when space runs out), a host that stalls halfway, skipping objects
already stored, the storage report and the budget stop.

## Storage and usage

The bucket should stay small and well inside R2's free tier. Two layers keep an
eye on it.

**This repo (per run):**

- **Content-addressed keys.** An object already in the bucket is never uploaded
  again.
- **Storage report.** Every run reports what the bucket holds, for example
  `Storage: 150 PDFs, 210.3 MB of the 1024.0 MB budget (21%)`. The count
  includes objects no entry references any more (old versions after a datasheet
  URL changed). The report appears in the log, the job summary and the bot PR
  body.
- **Budget stop.** Uploads stop at `MIRROR_BUDGET_MB`: the remaining entries
  are skipped and listed in the PR body as warnings. Set it with the repository
  _variable_ of the same name (1536 since 2026-12-30); the default is 1024.
- **Run annotation.** Past 80% of the budget, the run gets an Actions warning
  annotation.
- **Per-file cap.** Downloads over 50 MB are refused.
- **Measuring.** `bun run mirror-datasheets --check` prints the total size of
  every datasheet and edition, which is what a full mirror would store.

**Account-wide (ops):** the uptime worker in `cinderblock/ops` watches R2 for
the whole Cloudflare account, so this bucket is covered with no extra setup.

- It charts each bucket's bytes held against `R2_STORAGE_BUDGET_GB` (10 GB, the
  free tier).
- It pushes an alert when the account total reaches 50, 75, 90 or 100% of that
  budget, and when projected growth would overrun it.
- It polls R2 Class A and Class B operations hourly into its cost alerts.

Reads are free of egress. Behind the custom domain, Cloudflare's edge cache
answers repeat downloads, so few reach R2 as Class B operations.

## One-time setup (Cloudflare + GitHub — owner only)

Done 2026-11-22. Without the secrets the workflow no-ops cleanly (no red CI).
Free in practice: R2's free tier (10 GB-month, 1M writes, 10M reads, zero egress)
dwarfs a few hundred PDFs, and Actions minutes are free on this public repo.

1. **Bucket and public domain.** Declared in the ops IaC (`cinderblock/ops`,
   `cloudflare/config/projects/awesomeled.yaml`), which ops CI applies:

   ```yaml
   - r2: awesomeled-datasheets

   - domain: assets.awesomeled.xyz
     r2: awesomeled-datasheets
   ```

   The domain entry attaches `assets.awesomeled.xyz` as the bucket's R2 custom
   domain; ops treats the CNAME Cloudflare makes for it as Cloudflare's own. The
   bucket's `r2.dev` URL stays off. Don't add or remove the domain in the
   dashboard: change it in ops.

2. **Credentials.** An **account-owned** R2 API token
   ([R2 → Manage API tokens](https://dash.cloudflare.com/?to=/:account/r2/api-tokens)
   → _Create Account API token_): permission _Object Read & Write_, scoped to
   the one bucket. It yields an Access Key ID and Secret Access Key. The token
   in use is named `awesomeled-list-datasheet-mirror`.
3. **Repository secrets** ([Settings → Secrets and variables → Actions](https://github.com/cinderblock/awesomeled.xyz/settings/secrets/actions)):

   | Secret                 | Value                   |
   | ---------------------- | ----------------------- |
   | `R2_ACCOUNT_ID`        | Cloudflare account ID   |
   | `R2_ACCESS_KEY_ID`     | from step 2             |
   | `R2_SECRET_ACCESS_KEY` | from step 2             |
   | `R2_BUCKET`            | `awesomeled-datasheets` |

   and the **variable** `R2_PUBLIC_BASE_URL` = `https://assets.awesomeled.xyz`.

4. **Bot PRs.** [Settings → Actions → General](https://github.com/cinderblock/awesomeled.xyz/settings/actions)
   → _Workflow permissions_ → enable _Allow GitHub Actions to create and approve
   pull requests_.
5. **First run.** Actions → _Mirror datasheets to R2_ → _Run workflow_
   (`workflow_dispatch`), then review and rebase-merge the bot PR.

## Images (for contrast)

Images are the opposite policy: optimized **WebP** files committed straight into
`public/database-images/<category>/`, served at `/database-images/...`, processed
with `scripts/crop-image.ts` (usually via `bun run add-image`, which also writes
the `{file, source, credit, license}` attribution). Thumbnails are derived at
build time (`scripts/thumbs.ts`), never committed. No LFS, no external host —
they're small and PR-friendly.
