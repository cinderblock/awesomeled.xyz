#!/usr/bin/env bun
/**
 * Mirror datasheet PDFs to Cloudflare R2.
 *
 * Scans database YAML for entries with `datasheet.url` that have no
 * `datasheet.mirror` yet (or whose mirror was fetched from a different URL),
 * downloads the PDF, uploads it to R2, and writes a `datasheet.mirror` block
 * (url, sha256, retrieved, source[, fetched_from]) into the YAML under the
 * datasheet block. Each of `datasheet.editions` (older revisions,
 * translations) gets the same treatment, with its own `mirror` block.
 *
 * Contributors only ever add `datasheet.url` in a normal PR; CI runs this after
 * merge and opens a bot PR with the mirror references for review.
 *
 *   bun run mirror-datasheets              # fetch + upload + rewrite YAML
 *   bun run mirror-datasheets --dry-run    # list what would be mirrored
 *   bun run mirror-datasheets --check      # download + PDF-check every datasheet, no upload/writes
 *   bun run mirror-datasheets --only pixels        # one category (or pixels/apa102 for one entry)
 *   bun run mirror-datasheets --limit 5    # only process the first 5
 *   bun run mirror-datasheets --carry <git ref>  # first take over the mirrors that ref's YAML already has
 *   bun run mirror-datasheets --delete "<key> <key>"  # delete stored copies no entry references
 *
 * When `datasheet.url` fails (bot-blocked, dead, HTML interstitial), the
 * entry's `datasheet.sources` are tried in order; the copy that worked is
 * recorded as `mirror.fetched_from`. `mirror.source` always records
 * `datasheet.url`, so changing the URL re-mirrors.
 *
 * An edition is a different document, so it is never a fallback for the
 * primary, nor the primary for it: each is fetched from its own `url` and then
 * its own `sources`. Primaries go first, so that a nearly full bucket runs out
 * on an older revision and not on a part's main datasheet.
 *
 * CI rebuilds its pull request from master on every push. `--carry` with that
 * pull request's branch keeps the mirrors it already holds: nothing is
 * downloaded twice, and one host being down can't empty (and so close) it.
 *
 * Storage stays bounded and visible:
 * - Keys are content-addressed, so an object already in the bucket is never
 *   uploaded twice.
 * - Before each upload, the bytes under `datasheets/` are checked against
 *   MIRROR_BUDGET_MB. Once the budget would be exceeded, the remaining entries
 *   are skipped with a warning.
 * - Every run reports what the bucket holds. That includes objects no entry
 *   references any more, such as old versions after a datasheet URL changed.
 *   The report goes to the log, the bot PR body and the Actions job summary.
 *
 * Required env (not needed for --dry-run / --check):
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
 *   R2_PUBLIC_BASE_URL  e.g. https://assets.awesomeled.xyz
 * Optional:
 *   MIRROR_BUDGET_MB    cap on bytes under datasheets/ (default 1024)
 *   R2_ENDPOINT         override the S3 endpoint (tests / other S3 hosts)
 *   MIRROR_SUMMARY_FILE Markdown summary for the bot PR body
 *   GITHUB_STEP_SUMMARY set by Actions; the storage report is appended to it
 */

import { spawnSync } from 'child_process';
import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { parse } from 'yaml';
import { createHash } from 'crypto';
import { S3Client } from 'bun';
import { editionLabel, type EditionFacts } from '../app/lib/datasheet';

const DB_DIR = 'database';
const KEY_PREFIX = 'datasheets';
const MAX_BYTES = 50 * 1024 * 1024; // refuse anything over 50 MB
const DEFAULT_BUDGET_MB = 1024;
const MB = 1024 * 1024;
const USER_AGENT = 'awesomeled-datasheet-mirror/1.0 (+https://awesomeled.xyz)';

export interface Candidate {
  file: string;
  category: string;
  id: string;
  url: string;
  /** Alternate hosts (this document's `sources`), tried in order when `url` fails */
  fallbacks: string[];
  mirrored: boolean;
  /** Index in datasheet.editions; absent for the primary document */
  edition?: number;
  /** What the log and the PR body call it: "pixels/x", "pixels/x (V1.0 · English)" */
  label: string;
}

export interface Mirror {
  url: string;
  sha256: string;
  retrieved: string;
  source: string;
  fetched_from?: string;
}

interface MirroredDocument {
  url?: unknown;
  sources?: unknown;
  mirror?: { source?: unknown } | null;
}

