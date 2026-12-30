/**
 * Datasheet mirror tests: YAML rewriting, plus a full run of the CLI against a
 * local PDF host and a mock S3 (R2) endpoint — proves the pipeline end to end
 * without Cloudflare credentials.
 *
 *   bun run test:unit
 */

import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'child_process';
import { createHash } from 'crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { parse } from 'yaml';
import {
  download,
  findCandidates,
  insertMirrorBlock,
  isPdf,
  keysToDelete,
  referencedKeys,
  type Mirror,
} from '../../scripts/mirror-datasheets';

const MIRROR: Mirror = {
  url: 'https://assets.example/datasheets/pixels/ws2812-0123abcd.pdf',
  sha256: '0123abcd'.repeat(8),
  retrieved: '2026-11-18',
  source: 'https://cdn.example/ws2812.pdf',
};

describe('isPdf', () => {
  const bytes = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'));

  test('accepts %PDF- at the start or after leading junk such as a BOM', () => {
    expect(isPdf(bytes('%PDF-1.7\n'))).toBe(true);
    expect(isPdf(bytes('\xef\xbb\xbf%PDF-1.7\n'))).toBe(true);
  });

  test('rejects HTML, empty bodies and a header past the first 1024 bytes', () => {
    expect(isPdf(bytes('<!DOCTYPE html><p>blocked</p>'))).toBe(false);
    expect(isPdf(new Uint8Array())).toBe(false);
    expect(isPdf(bytes(' '.repeat(1020) + '%PDF-1.7'))).toBe(false);
  });
});

