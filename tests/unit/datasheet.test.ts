import { describe, expect, test } from 'bun:test';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocument } from 'yaml';
import {
  DOCUMENT_DATE,
  LANGUAGE_TAG,
  checkDatasheet,
  editionLabel,
  editionRows,
  languageLabel,
  languageShortLabel,
  translations,
} from '../../app/lib/datasheet';
import { buildFieldCatalog, fieldText, getPath } from '../../app/lib/fields';
import type { BaseEntry } from '../../app/lib/types';
import {
  moveToEditions,
  moveToOtherLinks,
} from '../../scripts/migrations/2026-12-10-datasheet-editions';
import { foldEditions } from '../../scripts/migrations/2026-12-25-edition-sources';
import { renderPreserving } from '../../scripts/migrations/lib';

// Datasheet editions: the primary document's version, language and date, and
// the other revisions and translations kept beside it (app/lib/datasheet.ts).
// Fixed samples, not database rows: which parts have which editions changes.

const TODAY = '2026-12-10';

const TM1814 = {
  url: 'https://maker.example/tm1814-zh.pdf',
  version: 'V1.2',
  language: 'zh-CN',
  date: '2019-03',
  mirror: {
    url: 'https://assets.example/datasheets/pixel-ics/tm1814-0123abcd.pdf',
    sha256: '0123abcd'.repeat(8),
    retrieved: '2026-11-28',
    source: 'https://maker.example/tm1814-zh.pdf',
  },
  sources: [{ url: 'https://shop.example/tm1814-zh.pdf', host: 'distributor' }],
  editions: [
    {
      url: 'https://strips.example/tm1814-en.pdf',
      version: 'V1.0',
      language: 'en',
      host: 'community',
      notes: 'English translation of an earlier revision',
      mirror: {
        url: 'https://assets.example/datasheets/pixel-ics/tm1814-4567cdef.pdf',
        sha256: '4567cdef'.repeat(8),
        retrieved: '2026-12-25',
        source: 'https://strips.example/tm1814-en.pdf',
      },
      sources: [
        { url: 'https://other.example/tm1814-en.pdf', host: 'community', notes: 'older path' },
      ],
    },
    {
      url: 'https://maker.example/tm1814-v1.1.pdf',
      version: 'V1.1',
      language: 'zh-CN',
      host: 'manufacturer',
    },
  ],
};

describe('edition labels', () => {
  test('version, language and date, in that order, whichever are known', () => {
    expect(editionLabel({ version: 'V2.5', language: 'en', date: '2023-05-08' })).toBe(
      'V2.5 · English · 2023-05-08'
    );
    expect(editionLabel({ language: 'de' })).toBe('German');
    expect(editionLabel({ version: 'Rev. 04', date: '2022' })).toBe('Rev. 04 · 2022');
    expect(editionLabel({})).toBe('');
  });

  test('Chinese says which script; a bilingual sheet names both languages', () => {
    expect(languageLabel('zh-CN')).toBe('Chinese (Simplified)');
    expect(languageLabel('zh-TW')).toBe('Chinese (Traditional)');
    expect(languageLabel('zh')).toBe('Chinese');
    expect(languageLabel(['zh-CN', 'en'])).toBe('Chinese (Simplified) / English');
  });

  test('a language the table has no name for stays as written', () => {
    expect(languageLabel('fi')).toBe('fi');
  });

  test('the short label for a link names the language alone', () => {
    expect(languageShortLabel('zh-CN')).toBe('Chinese');
    expect(languageShortLabel(['zh-TW', 'en'])).toBe('Chinese / English');
  });
});

