#!/usr/bin/env bun
/**
 * Datasheets: one edition on several hosts is one row.
 *
 * `datasheet.editions` had no place for a second host, so the same revision
 * was listed once per copy. An edition now has its own `sources`, as the
 * primary has, and each extra copy moves there with its `host`.
 *
 * Whether two rows are the same document can't be told from the YAML. Every
 * edition was downloaded (2026-12-25), and the pairs named in FOLDS are the
 * same bytes, or the same text apart from the page header or footer a host
 * added or removed (its note says so). A link named here that is in neither
 * place stops the migration: the entry changed shape and needs another look.
 */

import { isMap, isSeq, type Document, type YAMLMap } from 'yaml';
import { CATEGORIES, getJS, migrateCategory, orderKeys } from './lib';

/** Key order of an item of `datasheet.editions`. */
export const EDITION_ORDER = [
  'url',
  'version',
  'language',
  'date',
  'host',
  'notes',
  'mirror',
  'sources',
];

export interface Fold {
  /** The edition that stays */
  into: string;
  /** The same edition on another host, and what to say about that copy */
  copies: { url: string; notes?: string }[];
}

const LEDYI = 'https://media.ledyi.com';
const LEDYI_OLD = 'https://www.ledyilighting.com/wp-content/uploads/2025/02';
const OLDER_PATH = 'older upload path';

export const FOLDS: Record<string, Fold> = {
  'microboards/wt32-eth01': {
    into: 'https://web.archive.org/web/20211019172238id_/http://www.wireless-tag.com/wp-content/uploads/2020/08/WT32-ETH01%E8%A7%84%E6%A0%BC%E4%B9%A6V1.2EN%EF%BC%88%E8%8B%B1%E6%96%87%EF%BC%89.pdf',
    copies: [
      {
        url: 'http://www.wireless-tag.com/wp-content/uploads/2020/08/WT32-ETH01%E8%A7%84%E6%A0%BC%E4%B9%A6V1.2EN%EF%BC%88%E8%8B%B1%E6%96%87%EF%BC%89.pdf',
        notes: 'the original; its connection resets as of 2026-12',
      },
    ],
  },
  'pixel-ics/dm412': {
    into: 'https://web.archive.org/web/20250602135647id_/http://www.siti.com.tw/product/spec/LED/SP-DM412-A.003.pdf',
    copies: [
      { url: 'https://datasheet4u.com/pdf/664190/DM412.pdf', notes: 'with its own watermark' },
    ],
  },
  'pixel-ics/fw1935': {
    into: 'https://suntechlite.com/wp-content/uploads/2023/11/FW1935-specification-sheet-download.pdf',
    copies: [
      {
        url: 'https://www.superlightingled.com/PDF/SPEC/FW1935-Datasheet.pdf',
        notes: 'without the Titan Micro Electronics page footer',
      },
    ],
  },
  'pixel-ics/tm1803': {
    into: `${LEDYI}/tm1803-datasheet_1b245d169446ce40cd2040738412bfc19511917f20c4d9c8a77c679cfab57aad.pdf`,
    copies: [{ url: `${LEDYI_OLD}/TM1803-datasheet.pdf`, notes: OLDER_PATH }],
  },
  'pixel-ics/tm1809': {
    into: `${LEDYI}/tm1809-datasheet_f3014d562e6c15bbfb9fbe63d2e00fab9ebc2d95b20ad5aab5e3d946628b1d2d.pdf`,
    copies: [{ url: `${LEDYI_OLD}/TM1809-datasheet.pdf`, notes: OLDER_PATH }],
  },
  'pixel-ics/tm1812': {
    into: `${LEDYI}/tm1812-datasheet_6ef0c9a77a3a4c46a743ccc71fea5742267b75eb1a8bb3ddd20854bc6f5df778.pdf`,
    copies: [{ url: `${LEDYI_OLD}/TM1812-datasheet.pdf`, notes: OLDER_PATH }],
  },
  'pixel-ics/tm1814': {
    into: `${LEDYI}/tm1814-datasheet_a8ad5099affe04e7811eee2d501bcf080e4ec31da314d2e45d6239c601585b72.pdf`,
    copies: [
      { url: `${LEDYI_OLD}/TM1814-datasheet.pdf`, notes: OLDER_PATH },
      {
        url: 'https://www.superlightingled.com/PDF/TM1814-TitanMicro.pdf',
        notes: 'with its own page footer',
      },
    ],
  },
  'pixel-ics/tm1914': {
    into: `${LEDYI}/tm1914-datasheet_f53245ad945ae995c5711ffc5932c07ab88babf15d0e6f1a5859cfa9bc8c20e2.pdf`,
    copies: [
      {
        url: 'https://www.superlightingled.com/PDF/SPEC/TM1914-Datasheet.pdf',
        notes: 'its own page footer replaces the version number',
      },
    ],
  },
  'pixel-ics/tm1934': {
    into: `${LEDYI}/tm1934-datasheet_d2e29278d772af174e8a9b25dba5c712669a8c86abf6f7c94af1c2e27edf8ff5.pdf`,
    copies: [{ url: `${LEDYI_OLD}/TM1934-datasheet.pdf`, notes: OLDER_PATH }],
  },
  'pixel-ics/ucs7604': {
    into: `${LEDYI}/ucs7604-datasheet_b23fb751045748a84575e3f972697b0280c0f06e4f1c223817c079dfe4eac3ae.pdf`,
    copies: [{ url: `${LEDYI_OLD}/UCS7604-datasheet.pdf`, notes: OLDER_PATH }],
  },
  'pixel-ics/ucs8903': {
    into: `${LEDYI}/ucs8903-datasheet_06b0ecc6a47dd8e088d100a5976cef7e24ad8a3fee463edb061bb535cc57b56e.pdf`,
    copies: [{ url: `${LEDYI_OLD}/UCS8903-datasheet.pdf`, notes: OLDER_PATH }],
  },
  'pixel-ics/ws2821': {
    into: 'https://web.archive.org/web/20140801084401id_/http://www.world-semi.com:80/uploads/soft/140305/1-140305102109.pdf',
    copies: [{ url: 'https://www.acdcshop.gr/content/WS2821.pdf' }],
  },
  'pixels/sk9826': {
    into: 'http://newstar-ledstrip.com/product/20190927165451294.pdf',
    copies: [
      {
        url: 'https://web.archive.org/web/20220216171300id_/http://newstar-ledstrip.com/product/20190927165451294.pdf',
        notes: 'for when newstar-ledstrip.com is unreachable',
      },
    ],
  },
  'pixels/ws2816': {
    into: 'https://datasheet.lcsc.com/datasheet/pdf/d13b7b1c4e768be6f2e6240e4c475b91.pdf',
    copies: [
      {
        url: 'https://www.world-semi.com/web/userfiles/productfile/WS2816B_2020_EN_V1.0.pdf',
        notes: "WorldSemi's own file",
      },
    ],
  },
};