describe('insertMirrorBlock', () => {
  test('inserts after url, before other datasheet keys', () => {
    const yaml = [
      'name: WS2812',
      'datasheet:',
      '  url: https://cdn.example/ws2812.pdf',
      '  discrepancies:',
      '    - something',
      'electrical:',
      '  vcc_voltage: 5V',
      '',
    ].join('\n');
    const out = insertMirrorBlock(yaml, MIRROR);
    const data = parse(out);
    expect(data.datasheet.mirror).toEqual(MIRROR);
    expect(data.datasheet.discrepancies).toEqual(['something']);
    expect(data.electrical.vcc_voltage).toBe('5V');
    expect(out).toContain("    retrieved: '2026-11-18'");
    // Untouched lines stay byte-identical
    expect(
      out.split('\n').filter((l) => !l.startsWith('  mirror') && !l.startsWith('    '))
    ).toEqual(yaml.split('\n').filter((l) => !l.startsWith('    ')));
  });

  test('replaces an existing mirror block', () => {
    const first = insertMirrorBlock(
      'datasheet:\n  url: https://a.example/x.pdf\nname: X\n',
      MIRROR
    );
    const second = insertMirrorBlock(first, {
      ...MIRROR,
      sha256: 'f'.repeat(64),
      fetched_from: 'https://b.example/x.pdf',
    });
    const data = parse(second);
    expect(data.datasheet.mirror.sha256).toBe('f'.repeat(64));
    expect(data.datasheet.mirror.fetched_from).toBe('https://b.example/x.pdf');
    expect(second.match(/mirror:/g)?.length).toBe(1);
    expect(data.name).toBe('X');
  });

  test('works on CRLF files', () => {
    const yaml = 'name: X\r\ndatasheet:\r\n  url: https://a.example/x.pdf\r\nprice: 1\r\n';
    const data = parse(insertMirrorBlock(yaml, MIRROR));
    expect(data.datasheet.mirror.url).toBe(MIRROR.url);
    expect(data.price).toBe(1);
  });

  test('goes after the facts about the primary; other editions are left alone', () => {
    const yaml = [
      'name: TM1814',
      'datasheet:',
      '  url: https://maker.example/tm1814-zh.pdf',
      '  version: V1.2',
      '  language:',
      '    - zh-CN',
      '    - en',
      "  date: '2019-03'",
      '  sources:',
      '    - url: https://shop.example/tm1814-zh.pdf',
      '      host: distributor',
      '  editions:',
      '    - url: https://strips.example/tm1814-en.pdf',
      '      version: V1.0',
      '      language: en',
      '      host: community',
      'electrical:',
      '  supply_voltage: 5V',
      '',
    ].join('\n');
    const out = insertMirrorBlock(yaml, MIRROR);
    const data = parse(out);
    expect(Object.keys(data.datasheet)).toEqual([
      'url',
      'version',
      'language',
      'date',
      'mirror',
      'sources',
      'editions',
    ]);
    expect(data.datasheet.mirror).toEqual(MIRROR);
    // Nothing but the six mirror lines was added
    const added = out.split('\n').filter((line) => !yaml.split('\n').includes(line));
    expect(added.map((line) => line.trim().split(':')[0])).toEqual([
      'mirror',
      'url',
      'sha256',
      'retrieved',
      'source',
    ]);
    // Replacing it later touches nothing else either
    const again = insertMirrorBlock(out, { ...MIRROR, retrieved: '2026-12-10' });
    expect(again.replace("'2026-12-10'", "'2026-11-18'")).toBe(out);
  });

  // One edition with facts, folded notes and its own sources; one bare
  const EDITIONS = [
    'name: TM1814',
    'datasheet:',
    '  url: https://maker.example/tm1814-zh.pdf',
    '  sources:',
    '    - url: https://shop.example/tm1814-zh.pdf',
    '      host: distributor',
    '  editions: # older ones',
    '    - url: https://strips.example/tm1814-en.pdf',
    '      version: V1.0',
    '      host: community',
    '      notes: >-',
    '        mirror: not the key, just a note',
    '        on two lines',
    '      sources:',
    '        - url: https://other.example/tm1814-en.pdf',
    '          host: community',
    '    - url: https://maker.example/tm1814-v1.1.pdf',
    '      host: manufacturer',
    '      notes: Earlier revision',
    '  discrepancies:',
    '    - something',
    'electrical:',
    '  supply_voltage: 5V',
    '',
  ].join('\n');
  const FIRST = { ...MIRROR, source: 'https://strips.example/tm1814-en.pdf' };
  const SECOND = { ...MIRROR, source: 'https://maker.example/tm1814-v1.1.pdf' };

  test('an edition gets its own block: after its facts, before its sources', () => {
    const out = insertMirrorBlock(EDITIONS, FIRST, 0);
    const { datasheet } = parse(out);
    expect(datasheet.mirror).toBeUndefined();
    expect(datasheet.editions[0].mirror).toEqual(FIRST);
    expect(datasheet.editions[1].mirror).toBeUndefined();
    expect(Object.keys(datasheet.editions[0])).toEqual([
      'url',
      'version',
      'host',
      'notes',
      'mirror',
      'sources',
    ]);
    // Without the block, the file is what it was
    expect(out.replace(/ {6}mirror:\n( {8}.*\n){4}/, '')).toBe(EDITIONS);
  });

  test('the last edition, then the first, then the primary: each lands on its own', () => {
    let out = insertMirrorBlock(EDITIONS, SECOND, 1);
    out = insertMirrorBlock(out, FIRST, 0);
    out = insertMirrorBlock(out, MIRROR);
    const { datasheet, electrical } = parse(out);
    expect(datasheet.mirror).toEqual(MIRROR);
    expect(datasheet.editions.map((e: { mirror: Mirror }) => e.mirror)).toEqual([FIRST, SECOND]);
    expect(datasheet.discrepancies).toEqual(['something']);
    expect(electrical).toEqual({ supply_voltage: '5V' });
    // Replacing one later changes nothing else
    const again = insertMirrorBlock(out, { ...SECOND, retrieved: '2026-12-25' }, 1);
    expect(again.replace("'2026-12-25'", "'2026-11-18'")).toBe(out);
    expect(again.match(/^ +mirror:$/gm)).toHaveLength(3);
  });

  test('an edition in a CRLF file, and one that ends the file', () => {
    const crlf = EDITIONS.replace(/\n/g, '\r\n');
    expect(parse(insertMirrorBlock(crlf, SECOND, 1)).datasheet.editions[1].mirror).toEqual(SECOND);
    const last = EDITIONS.slice(0, EDITIONS.indexOf('  discrepancies:'));
    expect(parse(insertMirrorBlock(last, SECOND, 1)).datasheet.editions[1].mirror).toEqual(SECOND);
  });

  test('refuses an edition that is not there, or is another document', () => {
    expect(() => insertMirrorBlock(EDITIONS, SECOND, 2)).toThrow('item 2');
    expect(() => insertMirrorBlock(EDITIONS, SECOND, 0)).toThrow('could not place');
    expect(() =>
      insertMirrorBlock('datasheet:\n  url: https://a.example/x.pdf\n', MIRROR, 0)
    ).toThrow('editions');
  });

  test('refuses flow-style or missing datasheet blocks', () => {
    expect(() => insertMirrorBlock('name: X\n', MIRROR)).toThrow();
    expect(() =>
      insertMirrorBlock('datasheet: { url: https://a.example/x.pdf }\n', MIRROR)
    ).toThrow();
  });
});