/**
 * Every datasheet document (`all`), or only those needing a (re)mirror: each
 * entry's primary, then each entry's other editions.
 */
export function findCandidates(dbDir = DB_DIR, all = false): Candidate[] {
  const primaries: Candidate[] = [];
  const editions: Candidate[] = [];
  for (const folder of readdirSync(dbDir).sort()) {
    if (folder.startsWith('_')) continue;
    const folderPath = join(dbDir, folder);
    if (!statSync(folderPath).isDirectory()) continue;
    for (const file of readdirSync(folderPath).sort()) {
      if (!file.endsWith('.yaml') || file.startsWith('_')) continue;
      const path = join(folderPath, file);
      const data = parse(readFileSync(path, 'utf-8'));
      const ds = data?.datasheet;
      const id = file.replace(/\.yaml$/, '');
      const candidate = (doc: MirroredDocument | null): Omit<Candidate, 'label'> | null => {
        if (!doc || typeof doc !== 'object' || typeof doc.url !== 'string' || !doc.url) return null;
        const mirrored = doc.mirror?.source === doc.url;
        if (mirrored && !all) return null;
        const fallbacks = Array.isArray(doc.sources)
          ? doc.sources
              .map((s: { url?: unknown }) => s?.url)
              .filter((u: unknown): u is string => typeof u === 'string' && u !== doc.url)
          : [];
        return { file: path, category: folder, id, url: doc.url, fallbacks, mirrored };
      };
      const primary = candidate(ds);
      if (primary) primaries.push({ ...primary, label: `${folder}/${id}` });
      if (!Array.isArray(ds?.editions)) continue;
      ds.editions.forEach((edition: (MirroredDocument & EditionFacts) | null, i: number) => {
        const found = candidate(edition);
        if (!found) return;
        const name = editionLabel(edition!) || `edition ${i + 1}`;
        editions.push({ ...found, edition: i, label: `${folder}/${id} (${name})` });
      });
    }
  }
  return [...primaries, ...editions];
}

/** Bucket keys that the `mirror.url` of some entry's primary or edition points at. */
export function referencedKeys(publicBase: string, dbDir = DB_DIR): Set<string> {
  const prefix = `${publicBase}/`;
  const keys = new Set<string>();
  for (const folder of readdirSync(dbDir)) {
    if (folder.startsWith('_') || !statSync(join(dbDir, folder)).isDirectory()) continue;
    for (const file of readdirSync(join(dbDir, folder))) {
      if (!file.endsWith('.yaml') || file.startsWith('_')) continue;
      const ds = parse(readFileSync(join(dbDir, folder, file), 'utf-8'))?.datasheet;
      for (const doc of [ds, ...(Array.isArray(ds?.editions) ? ds.editions : [])]) {
        const url = doc?.mirror?.url;
        if (typeof url === 'string' && url.startsWith(prefix)) keys.add(url.slice(prefix.length));
      }
    }
  }
  return keys;
}

/** Every object under `datasheets/`, key → size in bytes. */
async function listObjects(s3: S3Client): Promise<Map<string, number>> {
  const objects = new Map<string, number>();
  let continuationToken: string | undefined;
  do {
    const page = await s3.list({ prefix: `${KEY_PREFIX}/`, continuationToken });
    for (const o of page.contents ?? []) objects.set(o.key, o.size ?? 0);
    continuationToken = page.isTruncated ? page.nextContinuationToken : undefined;
  } while (continuationToken);
  return objects;
}

/**
 * The keys in `requested` (separated by spaces or line breaks), once each,
 * if every one of them may be deleted: it is a stored PDF of ours and no entry
 * references it. Throws otherwise, so one wrong key stops the whole deletion.
 */
export function keysToDelete(
  requested: string,
  objects: Map<string, number>,
  referenced: Set<string>
): string[] {
  const keys = [...new Set(requested.split(/\s+/).filter(Boolean))];
  const problems = keys.flatMap((key) => {
    if (referenced.has(key)) return [`${key}: an entry references it`];
    if (!objects.has(key)) return [`${key}: not in the bucket`];
    return [];
  });
  if (!keys.length) problems.push('no keys given');
  if (problems.length) throw new Error(`Nothing deleted.\n${problems.join('\n')}`);
  return keys;
}

const mb = (bytes: number) => (bytes / MB).toFixed(1);

