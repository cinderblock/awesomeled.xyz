#!/usr/bin/env bun
/**
 * Validate all database YAML files against their JSON schemas.
 *
 * Every entry must match its category schema in database/_schema (formats
 * included: `uri` and `date` are enforced via ajv-formats) and every
 * cross-reference must resolve. Each category's `_example.yaml` (multi-document
 * contributor documentation) is validated too, so the examples can't drift
 * from the schema; their refs are illustrative, so cross-refs aren't checked.
 * Datasheet blocks get the consistency checks in app/lib/datasheet.ts, in
 * entries and examples alike. The pixel protocols (database/protocols) are
 * checked the same way, and against the parts that name them: ids exist, every
 * protocol has a part, and a part's clocking and bits per pixel fit.
 *
 *   bun run validate                 # validate everything
 *   bun run validate controllers     # only one category folder
 */

import { readFileSync, readdirSync, existsSync, statSync } from 'fs';
import { join } from 'path';
import { parse, parseAllDocuments } from 'yaml';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import sharp from 'sharp';
import type { Protocol } from '../app/lib/protocols/types';
import type { BaseEntry } from '../app/lib/types';
import { buildRelationGraph, protocolIds, type DanglingRef } from '../app/lib/relations';
import { USD_PER } from '../app/lib/currency';
import { priceOptions } from '../app/lib/price-options';
import { checkDatasheet } from '../app/lib/datasheet';

const DB_DIR = 'database';
const SCHEMA_DIR = 'database/_schema';

// Folder name -> schema file
const FOLDER_SCHEMAS: Record<string, string> = {
  controllers: 'controller.json',
  pixels: 'pixel.json',
  'pixel-ics': 'pixel-ic.json',
  'pattern-drivers': 'pattern-driver.json',
  connectors: 'connector.json',
  microboards: 'microboard.json',
  'level-converters': 'level-converter.json',
  adapters: 'adapter.json',
  'drive-libraries': 'drive-library.json',
  'pixel-decoders': 'pixel-decoder.json',
  'diffusive-materials': 'diffusive-material.json',
  'commercial-systems': 'commercial-system.json',
  'power-supplies': 'power-supply.json',
  fuses: 'fuse.json',
  wire: 'wire.json',
  protocols: 'protocol.json',
};

// Reference data that entries point at, not a category of products
const PROTOCOLS = 'protocols';

/**
 * The keys of `sources` and `unconfirmed` (common.json) must name a field the
 * entry actually has: catches typos and provenance left behind when a field
 * is removed or renamed.
 */
function checkFieldPaths(
  data: Record<string, unknown>,
  about: 'sources' | 'unconfirmed'
): string[] {
  const map = data?.[about];
  if (!map || typeof map !== 'object') return [];
  const problems: string[] = [];
  for (const path of Object.keys(map)) {
    const value = path
      .split('.')
      .reduce<unknown>(
        (v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined),
        data
      );
    if (value == null) problems.push(`${about} "${path}": the entry has no such field`);
  }
  return problems;
}

/**
 * `measurements` (common.json#/definitions/measurements): each key must name
 * a field the entry has (the datasheet value the measurement sits beside), and
 * each measured value must fit that field's schema: the entry, with the field
 * swapped for the measured value, must still validate.
 */
function checkMeasurements(
  data: Record<string, unknown>,
  validate: (d: unknown) => boolean,
  errorsOf: () => { instancePath: string; message?: string }[]
): string[] {
  const measurements = data?.measurements;
  if (!measurements || typeof measurements !== 'object') return [];
  const problems: string[] = [];
  for (const [path, list] of Object.entries(measurements)) {
    const keys = path.split('.');
    const value = keys.reduce<unknown>(
      (v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined),
      data
    );
    if (value == null) {
      problems.push(`measurements "${path}": the entry has no such field`);
      continue;
    }
    if (!Array.isArray(list)) continue; // the schema reports it
    list.forEach((m, i) => {
      if (!m || typeof m !== 'object' || !('value' in m)) return; // the schema reports it
      const copy = structuredClone(data);
      delete copy.measurements;
      const parent = keys
        .slice(0, -1)
        .reduce((v, k) => (v as Record<string, unknown>)[k], copy as unknown) as Record<
        string,
        unknown
      >;
      parent[keys[keys.length - 1]!] = (m as { value: unknown }).value;
      if (!validate(copy)) {
        const why = errorsOf()
          .map((e) => `${e.instancePath || '/'} ${e.message ?? ''}`.trim())
          .join('; ');
        problems.push(`measurements "${path}"[${i}]: the value doesn't fit the field (${why})`);
      }
    });
  }
  return problems;
}