const PDF = Buffer.from('%PDF-1.4\n% test datasheet\n%%EOF\n');
const SHA = createHash('sha256').update(PDF).digest('hex');
const key = (id: string) => `datasheets/pixels/${id}-${SHA.slice(0, 8)}.pdf`;
const EN_PDF = Buffer.from('%PDF-1.4\n% test datasheet, English V1.0\n%%EOF\n');
const EN_SHA = createHash('sha256').update(EN_PDF).digest('hex');
const enKey = (id: string) => `datasheets/pixels/${id}-${EN_SHA.slice(0, 8)}.pdf`;
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

type Run = (
  env?: Record<string, string>,
  ...args: string[]
) => Promise<{ code: number; out: string }>;

/**
 * A datasheet host (/ok.pdf and /alt.pdf work, /en.pdf is another document,
 * /dead.pdf 404s, /html.pdf is an HTML interstitial), a mock S3 that stores PUTs and answers ListObjectsV2
 * (pre-filled from `seed`, key → size), and a temp database with four pixels.
 */
async function withFixture(
  seed: Record<string, number>,
  body: (f: {
    dir: string;
    pixels: string;
    base: string;
    puts: { path: string; bytes: number; type: string | null }[];
    stored: Map<string, number>;
    run: Run;
  }) => Promise<void>
) {
  const host = Bun.serve({
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === '/ok.pdf' || path === '/alt.pdf') return new Response(PDF);
      if (path === '/en.pdf') return new Response(EN_PDF);
      if (path === '/html.pdf') return new Response('<!DOCTYPE html><p>blocked</p>');
      return new Response('nope', { status: 404 });
    },
  });
  const stored = new Map<string, number>(Object.entries(seed));
  const puts: { path: string; bytes: number; type: string | null }[] = [];
  const s3 = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (req.method === 'PUT') {
        const bytes = new Uint8Array(await req.arrayBuffer());
        puts.push({
          path: url.pathname,
          bytes: bytes.byteLength,
          type: req.headers.get('content-type'),
        });
        stored.set(url.pathname.replace(/^\/bucket\//, ''), bytes.byteLength);
        return new Response('', { status: 200, headers: { ETag: '"abc"' } });
      }
      if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
        const prefix = url.searchParams.get('prefix') ?? '';
        const hits = [...stored].filter(([k]) => k.startsWith(prefix));
        const contents = hits
          .map(
            ([k, size]) =>
              `<Contents><Key>${xml(k)}</Key><LastModified>2026-11-18T00:00:00.000Z</LastModified>` +
              `<ETag>"abc"</ETag><Size>${size}</Size><StorageClass>STANDARD</StorageClass></Contents>`
          )
          .join('');
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?>` +
            `<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">` +
            `<Name>bucket</Name><Prefix>${xml(prefix)}</Prefix><KeyCount>${hits.length}</KeyCount>` +
            `<MaxKeys>1000</MaxKeys><IsTruncated>false</IsTruncated>${contents}</ListBucketResult>`,
          { headers: { 'Content-Type': 'application/xml' } }
        );
      }
      if (req.method === 'DELETE') {
        stored.delete(url.pathname.replace(/^\/bucket\//, ''));
        return new Response(null, { status: 204 });
      }
      return new Response('', { status: 200 });
    },
  });

  const dir = mkdtempSync(join(tmpdir(), 'mirror-test-'));
  try {
    const pixels = join(dir, 'database', 'pixels');
    mkdirSync(pixels, { recursive: true });
    const base = `http://localhost:${host.port}`;
    writeFileSync(
      join(pixels, 'good.yaml'),
      `name: Good\ndatasheet:\n  url: ${base}/ok.pdf\nprice: 1\n`
    );
    writeFileSync(
      join(pixels, 'fallback.yaml'),
      `name: Fallback\ndatasheet:\n  url: ${base}/dead.pdf\n  sources:\n    - url: ${base}/html.pdf\n      host: distributor\n    - url: ${base}/alt.pdf\n      host: community\n`
    );
    writeFileSync(
      join(pixels, 'broken.yaml'),
      `name: Broken\ndatasheet:\n  url: ${base}/dead.pdf\n`
    );
    writeFileSync(join(pixels, 'none.yaml'), 'name: None\n');

    const script = resolve(import.meta.dirname, '../../scripts/mirror-datasheets.ts');
    const run: Run = async (extra = {}, ...args) => {
      const env = {
        ...process.env,
        R2_ACCOUNT_ID: 'test',
        R2_ACCESS_KEY_ID: 'key',
        R2_SECRET_ACCESS_KEY: 'secret',
        R2_BUCKET: 'bucket',
        R2_ENDPOINT: `http://localhost:${s3.port}`,
        R2_PUBLIC_BASE_URL: 'https://assets.example/',
        MIRROR_SUMMARY_FILE: join(dir, 'summary.md'),
        GITHUB_STEP_SUMMARY: '',
        MIRROR_BUDGET_MB: '',
        ...extra,
      };
      // Async spawn: the mock servers live on this event loop.
      const proc = Bun.spawn(['bun', script, ...args], { cwd: dir, env, stdout: 'pipe' });
      const out = await new Response(proc.stdout).text();
      return { code: await proc.exited, out };
    };
    await body({ dir, pixels, base, puts, stored, run });
  } finally {
    host.stop(true);
    s3.stop(true);
    rmSync(dir, { recursive: true, force: true });
  }
}