/** One Markdown line on what the bucket holds against the budget. */
export function storageReport(
  objects: Map<string, number>,
  referenced: Set<string>,
  budgetBytes: number
): string {
  let total = 0;
  let unrefCount = 0;
  let unrefBytes = 0;
  for (const [key, size] of objects) {
    total += size;
    if (!referenced.has(key)) {
      unrefCount++;
      unrefBytes += size;
    }
  }
  const pct = budgetBytes > 0 ? Math.round((total / budgetBytes) * 100) : 100;
  const unref = unrefCount
    ? ` ${unrefCount} of them (${mb(unrefBytes)} MB) are no longer referenced by any entry.`
    : '';
  return `**Storage:** ${objects.size} PDFs, ${mb(total)} MB of the ${mb(budgetBytes)} MB budget (${pct}%).${unref}`;
}

function budgetBytes(): number {
  const raw = process.env.MIRROR_BUDGET_MB;
  const n = raw ? Number(raw) : DEFAULT_BUDGET_MB;
  if (!Number.isFinite(n) || n < 0) {
    console.error(`MIRROR_BUDGET_MB must be a non-negative number, got ${JSON.stringify(raw)}`);
    process.exit(1);
  }
  return n * MB;
}

function makeS3(): { s3: S3Client; publicBase: string } {
  const need = (name: string): string => {
    const v = process.env[name];
    if (!v) {
      console.error(`Missing required env var ${name}`);
      process.exit(1);
    }
    return v;
  };
  const accountId = need('R2_ACCOUNT_ID');
  const s3 = new S3Client({
    endpoint: process.env.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`,
    bucket: need('R2_BUCKET'),
    accessKeyId: need('R2_ACCESS_KEY_ID'),
    secretAccessKey: need('R2_SECRET_ACCESS_KEY'),
  });
  return { s3, publicBase: need('R2_PUBLIC_BASE_URL').replace(/\/$/, '') };
}

type Fetched = { ok: true; bytes: Uint8Array } | { ok: false; reason: string };

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/**
 * Whether the bytes are a PDF: `%PDF-` within the first 1024 bytes, the same
 * allowance PDF readers make. Some hosts prepend junk, e.g. a UTF-8 BOM
 * (lumikit.com.br). Vendor sites also love serving HTML interstitials, which
 * this rejects.
 */
export function isPdf(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.byteLength, 1024) - PDF_MAGIC.length;
  for (let i = 0; i <= end; i++) {
    if (PDF_MAGIC.every((b, j) => bytes[i + j] === b)) return true;
  }
  return false;
}

function checkPdf(bytes: Uint8Array): Fetched {
  if (bytes.byteLength > MAX_BYTES)
    return { ok: false, reason: `too large (${bytes.byteLength} bytes)` };
  if (!isPdf(bytes)) {
    const head = new TextDecoder().decode(bytes.slice(0, 5));
    return { ok: false, reason: `not a PDF (starts with ${JSON.stringify(head)})` };
  }
  return { ok: true, bytes };
}

/**
 * curl fallback for transport-level failures. Bun's fetch on Windows fails the
 * TLS handshake with some servers (e.g. pololu.com, EPROTO) that curl and Node
 * handle fine; curl ships with Windows 10+ and every CI runner.
 */
function downloadWithCurl(url: string, timeoutMs: number): Fetched {
  const dir = mkdtempSync(join(tmpdir(), 'ds-'));
  const out = join(dir, 'file');
  const headers = join(dir, 'headers');
  try {
    const r = spawnSync(
      'curl',
      [
        '-sSL',
        '--max-time',
        String(timeoutMs / 1000),
        '--max-filesize',
        String(MAX_BYTES),
        '-A',
        USER_AGENT,
        '-o',
        out,
        // Status from the dumped headers, not `-w %{http_code}`: Git for
        // Windows' bundled curl 8.8 exits 43 whenever -w is used.
        '-D',
        headers,
        url,
      ],
      { encoding: 'utf-8' }
    );
    if (r.error) return { ok: false, reason: `curl unavailable: ${r.error.message}` };
    if (r.status !== 0)
      return { ok: false, reason: `curl: ${r.stderr.trim() || `exit ${r.status}`}` };
    // With -L every hop's headers are dumped; the last status line is the final one.
    const statuses = [...readFileSync(headers, 'utf-8').matchAll(/^HTTP\/[\d.]+ (\d{3})/gm)];
    const status = Number(statuses.at(-1)?.[1] ?? 0);
    if (status < 200 || status >= 300) return { ok: false, reason: `HTTP ${status}` };
    return checkPdf(new Uint8Array(readFileSync(out)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function download(url: string, timeoutMs = 60_000): Promise<Fetched> {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/pdf,*/*;q=0.8' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    // Inside the try: a host can send its headers and then stall on the body
    return checkPdf(new Uint8Array(await res.arrayBuffer()));
  } catch {
    return downloadWithCurl(url, timeoutMs);
  }
}

/** Try the document's url, then each of its alternate sources. */
async function fetchCandidate(
  c: Candidate
): Promise<{ bytes: Uint8Array; from: string } | { failures: string[] }> {
  const failures: string[] = [];
  for (const url of [c.url, ...c.fallbacks]) {
    const r = await download(url);
    if (r.ok) return { bytes: r.bytes, from: url };
    failures.push(`${url}: ${r.reason}`);
  }
  return { failures };
}

/**
 * The mirrors an earlier, unmerged run already made for these candidates.
 * `readEarlier` returns that run's text of a database file, or null. A mirror
 * counts only for the same document URL and while its object is `stored`.
 */
export function carriedMirrors(
  candidates: Candidate[],
  readEarlier: (file: string) => string | null,
  stored: (url: string) => boolean
): Map<Candidate, Mirror> {
  const carried = new Map<Candidate, Mirror>();
  for (const c of candidates) {
    const text = readEarlier(c.file);
    const ds = text === null ? null : parse(text)?.datasheet;
    if (!ds) continue;
    const documents = [ds, ...(Array.isArray(ds.editions) ? ds.editions : [])];
    const mirror = documents.find((d) => d?.url === c.url && d?.mirror?.source === c.url)?.mirror;
    if (mirror && stored(mirror.url)) carried.set(c, mirror);
  }
  return carried;
}

/** A file's text at a git ref; null when the ref doesn't have it. */
function readAtRef(ref: string, file: string): string | null {
  const r = spawnSync('git', ['show', `${ref}:${file.replaceAll('\\', '/')}`], {
    encoding: 'utf-8',
    maxBuffer: MAX_BYTES,
  });
  if (r.error) throw r.error;
  return r.status === 0 ? r.stdout : null;
}

/** The `mirror:` block's lines, its key indented by `indent`. */
function mirrorLines(mirror: Mirror, indent: string): string[] {
  return [
    `${indent}mirror:`,
    `${indent}  url: ${mirror.url}`,
    `${indent}  sha256: ${mirror.sha256}`,
    `${indent}  retrieved: '${mirror.retrieved}'`,
    `${indent}  source: ${mirror.source}`,
    ...(mirror.fetched_from ? [`${indent}  fetched_from: ${mirror.fetched_from}`] : []),
  ];
}

/**
 * Put the `mirror:` block in the item of `datasheet.editions` at `index`:
 * after the facts about that edition, before its `sources`. `lines` is the
 * whole file and [start, end) its datasheet block.
 */
function insertEditionMirror(
  lines: string[],
  start: number,
  end: number,
  index: number,
  mirror: Mirror
): void {
  let editions = -1;
  for (let i = start; i < end; i++) {
    if (/^ {2}editions:\s*(#.*)?\r?$/.test(lines[i]!)) editions = i;
  }
  if (editions < 0) throw new Error('no block-style `datasheet.editions` list');

  // The item's lines: from its `- ` to the next item, or to the next key of
  // the datasheet block
  let at = editions + 1;
  let seen = -1;
  let itemStart = -1;
  for (; at < end; at++) {
    const line = lines[at]!;
    if (/^ {4}- /.test(line)) {
      if (seen === index) break;
      seen++;
      if (seen === index) itemStart = at;
    } else if (/^ {0,3}\S/.test(line)) break;
  }
  if (itemStart < 0) throw new Error(`no \`datasheet.editions\` item ${index}`);
  // Blank lines after the last item belong to whatever follows
  while (at > itemStart + 1 && /^\s*\r?$/.test(lines[at - 1]!)) at--;

  const block = mirrorLines(mirror, '      ');
  const keyLine = (name: string) =>
    lines.findIndex(
      (line, i) =>
        i >= itemStart &&
        i < at &&
        (line.startsWith(`      ${name}:`) || line.startsWith(`    - ${name}:`))
    );
  const old = keyLine('mirror');
  if (old >= 0) {
    let oldEnd = old + 1;
    while (oldEnd < at && /^ {8}/.test(lines[oldEnd]!)) oldEnd++;
    lines.splice(old, oldEnd - old, ...block);
    return;
  }
  const sources = keyLine('sources');
  lines.splice(sources >= 0 ? sources : at, 0, ...block);
}

/**
 * Insert (or replace) the `mirror:` block under the root `datasheet:` block of
 * an entry's YAML text, or in one of its `editions` (by index), preserving
 * everything else byte for byte.
 */
export function insertMirrorBlock(text: string, mirror: Mirror, edition?: number): string {
  const lines = text.split('\n');
  const dsIdx = lines.findIndex((l) => /^datasheet:\s*(#.*)?\r?$/.test(l));
  if (dsIdx < 0) throw new Error('no block-style root `datasheet:` key');

  // Bound the datasheet block (until the next root-level key) and find its children
  let end = dsIdx + 1;
  while (end < lines.length && (/^\s*\r?$/.test(lines[end]!) || /^\s/.test(lines[end]!))) end++;

  if (edition !== undefined) {
    insertEditionMirror(lines, dsIdx + 1, end, edition, mirror);
    const out = lines.join('\n');
    // The list is edited as text: make sure it landed on the right document
    const item = parse(out)?.datasheet?.editions?.[edition];
    if (item?.url !== mirror.source || item?.mirror?.sha256 !== mirror.sha256) {
      throw new Error(`could not place the mirror in \`datasheet.editions\` item ${edition}`);
    }
    return out;
  }

  const block = mirrorLines(mirror, '  ');
  let urlIdx = -1;
  let mirrorIdx = -1;
  for (let i = dsIdx + 1; i < end; i++) {
    if (/^ {2}url:/.test(lines[i]!)) urlIdx = i;
    if (/^ {2}mirror:/.test(lines[i]!)) mirrorIdx = i;
  }

  if (mirrorIdx >= 0) {
    // Replace existing mirror block (key line + its deeper-indented children)
    let mEnd = mirrorIdx + 1;
    while (mEnd < end && /^ {4}/.test(lines[mEnd]!)) mEnd++;
    lines.splice(mirrorIdx, mEnd - mirrorIdx, ...block);
  } else {
    // Right after `url:` (and any continuation lines of a long URL) and the
    // facts about that document (version, language, date), which stay together
    let at = urlIdx >= 0 ? urlIdx + 1 : dsIdx + 1;
    while (
      urlIdx >= 0 &&
      at < end &&
      (/^ {4}/.test(lines[at]!) || /^ {2}(version|language|date):/.test(lines[at]!))
    ) {
      at++;
    }
    lines.splice(at, 0, ...block);
  }
  return lines.join('\n');
}

function parseArgs(argv: string[]) {
  const val = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    dryRun: argv.includes('--dry-run'),
    check: argv.includes('--check'),
    only: val('--only'),
    limit: val('--limit') ? Number(val('--limit')) : Infinity,
    delete: argv.includes('--delete') ? (val('--delete') ?? '') : undefined,
    carry: val('--carry'),
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.delete !== undefined) {
    const { s3, publicBase } = makeS3();
    const objects = await listObjects(s3);
    const referenced = referencedKeys(publicBase);
    const keys = keysToDelete(opts.delete, objects, referenced);
    for (const key of keys) {
      await s3.delete(key);
      console.log(`deleted ${key}`);
    }
    const report = storageReport(await listObjects(s3), referenced, budgetBytes());
    console.log(`\n${keys.length} deleted. ${report.replace(/\*\*/g, '')}`);
    return;
  }

  const matchesOnly = (c: Candidate) =>
    !opts.only || opts.only === c.category || opts.only === `${c.category}/${c.id}`;
  const candidates = findCandidates(DB_DIR, opts.check).filter(matchesOnly).slice(0, opts.limit);

  if (opts.check) {
    let bad = 0;
    let total = 0;
    console.log(`Checking ${candidates.length} datasheet URL(s)…`);
    for (const c of candidates) {
      const r = await fetchCandidate(c);
      if ('bytes' in r) {
        total += r.bytes.byteLength;
        const kb = (r.bytes.byteLength / 1024).toFixed(0);
        const via = r.from === c.url ? '' : ` (via fallback ${r.from})`;
        console.log(`  ok   ${c.label} ${kb} KB${via}`);
      } else {
        bad++;
        console.log(`  FAIL ${c.label}`);
        for (const f of r.failures) console.log(`         ${f}`);
      }
    }
    // The bucket would hold about this much if every datasheet were mirrored once.
    console.log(`\n${candidates.length - bad} ok, ${bad} failing; ${mb(total)} MB in total`);
    return;
  }

  console.log(`${candidates.length} datasheet(s) to mirror${opts.dryRun ? ' (dry run)' : ''}`);
  if (opts.dryRun) {
    for (const c of candidates) console.log(`- ${c.label}: ${c.url}`);
    return;
  }

  const ctx = makeS3();
  const budget = budgetBytes();
  const objects = await listObjects(ctx.s3);
  let used = [...objects.values()].reduce((a, b) => a + b, 0);
  const summary: string[] = [];
  let failures = 0;
  let overBudget = 0;

  const { carry } = opts;
  const carried = carry
    ? carriedMirrors(
        candidates,
        (file) => readAtRef(carry, file),
        (url) => objects.has(url.slice(ctx.publicBase.length + 1))
      )
    : new Map<Candidate, Mirror>();
  if (carry) console.log(`${carried.size} already mirrored on ${carry}`);

  for (const c of candidates) {
    console.log(`- ${c.label}: ${c.url}`);
    const kept = carried.get(c);
    if (kept) {
      writeFileSync(c.file, insertMirrorBlock(readFileSync(c.file, 'utf-8'), kept, c.edition));
      summary.push(`- \`${c.label}\` (from an earlier run) <- ${kept.fetched_from ?? kept.source}`);
      continue;
    }
    const r = await fetchCandidate(c);
    if (!('bytes' in r)) {
      failures++;
      for (const f of r.failures) console.warn(`  ${f}`);
      summary.push(`- :warning: \`${c.label}\` failed: ${r.failures.join('; ')}`);
      continue;
    }

    const sha256 = createHash('sha256').update(r.bytes).digest('hex');
    const key = `${KEY_PREFIX}/${c.category}/${c.id}-${sha256.slice(0, 8)}.pdf`;
    if (objects.has(key)) {
      console.log('  already in the bucket');
    } else if (used + r.bytes.byteLength > budget) {
      overBudget++;
      console.warn(`  skipped: would take the bucket past its ${mb(budget)} MB budget`);
      summary.push(
        `- :warning: \`${c.label}\` skipped: the bucket is at its ${mb(budget)} MB budget`
      );
      continue;
    } else {
      await ctx.s3.write(key, r.bytes, { type: 'application/pdf' });
      objects.set(key, r.bytes.byteLength);
      used += r.bytes.byteLength;
    }

    const mirror: Mirror = {
      url: `${ctx.publicBase}/${key}`,
      sha256,
      retrieved: new Date().toISOString().slice(0, 10),
      source: c.url,
      ...(r.from !== c.url ? { fetched_from: r.from } : {}),
    };
    try {
      writeFileSync(c.file, insertMirrorBlock(readFileSync(c.file, 'utf-8'), mirror, c.edition));
    } catch (err) {
      failures++;
      console.warn(`  uploaded, but could not write YAML: ${(err as Error).message}`);
      summary.push(`- :warning: \`${c.label}\` uploaded to \`${key}\` but YAML not updated`);
      continue;
    }
    console.log(`  -> ${mirror.url}${mirror.fetched_from ? ` (from ${mirror.fetched_from})` : ''}`);
    summary.push(`- \`${c.label}\` (${(r.bytes.byteLength / 1024).toFixed(0)} KB) <- ${r.from}`);
  }

  const report = storageReport(objects, referencedKeys(ctx.publicBase), budget);
  console.log(`\n${report.replace(/\*\*/g, '')}`);
  if (process.env.MIRROR_SUMMARY_FILE && summary.length) {
    appendFileSync(process.env.MIRROR_SUMMARY_FILE, [...summary, '', report].join('\n') + '\n');
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  }
  if (overBudget || used > budget * 0.8) {
    // An Actions annotation, so a nearly full bucket is visible on the run page.
    console.log(
      `::warning::Datasheet mirror at ${mb(used)} of ${mb(budget)} MB` +
        (overBudget ? `; ${overBudget} datasheet(s) skipped` : '') +
        '. Raise MIRROR_BUDGET_MB or clean up unreferenced objects.'
    );
  }
  if (failures) console.warn(`\n${failures} datasheet(s) failed; their YAML was left untouched.`);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