describe('editionRows', () => {
  test('nothing to list for a bare datasheet link', () => {
    expect(editionRows({ url: 'https://maker.example/a.pdf' })).toEqual([]);
    expect(editionRows({ url: 'https://maker.example/a.pdf', sources: TM1814.sources })).toEqual(
      []
    );
    expect(editionRows(null)).toEqual([]);
    expect(editionRows({ version: 'V1' })).toEqual([]);
  });

  test('the primary alone once it says something about itself', () => {
    const rows = editionRows({ url: 'https://maker.example/a.pdf', version: 'V1.4' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ primary: true, version: 'V1.4' });
  });

  test('the primary first, with our mirror, then the other editions in order', () => {
    const rows = editionRows(TM1814);
    expect(rows.map((r) => [r.primary, r.url])).toEqual([
      [true, TM1814.url],
      [false, TM1814.editions[0]!.url],
      [false, TM1814.editions[1]!.url],
    ]);
    expect(rows[0]!.mirror).toEqual({ url: TM1814.mirror.url, retrieved: '2026-11-28' });
    expect(rows[1]).toMatchObject({ host: 'community', notes: TM1814.editions[0]!.notes });
    // Copies on other hosts are not editions
    expect(rows.map((r) => r.url)).not.toContain(TM1814.sources[0]!.url);
  });

  test('an edition brings its own mirror and other hosts', () => {
    const [primary, english, older] = editionRows(TM1814);
    expect(english!.mirror).toEqual({
      url: TM1814.editions[0]!.mirror!.url,
      retrieved: '2026-12-25',
    });
    expect(english!.sources).toEqual([
      { url: 'https://other.example/tm1814-en.pdf', notes: 'older path' },
    ]);
    expect(older!.mirror).toBeUndefined();
    expect(older!.sources).toEqual([]);
    // The primary's other hosts are links at the top of the page
    expect(primary!.sources).toBeUndefined();
  });
});

describe('translations', () => {
  test('the first edition in each language the primary is not in', () => {
    expect(translations(TM1814).map((r) => r.url)).toEqual([TM1814.editions[0]!.url]);
  });

  test('none when the primary already covers the language, or its language is unknown', () => {
    expect(translations({ ...TM1814, language: ['zh-CN', 'en'] })).toEqual([]);
    expect(translations({ ...TM1814, language: undefined })).toEqual([]);
  });
});