// A host that sends its headers and a first chunk, then nothing. /once.pdf does
// so for the first request only.
const STALLING_HOST = `
  let requests = 0;
  const host = Bun.serve({
    port: 0,
    fetch(req) {
      if (new URL(req.url).pathname === '/once.pdf' && ++requests > 1)
        return new Response('%PDF-1.4 whole');
      return new Response(new ReadableStream({ start: (s) => s.enqueue(Buffer.from('%PDF-1.4')) }));
    },
  });
  console.log(host.port);
`;

describe('download', () => {
  test('a stalled body is retried, and then a failure: it never throws', async () => {
    // Its own process: the curl retry blocks this one
    const host = Bun.spawn(['bun', '-e', STALLING_HOST], { stdout: 'pipe' });
    try {
      const { value } = await host.stdout.getReader().read();
      const base = `http://localhost:${new TextDecoder().decode(value).trim()}`;
      expect(await download(`${base}/once.pdf`, 1000)).toMatchObject({ ok: true });
      expect(await download(`${base}/stall.pdf`, 1000)).toMatchObject({ ok: false });
    } finally {
      host.kill();
      await host.exited;
    }
  });
});

// Other editions (datasheet.editions) are different documents from the one at
// datasheet.url: each is mirrored from its own url and its own sources, and
// never stands in for the primary.
const editionYaml = (base: string, primary: string, edition = 'en.pdf', source?: string) =>
  [
    'name: Editions',
    'datasheet:',
    `  url: ${base}/${primary}`,
    '  version: V1.2',
    '  language: zh-CN',
    '  editions:',
    `    - url: ${base}/${edition}`,
    '      version: V1.0',
    '      language: en',
    '      host: community',
    '      notes: English translation',
    ...(source
      ? ['      sources:', `        - url: ${base}/${source}`, '          host: community']
      : []),
    'price: 1',
    '',
  ].join('\n');