/**
 * Every `currency` used in a price must have a rate in app/lib/currency.ts:
 * without one the price can't be converted, so it sorts with the blanks and
 * filters drop it (an INR price did exactly that and broke the table e2e).
 */
function checkCurrencies(data: unknown, path = ''): string[] {
  if (!data || typeof data !== 'object') return [];
  const problems: string[] = [];
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    const p = path ? `${path}.${k}` : k;
    if (k === 'currency' && typeof v === 'string' && USD_PER[v] == null) {
      problems.push(`${p} "${v}": no rate in app/lib/currency.ts USD_PER`);
    } else if (v && typeof v === 'object') {
      problems.push(...checkCurrencies(v, p));
    }
  }
  return problems;
}

/**
 * A pixel's own `clocked` and `pixel_size_bits` must fit the protocol it names.
 * A mismatch means one of the two was misread: go back to the datasheet.
 * (That the id exists is checked with the other references.)
 */
function checkProtocol(entry: BaseEntry, protocols: Map<string, Protocol>): string[] {
  const data = entry.data as { clocked?: unknown; pixel_size_bits?: unknown } | null | undefined;
  const taken = protocolIds(entry).flatMap((id) => protocols.get(id) ?? []);
  if (!data || taken.length === 0) return [];
  const names = taken.map((p) => p.id).join(', ');
  const problems: string[] = [];

  const clocked = taken.some((p) => p.signal === 'clocked');
  if (typeof data.clocked === 'boolean' && data.clocked !== clocked) {
    problems.push(
      `data.clocked is ${data.clocked}, but ${names} is ${clocked ? '' : 'not '}clocked`
    );
  }

  const bits = data.pixel_size_bits;
  if (typeof bits === 'number') {
    const slot = taken.find((p) => p.frame?.slot_bits)?.frame?.slot_bits;
    const allowed = taken.map((p) => p.frame?.pixel_bits);
    if (slot) {
      if (bits % slot !== 0) {
        problems.push(
          `data.pixel_size_bits is ${bits}, not a whole number of ${names} slots (${slot})`
        );
      }
    } else if (allowed.every((b) => b != null) && !allowed.flat().includes(bits)) {
      problems.push(
        `data.pixel_size_bits is ${bits}, but ${names} takes ${allowed.flat().join(' or ')}`
      );
    }
  }
  return problems;
}

/** The versions a price lists are told apart by name, so names can't repeat. */
function checkPriceOptions(price: unknown): string[] {
  const names = (priceOptions(price) ?? []).map((o) => o.name.toLowerCase());
  const repeated = names.filter((name, i) => names.indexOf(name) !== i);
  return repeated.map((name) => `price: two versions are named "${name}"`);
}

/**
 * Parse every entry in every category up front: cross-references are checked
 * against the whole database even when validating a single category.
 * Unparseable files map to their error message instead of an entry.
 */
const IMG_DIR = join('public', 'database-images');
// scripts/crop-image.ts targets ≤1200 px and ≤200 KB; allow some slack before failing.
const IMG_MAX_EDGE = 1200;
const IMG_MAX_BYTES = 256 * 1024;
const posix = (p: string) => p.split('\\').join('/');

/**
 * Image checks for one entry: every referenced file exists, is a processed WebP
 * within budget, and carries attribution ({file, source, credit}). Collects the
 * referenced paths for the orphan check.
 */
async function checkImages(
  folder: string,
  data: Record<string, unknown>,
  referenced: Set<string>
): Promise<string[]> {
  const problems: string[] = [];
  const items: unknown[] = [];
  if (data.image != null) items.push(data.image);
  if (Array.isArray(data.images)) items.push(...data.images);
  for (const item of items) {
    const obj = typeof item === 'string' ? { file: item } : (item as Record<string, unknown>);
    const file = typeof obj?.file === 'string' ? obj.file : null;
    if (!file) continue; // the schema reports shape problems
    const rel = posix(join(IMG_DIR, folder, file));
    referenced.add(rel);
    if (!obj.source || !obj.credit) {
      problems.push(`image "${file}": needs source + credit attribution (bun run add-image)`);
    }
    if (!file.endsWith('.webp')) {
      problems.push(`image "${file}": must be a WebP processed by scripts/crop-image.ts`);
    }
    if (!existsSync(rel)) {
      problems.push(`image "${file}": missing ${rel}`);
      continue;
    }
    const bytes = statSync(rel).size;
    if (bytes > IMG_MAX_BYTES) {
      problems.push(
        `image "${file}": ${Math.round(bytes / 1024)} KB (max ${IMG_MAX_BYTES / 1024} KB)`
      );
    }
    const meta = await sharp(rel).metadata();
    if (Math.max(meta.width ?? 0, meta.height ?? 0) > IMG_MAX_EDGE) {
      problems.push(`image "${file}": ${meta.width}x${meta.height} (max ${IMG_MAX_EDGE}px edge)`);
    }
  }
  return problems;
}

