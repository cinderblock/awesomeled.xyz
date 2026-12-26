import JSZip from 'jszip';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { CATEGORIES } from '~/lib/types';

export async function loader() {
  const zip = new JSZip();

  // The protocols go along: pixels and pixel ICs name them by id
  for (const folder of [...CATEGORIES.map((category) => category.id), 'protocols']) {
    const dir = join(process.cwd(), 'database', folder);
    const files = readdirSync(dir).filter((f) => f.endsWith('.yaml'));
    for (const file of files) {
      zip.file(`${folder}/${file}`, readFileSync(join(dir, file)));
    }
  }

  // Copy into a fresh Uint8Array<ArrayBuffer>: JSZip's Uint8Array<ArrayBufferLike>
  // isn't assignable to BodyInit under TS 5.7 lib.dom types.
  const content = new Uint8Array(await zip.generateAsync({ type: 'uint8array' }));

  return new Response(content, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="database.yaml.zip"',
    },
  });
}