describe('mirror-datasheets and other editions', () => {
  test('primaries come first, then editions, each with its own sources', async () => {
    await withFixture({}, async ({ dir, pixels, base }) => {
      writeFileSync(
        join(pixels, 'a-both.yaml'),
        editionYaml(base, 'dead.pdf', 'html.pdf', 'en.pdf')
      );
      const candidates = findCandidates(join(dir, 'database'));
      expect(candidates.map((c) => c.label)).toEqual([
        'pixels/a-both',
        'pixels/broken',
        'pixels/fallback',
        'pixels/good',
        'pixels/a-both (V1.0 · English)',
      ]);
      expect(candidates[0]).toMatchObject({ url: `${base}/dead.pdf`, fallbacks: [] });
      expect(candidates[0]!.edition).toBeUndefined();
      expect(candidates.at(-1)).toMatchObject({
        id: 'a-both',
        url: `${base}/html.pdf`,
        fallbacks: [`${base}/en.pdf`],
        edition: 0,
      });
    });
  });

  test('an edition is not a fallback for the primary', async () => {
    await withFixture({}, async ({ dir, pixels, base, puts, run }) => {
      writeFileSync(join(pixels, 'dead-primary.yaml'), editionYaml(base, 'dead.pdf'));
      const res = await run({}, '--only', 'pixels/dead-primary');
      expect(res.code).toBe(0);
      // The edition is stored as itself; the primary still has no copy
      expect(puts.map((p) => p.path)).toEqual([`/bucket/${enKey('dead-primary')}`]);
      const { datasheet } = parse(readFileSync(join(pixels, 'dead-primary.yaml'), 'utf-8'));
      expect(datasheet.mirror).toBeUndefined();
      expect(datasheet.editions[0].mirror).toMatchObject({ source: `${base}/en.pdf` });
      const summary = readFileSync(join(dir, 'summary.md'), 'utf-8');
      expect(summary).toContain(':warning: `pixels/dead-primary` failed');
      expect(summary).toContain('- `pixels/dead-primary (V1.0 · English)` (');
    });
  });

  test('nor is the primary a fallback for an edition', async () => {
    await withFixture({}, async ({ pixels, base, puts, run }) => {
      writeFileSync(join(pixels, 'dead-edition.yaml'), editionYaml(base, 'ok.pdf', 'dead.pdf'));
      const res = await run({}, '--only', 'pixels/dead-edition');
      expect(res.code).toBe(0);
      expect(puts.map((p) => p.path)).toEqual([`/bucket/${key('dead-edition')}`]);
      const { datasheet } = parse(readFileSync(join(pixels, 'dead-edition.yaml'), 'utf-8'));
      expect(datasheet.mirror).toMatchObject({ sha256: SHA });
      expect(datasheet.editions[0].mirror).toBeUndefined();
    });
  });

  test('both documents are mirrored once, and count as referenced', async () => {
    await withFixture({}, async ({ dir, pixels, base, puts, run }) => {
      // The edition's own link is dead; its other host has the file
      const before = editionYaml(base, 'ok.pdf', 'dead.pdf', 'en.pdf');
      writeFileSync(join(pixels, 'both.yaml'), before);
      const res = await run({}, '--only', 'pixels/both');
      expect(res.code).toBe(0);
      expect(puts.map((p) => p.path)).toEqual([
        `/bucket/${key('both')}`,
        `/bucket/${enKey('both')}`,
      ]);

      const after = readFileSync(join(pixels, 'both.yaml'), 'utf-8');
      const { datasheet } = parse(after);
      expect(datasheet.mirror).toMatchObject({ sha256: SHA, source: `${base}/ok.pdf` });
      expect(datasheet.mirror.fetched_from).toBeUndefined();
      expect(datasheet.editions[0].mirror).toMatchObject({
        url: `https://assets.example/${enKey('both')}`,
        sha256: EN_SHA,
        source: `${base}/dead.pdf`,
        fetched_from: `${base}/en.pdf`,
      });
      // Only the two mirror blocks were added
      expect(
        after
          .replace(/^ {2}mirror:\n( {4}.*\n){4}/m, '')
          .replace(/^ {6}mirror:\n( {8}.*\n){5}/m, '')
      ).toBe(before);

      const keys = referencedKeys('https://assets.example', join(dir, 'database'));
      expect([...keys].sort()).toEqual([key('both'), enKey('both')].sort());
      expect(res.out).not.toContain('no longer referenced');

      // The next run has nothing to do for either
      const dry = await run({}, '--dry-run', '--only', 'pixels/both');
      expect(dry.out).toContain('0 datasheet(s) to mirror');
    });
  });

  test('a nearly full bucket keeps its room for primaries', async () => {
    await withFixture({}, async ({ dir, pixels, base, puts, run }) => {
      writeFileSync(join(pixels, 'a-both.yaml'), editionYaml(base, 'ok.pdf'));
      // Room for the three primaries that download, not for the edition too
      const budgetMb = String((PDF.byteLength * 3 + 10) / (1024 * 1024));
      const res = await run({ MIRROR_BUDGET_MB: budgetMb });
      expect(res.code).toBe(0);
      expect(puts.map((p) => p.path)).toEqual(
        ['a-both', 'fallback', 'good'].map((id) => `/bucket/${key(id)}`)
      );
      expect(readFileSync(join(dir, 'summary.md'), 'utf-8')).toContain(
        ':warning: `pixels/a-both (V1.0 · English)` skipped'
      );
    });
  });
});