/** Image files no entry references (left behind by renames, merges, removals). */
function findOrphanImages(referenced: Set<string>): string[] {
  if (!existsSync(IMG_DIR)) return [];
  const orphans: string[] = [];
  for (const folder of readdirSync(IMG_DIR)) {
    const dir = join(IMG_DIR, folder);
    if (!statSync(dir).isDirectory()) continue;
    for (const file of readdirSync(dir)) {
      const rel = posix(join(dir, file));
      if (!referenced.has(rel)) orphans.push(rel);
    }
  }
  return orphans;
}

function loadAll(folders: string[]): Map<string, Map<string, BaseEntry | Error>> {
  const all = new Map<string, Map<string, BaseEntry | Error>>();
  for (const folder of folders) {
    const files = new Map<string, BaseEntry | Error>();
    for (const file of readdirSync(join(DB_DIR, folder))) {
      if (!file.endsWith('.yaml') || file.startsWith('_')) continue;
      try {
        files.set(file, parse(readFileSync(join(DB_DIR, folder, file), 'utf-8')));
      } catch (e) {
        files.set(file, e instanceof Error ? e : new Error('parse error'));
      }
    }
    all.set(folder, files);
  }
  return all;
}

/**
 * One board belongs in one hardware folder: a shield is easily added as a
 * controller when it is already an adapter. (Software may share a board's name.)
 */
const ONE_FOLDER = ['controllers', 'adapters', 'microboards'];

function checkFiledTwice(folder: string, entry: BaseEntry, db: Map<string, BaseEntry[]>): string[] {
  if (!ONE_FOLDER.includes(folder)) return [];
  const key = (e: BaseEntry) => String(e.name).trim().toLowerCase();
  return ONE_FOLDER.filter((other) => other !== folder).flatMap((other) =>
    (db.get(other) ?? [])
      .filter((e) => key(e) === key(entry))
      .map((e) => `same name as ${other}/${e.id}: keep one of the two entries`)
  );
}

