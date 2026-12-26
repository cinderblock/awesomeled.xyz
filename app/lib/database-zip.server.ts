/**
 * The two whole-database downloads: every category as CSV, and the YAML files
 * the site is built from. Each carries its license and says where it came
 * from, because a zip gets passed around without the page it was linked on.
 */

import JSZip from 'jszip';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { categoryCSV } from './category-export.server';
import { getDatabasePath } from './data';
import { absoluteUrl, REPO_URL, SITE_NAME, SITE_ORIGIN } from './site';
import { CATEGORIES } from './types';

function readme(contents: string): string {
  return `${SITE_NAME} database

A community-maintained reference for addressable LEDs, pixel controllers, and related hardware and software.

${contents}

Website: ${SITE_ORIGIN}
Source and history: ${REPO_URL}
Corrections and additions: ${absoluteUrl('/contribute')}

License: Open Database License (ODbL) 1.0. The full text is in LICENSE. Credit ${SITE_NAME} if you use or share this database, and share any adapted version under the same license.

The data is provided as-is, with no guarantee of accuracy. Check the maker's datasheet or documentation before you buy or build.
`;
}

function zipOf(contents: string): JSZip {
  const zip = new JSZip();
  // Notepad is where most people will open this one
  zip.file('README.txt', readme(contents).replace(/\n/g, '\r\n'));
  zip.file('LICENSE', readFileSync(join(getDatabasePath(), 'LICENSE')));
  return zip;
}

/** database.csv.zip: one CSV per category, every field a column */
export function csvZip(): JSZip {
  const zip = zipOf(
    'One CSV file per category (UTF-8), with a row for each entry and a column for each field.'
  );
  for (const { id } of CATEGORIES) zip.file(`${id}.csv`, categoryCSV(id));
  return zip;
}

/** database.yaml.zip: the source files, one per entry */
export function yamlZip(): JSZip {
  const zip = zipOf(
    'One YAML file per entry, in one folder per category. Pixels and pixel ICs refer to protocols by their file names in the protocols folder, without the .yaml extension.'
  );
  for (const folder of [...CATEGORIES.map(({ id }) => id), 'protocols']) {
    const dir = join(getDatabasePath(), folder);
    // _example.yaml is a template for new entries, not a product
    const files = readdirSync(dir).filter((f) => f.endsWith('.yaml') && !f.startsWith('_'));
    for (const file of files) zip.file(`${folder}/${file}`, readFileSync(join(dir, file)));
  }
  return zip;
}

export async function zipResponse(zip: JSZip, filename: string): Promise<Response> {
  // Copy into a fresh Uint8Array<ArrayBuffer>: JSZip's Uint8Array<ArrayBufferLike>
  // isn't assignable to BodyInit under TS 5.7 lib.dom types.
  const content = new Uint8Array(await zip.generateAsync({ type: 'uint8array' }));
  return new Response(content, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