/**
 * Move the copies' rows of `datasheet.editions` into the kept row's `sources`.
 * Already-moved copies are left alone; a link in neither place throws. Returns
 * true when something moved.
 */
export function foldEditions(doc: Document, fold: Fold, where: string): boolean {
  const editions = doc.getIn(['datasheet', 'editions'], true);
  const items = isSeq(editions) ? editions.items : [];
  const find = (url: string) => items.findIndex((item) => isMap(item) && item.get('url') === url);
  if (find(fold.into) < 0) throw new Error(`${where}: no edition ${fold.into}`);

  let moved = false;
  for (const copy of fold.copies) {
    const kept = items[find(fold.into)] as YAMLMap;
    const known = (kept.toJSON().sources ?? []) as { url?: string }[];
    if (known.some((s) => s.url === copy.url)) continue;
    const index = find(copy.url);
    if (index < 0)
      throw new Error(`${where}: ${copy.url} is neither an edition nor a source of one`);
    const host = (items[index] as YAMLMap).get('host');
    items.splice(index, 1);
    const sources = [...known, { url: copy.url, host, ...(copy.notes && { notes: copy.notes }) }];
    kept.set('sources', doc.createNode(sources));
    moved = true;
  }
  if (moved) orderKeys(doc, ['datasheet', 'editions', find(fold.into)], EDITION_ORDER);
  return moved;
}

if (import.meta.main) {
  const missing = new Set(Object.keys(FOLDS));
  for (const category of CATEGORIES) {
    const done = migrateCategory(category, (doc, { id }) => {
      const key = `${category}/${id}`;
      const fold = FOLDS[key];
      if (!fold || !Array.isArray(getJS(doc, ['datasheet', 'editions']))) return false;
      missing.delete(key);
      return foldEditions(doc, fold, key);
    });
    if (done.length) console.log(`${category}: ${done.length} entries migrated`);
  }
  // An entry named in FOLDS that no longer exists was renamed or merged
  if (missing.size) throw new Error(`no such entries: ${[...missing].join(', ')}`);
}