describe('checkDatasheet', () => {
  test('a consistent block has no problems', () => {
    expect(checkDatasheet(TM1814, TODAY)).toEqual([]);
    expect(checkDatasheet({ url: 'https://maker.example/a.pdf' }, TODAY)).toEqual([]);
    expect(checkDatasheet(null, TODAY)).toEqual([]);
  });

  const withEdition = (edition: Record<string, unknown>, rest: Record<string, unknown> = {}) =>
    checkDatasheet({ ...TM1814, ...rest, editions: [edition] }, TODAY);

  test('an edition is another document: not the primary, the mirror or a source', () => {
    expect(withEdition({ url: TM1814.url, notes: 'x' })[0]).toContain('is the primary');
    expect(withEdition({ url: TM1814.mirror.url, notes: 'x' })[0]).toContain('our mirror');
    expect(withEdition({ url: TM1814.sources[0]!.url, notes: 'x' })[0]).toContain(
      'also in datasheet.sources'
    );
  });

  test("an edition's sources are that edition, and no other document", () => {
    const at = (url: string) =>
      checkDatasheet(
        {
          ...TM1814,
          editions: [
            { ...TM1814.editions[0], sources: [{ url, host: 'community' }] },
            TM1814.editions[1],
          ],
        },
        TODAY
      );
    expect(at('https://x.example/tm1814-en.pdf')).toEqual([]);
    expect(at(TM1814.url)[0]).toContain('editions[0].sources[0].url: is the primary');
    expect(at(TM1814.sources[0]!.url)[0]).toContain('also in datasheet.sources');
    expect(at(TM1814.editions[0]!.url)).toEqual([
      'datasheet.editions[0].sources[0].url: listed twice',
    ]);
    expect(at(TM1814.editions[1]!.url)).toEqual(['datasheet.editions[1].url: listed twice']);
  });

  test('an edition is listed once and says how it differs', () => {
    const twice = checkDatasheet(
      { ...TM1814, editions: [TM1814.editions[1], TM1814.editions[1]] },
      TODAY
    );
    expect(twice).toEqual(['datasheet.editions[1].url: listed twice']);
    expect(withEdition({ url: 'https://x.example/a.pdf' })[0]).toContain('say how it differs');
    expect(
      withEdition({ url: 'https://x.example/a.pdf', version: 'V1.2', language: 'zh-CN' })
    ).toEqual([]);
    // Everything the primary says, said again: that is the same file
    expect(
      withEdition({
        url: 'https://x.example/a.pdf',
        version: 'V1.2',
        language: 'zh-CN',
        date: '2019-03',
      })[0]
    ).toContain('goes in datasheet.sources');
  });

  test('facts and editions need a primary url', () => {
    expect(checkDatasheet({ version: 'V1' }, TODAY)[0]).toContain('describe `url`');
    expect(
      checkDatasheet({ editions: [{ url: 'https://x.example/a.pdf', notes: 'x' }] }, TODAY)[0]
    ).toContain('need a primary');
  });

  test('a language needs a name on the site', () => {
    expect(checkDatasheet({ ...TM1814, language: 'fi' }, TODAY)[0]).toContain('LANGUAGE_NAMES');
    expect(checkDatasheet({ ...TM1814, language: ['zh-TW', 'ja'] }, TODAY)).toEqual([]);
  });

  test('dates are real days and not in the future', () => {
    expect(checkDatasheet({ ...TM1814, date: '2023-02-30' }, TODAY)[0]).toContain('no such day');
    expect(checkDatasheet({ ...TM1814, date: '2027-01-01' }, TODAY)[0]).toContain('future');
    expect(checkDatasheet({ ...TM1814, date: '2027' }, TODAY)[0]).toContain('future');
    for (const date of ['2026-12-10', '2026-12', '2026', '2024-02-29']) {
      expect(checkDatasheet({ ...TM1814, date }, TODAY)).toEqual([]);
    }
  });
});

const SCHEMAS = join(import.meta.dirname, '..', '..', 'database', '_schema');
const read = (file: string) => JSON.parse(readFileSync(join(SCHEMAS, file), 'utf-8'));

describe('schema', () => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(read('common.json'));
  const validate = ajv.compile(read('pixel-ic.json'));
  const ok = (datasheet: unknown) => validate({ name: 'X', datasheet });

  test('accepts the documented shapes', () => {
    expect(ok(TM1814)).toBe(true);
    expect(ok({ ...TM1814, language: ['zh-CN', 'en'], date: '2019' })).toBe(true);
    expect(ok({ ...TM1814, date: '2019-03-04', version: '2.5' })).toBe(true);
  });

  test('the same tag and date patterns as the site', () => {
    const common = read('common.json').definitions;
    expect(common.language_tag.pattern).toBe(LANGUAGE_TAG.source);
    expect(common.document_date.pattern).toBe(DOCUMENT_DATE.source);
  });

  test('rejects malformed language tags', () => {
    for (const language of ['EN', 'zh_CN', 'zh-cn', 'English', 'en-', ['en'], ['en', 'en']]) {
      expect(ok({ ...TM1814, language })).toBe(false);
    }
  });

  test('rejects dates that are not a day, a month or a year', () => {
    for (const date of ['2019-3', '2019-13', '2019-03-32', 'March 2019', '19-03-04', 2019]) {
      expect(ok({ ...TM1814, date })).toBe(false);
    }
  });

  test('a version is text, and an edition needs its url and host', () => {
    expect(ok({ ...TM1814, version: 2.5 })).toBe(false);
    expect(ok({ ...TM1814, editions: [{ version: 'V1.0', host: 'community' }] })).toBe(false);
    expect(ok({ ...TM1814, editions: [{ url: 'https://x.example/a.pdf' }] })).toBe(false);
    expect(
      ok({ ...TM1814, editions: [{ url: 'https://x.example/a.pdf', host: 'reseller' }] })
    ).toBe(false);
    expect(
      ok({ ...TM1814, editions: [{ url: 'https://x.example/a.pdf', host: 'community', x: 1 }] })
    ).toBe(false);
    const sources = [{ url: 'https://y.example/a.pdf' }]; // no host
    expect(
      ok({ ...TM1814, editions: [{ url: 'https://x.example/a.pdf', host: 'community', sources }] })
    ).toBe(false);
  });

  test('every category with a datasheet block gets the new fields', () => {
    for (const file of ['pixel.json', 'connector.json', 'microboard.json', 'controller.json']) {
      const check = ajv.compile(read(file));
      expect(check({ name: 'X', datasheet: TM1814 })).toBe(true);
    }
  });
});

