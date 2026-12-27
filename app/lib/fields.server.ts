/**
 * Loader side of the field catalog: reads the JSON schemas from disk and
 * pairs them with a category's entries. Only route loaders import this (it
 * uses fs), so it never reaches the browser bundle.
 */

import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { getDatabasePath, loadCategoryData, loadProtocols } from './data';
import { getColumnsForCategory } from './columns';
import type { FieldInfo } from './detail-rows';
import { buildFieldCatalog, getPath, type FieldMeta, type JsonSchema } from './fields';
import { BASIS_LABELS } from './protocols/types';

// Category folder -> schema file (same mapping scripts/validate.ts uses)
const CATEGORY_SCHEMAS: Record<string, string> = {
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
};

// Catalogs are cached only in production builds (prerendering asks for the
// same category hundreds of times); dev re-reads so schema and YAML edits
// show up on refresh.
const catalogCache = new Map<string, FieldMeta[]>();

function readSchema(file: string): JsonSchema | null {
  const path = resolve(getDatabasePath(), '_schema', file);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as JsonSchema;
  } catch (e) {
    console.warn(`Failed to read schema ${path}:`, e);
    return null;
  }
}

/** Every browsable field of a category, in display order. */
export function loadFieldCatalog(categoryId: string): FieldMeta[] {
  if (process.env.NODE_ENV === 'production') {
    const cached = catalogCache.get(categoryId);
    if (cached) return cached;
  }
  const schemaFile = CATEGORY_SCHEMAS[categoryId];
  const schema = schemaFile ? readSchema(schemaFile) : null;
  const common = readSchema('common.json');
  const catalog = buildFieldCatalog(schema, common, loadCategoryData(categoryId));
  for (const field of catalog) {
    if (field.key === 'data.protocol') {
      field.valueLabels = Object.fromEntries(loadProtocols().map((p) => [p.id, p.name]));
    } else if (field.key === 'data.protocol_basis') {
      field.valueLabels = BASIS_LABELS;
    }
  }
  if (process.env.NODE_ENV === 'production') catalogCache.set(categoryId, catalog);
  return catalog;
}

/** Units and meanings of the fields one entry has, worded as in the category's table. */
export function entryFieldInfo(
  categoryId: string,
  entry: Record<string, unknown>
): Record<string, FieldInfo> {
  const tips = new Map(getColumnsForCategory(categoryId).map((col) => [col.key, col.headerTip]));
  const info: Record<string, FieldInfo> = {};
  for (const { key, kind, quantity, description } of loadFieldCatalog(categoryId)) {
    if (getPath(entry, key) == null) continue;
    info[key] = { kind, quantity, description: tips.get(key) ?? description };
  }
  return info;
}