describe('keysToDelete', () => {
  const objects = new Map([
    ['datasheets/a-1.pdf', 1],
    ['datasheets/a-2.pdf', 1],
  ]);
  const referenced = new Set(['datasheets/a-2.pdf']);

  test('takes unreferenced stored keys, once each', () => {
    expect(keysToDelete('datasheets/a-1.pdf\n datasheets/a-1.pdf ', objects, referenced)).toEqual([
      'datasheets/a-1.pdf',
    ]);
  });

  test('one wrong key stops all of it', () => {
    const ask = (keys: string) => () => keysToDelete(keys, objects, referenced);
    expect(ask('datasheets/a-1.pdf datasheets/a-2.pdf')).toThrow('an entry references it');
    expect(ask('datasheets/a-1.pdf datasheets/b.pdf')).toThrow('not in the bucket');
    expect(ask('  ')).toThrow('no keys given');
  });
});

describe('mirror-datasheets CLI (mock R2)', () => {
  test('--delete removes what no entry references, and nothing else', async () => {
    const old = 'datasheets/pixels/old-deadbeef.pdf';
    const seed = { [key('good')]: PDF.byteLength, [old]: 1000 };
    await withFixture(seed, async ({ puts, stored, run }) => {
      expect((await run({}, '--only', 'pixels/good')).code).toBe(0);
      const refused = await run({}, '--delete', `${old} ${key('good')}`);
      expect(refused.code).toBe(1);
      expect([...stored.keys()].sort()).toEqual([key('good'), old].sort());

      const res = await run({}, '--delete', old);
      expect(res.code).toBe(0);
      expect(res.out).toContain(`deleted ${old}`);
      expect(res.out).toContain('1 deleted. Storage: 1 PDFs');
      expect([...stored.keys()]).toEqual([key('good')]);
      expect(puts).toEqual([]);
    });
  });

  test('uploads, falls back to sources, skips stored objects, reports storage', async () => {
    // `good` is already in the bucket (same bytes, same key); `old` is a stale
    // version that no entry references any more.
    const seed = { [key('good')]: PDF.byteLength, 'datasheets/pixels/old-deadbeef.pdf': 1000 };
    await withFixture(seed, async ({ dir, pixels, base, puts, run }) => {
      const res = await run({ GITHUB_STEP_SUMMARY: join(dir, 'step.md') });
      expect(res.code).toBe(0);

      // Content-addressed: the stored copy of `good` isn't uploaded again
      expect(puts.map((p) => p.path)).toEqual([`/bucket/${key('fallback')}`]);
      expect(puts[0]).toMatchObject({ bytes: PDF.byteLength, type: 'application/pdf' });

      const good = parse(readFileSync(join(pixels, 'good.yaml'), 'utf-8'));
      expect(good.datasheet.mirror).toMatchObject({
        url: `https://assets.example/${key('good')}`,
        sha256: SHA,
        source: `${base}/ok.pdf`,
      });
      expect(good.datasheet.mirror.fetched_from).toBeUndefined();
      expect(good.price).toBe(1);

      const fb = parse(readFileSync(join(pixels, 'fallback.yaml'), 'utf-8'));
      expect(fb.datasheet.mirror.source).toBe(`${base}/dead.pdf`);
      expect(fb.datasheet.mirror.fetched_from).toBe(`${base}/alt.pdf`);
      expect(fb.datasheet.sources).toHaveLength(2);

      // Failed downloads leave the YAML alone
      expect(readFileSync(join(pixels, 'broken.yaml'), 'utf-8')).not.toContain('mirror:');
      const summary = readFileSync(join(dir, 'summary.md'), 'utf-8');
      expect(summary).toContain(':warning: `pixels/broken`');

      // Storage report: good + fallback + old, and old is unreferenced
      expect(summary).toContain('**Storage:** 3 PDFs');
      expect(summary).toContain('1 of them (0.0 MB) are no longer referenced');
      expect(readFileSync(join(dir, 'step.md'), 'utf-8')).toContain('**Storage:** 3 PDFs');
      expect(res.out).not.toContain('::warning::');

      // Mirrored entries are skipped next time; only the still-broken one remains
      const dry = await run({}, '--dry-run');
      expect(dry.out).toContain('1 datasheet(s) to mirror');
      expect(dry.out).toContain('pixels/broken');
    });
  });

  test('--carry keeps what an unmerged run made, for the same URL only', async () => {
    await withFixture({}, async ({ dir, pixels, base, puts, run }) => {
      const good = join(pixels, 'good.yaml');
      const fallback = join(pixels, 'fallback.yaml');
      const before = readFileSync(good, 'utf-8');
      const git = (...args: string[]) => {
        const id = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
        const r = spawnSync('git', [...id, ...args], { cwd: dir, encoding: 'utf8' });
        if (r.status !== 0) throw new Error(r.stderr);
      };
      expect((await run()).code).toBe(0);
      const mirrored = readFileSync(good, 'utf-8');
      git('init', '-q');
      git('add', 'database');
      git('commit', '-q', '-m', 'mirrors nobody merged');

      // Back to master's YAML, where one entry has moved on to another document
      writeFileSync(good, before);
      writeFileSync(fallback, `name: Fallback\ndatasheet:\n  url: ${base}/gone.pdf\n`);
      const uploads = puts.length;
      const res = await run({}, '--carry', 'HEAD');
      expect(res.code).toBe(0);
      expect(res.out).toContain('1 already mirrored on HEAD');
      expect(readFileSync(good, 'utf-8')).toBe(mirrored);
      expect(readFileSync(fallback, 'utf-8')).not.toContain('mirror:');
      expect(puts).toHaveLength(uploads);
      const summary = readFileSync(join(dir, 'summary.md'), 'utf-8');
      expect(summary).toContain('`pixels/good` (from an earlier run)');
    });
  });

  test('stops uploading at the storage budget', async () => {
    await withFixture({}, async ({ dir, pixels, puts, run }) => {
      // Room for one test PDF, not two. Files run in name order: broken
      // (fails), fallback (uploaded), good (over budget).
      const budgetMb = String((PDF.byteLength * 1.5) / (1024 * 1024));
      const res = await run({ MIRROR_BUDGET_MB: budgetMb });
      expect(res.code).toBe(0);
      expect(puts.map((p) => p.path)).toEqual([`/bucket/${key('fallback')}`]);
      const fb = parse(readFileSync(join(pixels, 'fallback.yaml'), 'utf-8'));
      expect(fb.datasheet.mirror).toBeDefined();
      expect(readFileSync(join(pixels, 'good.yaml'), 'utf-8')).not.toContain('mirror:');
      const summary = readFileSync(join(dir, 'summary.md'), 'utf-8');
      expect(summary).toContain(':warning: `pixels/good` skipped');
      expect(res.out).toContain('::warning::Datasheet mirror at');
      expect(res.out).toContain('1 datasheet(s) skipped');
    });
  });
});