describe('table columns and exports', () => {
  const entry = { id: 'tm1814', name: 'TM1814', datasheet: TM1814 } as unknown as BaseEntry;
  const catalog = buildFieldCatalog(read('pixel-ic.json'), read('common.json'), [entry]);
  const paths = catalog.map((field) => field.key);

  test('version, language and date are fields a table can show and a CSV can carry', () => {
    const cells = Object.fromEntries(
      catalog
        .filter((field) => /^datasheet\.(version|language|date)$/.test(field.key))
        .map((field) => [field.label, fieldText(field, getPath(entry, field.key))])
    );
    expect(cells).toEqual({
      'Datasheet version': 'V1.2',
      'Datasheet language': 'zh-CN',
      'Datasheet date': '2019-03',
    });
  });

  test('the editions list is not a column (entry pages list it; JSON and YAML carry it)', () => {
    expect(paths.filter((path) => path.startsWith('datasheet.editions'))).toEqual([]);
  });
});

describe('migration: sources that are other documents move to editions', () => {
  const ENTRY = [
    'name: TM1814',
    'datasheet:',
    '  url: https://maker.example/tm1814-zh.pdf',
    '  mirror:',
    '    url: https://assets.example/datasheets/pixel-ics/tm1814-0123abcd.pdf',
    "    retrieved: '2026-11-28'",
    '  sources:',
    '    - url: https://strips.example/tm1814-en.pdf',
    '      host: community',
    '      notes: English V1.0 # translated by a strip maker',
    '    - url: https://shop.example/tm1814-zh.pdf',
    '      host: distributor',
    '  discrepancies:',
    '    - something',
    'electrical:',
    '  supply_voltage: 5V # as printed',
    '',
  ].join('\n');
  const EN = 'https://strips.example/tm1814-en.pdf';
  const ZH = 'https://shop.example/tm1814-zh.pdf';

  const migrate = (text: string, urls: string[]) => {
    const doc = parseDocument(text);
    const moved = moveToEditions(doc, urls, 'pixel-ics/tm1814');
    return { moved, text: renderPreserving(text, doc), data: doc.toJS() };
  };

  test('the named link moves with its host, notes and comment; the rest stays', () => {
    const { moved, text, data } = migrate(ENTRY, [EN]);
    expect(moved).toBe(true);
    expect(data.datasheet.editions).toEqual([
      { url: EN, host: 'community', notes: 'English V1.0' },
    ]);
    expect(data.datasheet.sources).toEqual([{ url: ZH, host: 'distributor' }]);
    expect(text).toContain('notes: English V1.0 # translated by a strip maker');
    // Other blocks keep their bytes
    expect(text).toContain('  supply_voltage: 5V # as printed\n');
    expect(Object.keys(data.datasheet)).toEqual([
      'url',
      'mirror',
      'sources',
      'editions',
      'discrepancies',
    ]);
    expect(checkDatasheet(data.datasheet, TODAY)).toEqual([]);
  });

  test('an emptied sources list is removed', () => {
    const { data } = migrate(ENTRY, [EN, ZH]);
    expect(data.datasheet.sources).toBeUndefined();
    expect(data.datasheet.editions.map((e: { url: string }) => e.url)).toEqual([EN, ZH]);
  });

  test('running it again changes nothing', () => {
    const once = migrate(ENTRY, [EN]);
    const again = migrate(once.text, [EN]);
    expect(again.moved).toBe(false);
    expect(again.text).toBe(once.text);
  });

  test('a link in neither list stops the migration', () => {
    expect(() => migrate(ENTRY, ['https://gone.example/x.pdf'])).toThrow(
      'in neither datasheet.sources nor datasheet.editions'
    );
  });

  // A manual beside the spec sheet is not a datasheet at all
  const manual = (text: string, urls: string[]) => {
    const doc = parseDocument(text);
    const moved = moveToOtherLinks(doc, urls, 'controllers/example');
    return { moved, text: renderPreserving(text, doc), data: doc.toJS() };
  };

  test('a manual moves to other_links, its note kept as a comment', () => {
    const { moved, text, data } = manual(ENTRY, [EN]);
    expect(moved).toBe(true);
    expect(data.other_links).toEqual([EN]);
    expect(data.datasheet.sources).toEqual([{ url: ZH, host: 'distributor' }]);
    expect(data.datasheet.editions).toBeUndefined();
    expect(text).toContain(`other_links:\n  - ${EN} # English V1.0\n`);
    // other_links takes its place in the key order, after electrical
    expect(Object.keys(data)).toEqual(['name', 'datasheet', 'electrical', 'other_links']);
    const again = manual(text, [EN]);
    expect(again.moved).toBe(false);
    expect(again.text).toBe(text);
  });

  test('a manual joins the links already there', () => {
    const { data } = manual(`${ENTRY}other_links:\n  - https://blog.example/teardown\n`, [EN, ZH]);
    expect(data.other_links).toEqual(['https://blog.example/teardown', EN, ZH]);
    expect(data.datasheet.sources).toBeUndefined();
  });
});