async function main() {
  const only = process.argv[2]; // optional category filter
  const today = new Date().toISOString().slice(0, 10);
  // strict:false tolerates non-validation keywords in the schemas; formats
  // (uri, date) are real checks via ajv-formats.
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);

  // Register shared definitions so cross-schema $refs (common.json#/...) resolve
  ajv.addSchema(JSON.parse(readFileSync(join(SCHEMA_DIR, 'common.json'), 'utf-8')));

  let total = 0;
  let valid = 0;
  let errored = 0;
  const referencedImages = new Set<string>();

  const folders = readdirSync(DB_DIR).filter(
    (f) => !f.startsWith('_') && existsSync(join(DB_DIR, f, '.')) && FOLDER_SCHEMAS[f]
  );
  const all = loadAll(folders);

  // Cross-reference checks beyond what JSON Schema can express, using the same
  // relationship graph the site renders (app/lib/relations.ts): every
  // `related[].ref` and `outputs.connector.ref` must point at an existing
  // entry.
  const db = new Map<string, BaseEntry[]>();
  for (const [folder, files] of all) {
    const entries: BaseEntry[] = [];
    for (const [file, data] of files) {
      if (data && !(data instanceof Error) && typeof data === 'object') {
        entries.push({ ...data, id: file.replace(/\.yaml$/, '') });
      }
    }
    db.set(folder, entries);
  }
  const protocols = (db.get(PROTOCOLS) ?? []) as Protocol[];
  const protocolById = new Map(protocols.map((p) => [p.id, p]));
  db.delete(PROTOCOLS);
  const graph = buildRelationGraph(db, protocols);
  const danglingByEntry = new Map<string, DanglingRef[]>();
  for (const d of graph.dangling) {
    if (!danglingByEntry.has(d.from)) danglingByEntry.set(d.from, []);
    danglingByEntry.get(d.from)!.push(d);
  }

  for (const folder of folders) {
    if (only && folder !== only) continue;
    const schemaPath = join(SCHEMA_DIR, FOLDER_SCHEMAS[folder]!);
    if (!existsSync(schemaPath)) continue;

    const validate = ajv.compile(JSON.parse(readFileSync(schemaPath, 'utf-8')));
    const files = all.get(folder)!;

    let folderValid = 0;
    for (const [file, data] of files) {
      total++;
      if (data instanceof Error) {
        errored++;
        console.log(`  ✗ ${folder}/${file}: ${data.message}`);
        continue;
      }
      const id = file.replace(/\.yaml$/, '');
      const refProblems = [
        ...(danglingByEntry.get(`${folder}/${id}`) ?? []).map(
          (p) => `${p.field} "${p.ref}": ${p.problem}`
        ),
        ...(folder === PROTOCOLS && !graph.protocolMembers.get(id)?.length
          ? ['no pixel or pixel IC names this protocol']
          : []),
        ...checkProtocol(data, protocolById),
        ...checkFiledTwice(folder, data, db),
        ...checkFieldPaths(data as Record<string, unknown>, 'sources'),
        ...checkFieldPaths(data as Record<string, unknown>, 'unconfirmed'),
        ...checkMeasurements(
          data as Record<string, unknown>,
          validate,
          () => validate.errors ?? []
        ),
        ...checkCurrencies(data),
        ...checkPriceOptions((data as Record<string, unknown>)?.price),
        ...checkDatasheet((data as Record<string, unknown>)?.datasheet, today),
        ...(await checkImages(folder, data as Record<string, unknown>, referencedImages)),
      ];
      if (validate(data) && refProblems.length === 0) {
        valid++;
        folderValid++;
      } else {
        errored++;
        console.log(`  ✗ ${folder}/${file}`);
        for (const err of validate.errors ?? []) {
          console.log(`      ${err.instancePath || '/'}: ${err.message}`);
        }
        for (const p of refProblems) console.log(`      ${p}`);
      }
    }
    console.log(`${folder}: ${folderValid}/${files.size} valid`);

    const examplePath = join(DB_DIR, folder, '_example.yaml');
    if (existsSync(examplePath)) {
      const docs = parseAllDocuments(readFileSync(examplePath, 'utf-8'));
      const list = Array.isArray(docs) ? docs : [docs];
      list.forEach((doc, i) => {
        total++;
        const label = `${folder}/_example.yaml (document ${i + 1})`;
        if (doc.errors.length > 0) {
          errored++;
          console.log(`  ✗ ${label}: ${doc.errors[0].message}`);
        } else {
          const example = doc.toJS();
          const problems = checkDatasheet(example?.datasheet, today);
          if (validate(example) && problems.length === 0) {
            valid++;
          } else {
            errored++;
            console.log(`  ✗ ${label}`);
            for (const err of validate.errors ?? []) {
              console.log(`      ${err.instancePath || '/'}: ${err.message}`);
            }
            for (const p of problems) console.log(`      ${p}`);
          }
        }
      });
    }
  }

  // Names in link lists (outputs.protocols, software.firmware, …) that match no
  // entry. Not an error — vendors list parts this database doesn't have yet —
  // but each one is a spelling to normalize, an `aliases` entry to add, or a
  // missing entry. scripts/cross-link-stats.ts has the full picture.
  const unresolved = graph.unresolved.filter((u) => !only || u.from.startsWith(`${only}/`));
  if (unresolved.length) {
    const byField = new Map<string, Map<string, number>>();
    for (const u of unresolved) {
      if (!byField.has(u.field)) byField.set(u.field, new Map());
      const names = byField.get(u.field)!;
      names.set(u.name, (names.get(u.name) ?? 0) + 1);
    }
    console.log('\nUnresolved link names (warnings; add an alias or entry to link them):');
    for (const [field, names] of byField) {
      const list = [...names]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([n, c]) => (c > 1 ? `${n} ×${c}` : n));
      console.log(`  ${field}: ${list.join(', ')}`);
    }
  }

  // Orphans only make sense when every category's references were collected
  if (!only) {
    const orphans = findOrphanImages(referencedImages);
    for (const o of orphans) console.log(`  ✗ ${o}: image not referenced by any entry`);
    errored += orphans.length;
  }

  console.log(`\n${'='.repeat(40)}\nTotal ${total} | valid ${valid} | errors ${errored}`);
  if (errored > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