describe('migration: one edition on several hosts becomes one row', () => {
  const EN = 'https://strips.example/en.pdf';
  const COPY = 'https://strips.example/old/en.pdf';
  const V1 = 'https://maker.example/v1.pdf';
  const ENTRY = [
    'name: TM1814',
    'datasheet:',
    '  url: https://maker.example/zh.pdf',
    '  editions:',
    `    - url: ${COPY}`,
    '      host: community',
    '      notes: Same copy',
    `    - url: ${V1}`,
    '      host: manufacturer',
    '      notes: Earlier revision',
    `    - url: ${EN}`,
    '      version: V1.0',
    '      host: community',
    'electrical:',
    '  supply_voltage: 5V # as printed',
    '',
  ].join('\n');
  const fold = (text: string, copies: { url: string; notes?: string }[]) => {
    const doc = parseDocument(text);
    const moved = foldEditions(doc, { into: EN, copies }, 'pixel-ics/tm1814');
    return { moved, text: renderPreserving(text, doc), data: doc.toJS() };
  };

  test('the copy moves into the kept row, with its host; the rest stays', () => {
    const once = fold(ENTRY, [{ url: COPY, notes: 'older path' }]);
    expect(once.moved).toBe(true);
    expect(once.data.datasheet.editions).toEqual([
      { url: V1, host: 'manufacturer', notes: 'Earlier revision' },
      {
        url: EN,
        version: 'V1.0',
        host: 'community',
        sources: [{ url: COPY, host: 'community', notes: 'older path' }],
      },
    ]);
    expect(once.text).toContain('  supply_voltage: 5V # as printed\n');
    expect(checkDatasheet(once.data.datasheet, TODAY)).toEqual([]);

    const again = fold(once.text, [{ url: COPY, notes: 'older path' }]);
    expect(again.moved).toBe(false);
    expect(again.text).toBe(once.text);
  });

  test('a link in neither place stops the migration', () => {
    expect(() => fold(ENTRY, [{ url: 'https://gone.example/x.pdf' }])).toThrow('neither');
  });
});
