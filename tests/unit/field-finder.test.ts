import { describe, expect, test } from 'bun:test';
import { buildTableColumns } from '../../app/components/data/table-columns';
import { fieldFinder } from '../../app/lib/field-finder';
import { loadFieldCatalog } from '../../app/lib/fields.server';
import { CATEGORIES, type BaseEntry } from '../../app/lib/types';

const column = (key: string, label: string, filterKind: 'select' | 'string') => ({
  key,
  label,
  sectionLabel: 'Inputs',
  filterKind,
  values: (item: BaseEntry) => (item[key] as string[] | undefined) ?? [],
  number: () => null,
  text: (item: BaseEntry) => ((item[key] as string[] | undefined) ?? []).join(', '),
  sortKey: () => null,
  hasValue: (item: BaseEntry) => item[key] != null,
});

describe('finding a field to filter on', () => {
  const rows = [
    { id: 'a', name: 'A', physical: ['Ethernet', 'Wi-Fi'], notes: ['Has Ethernet'] },
    { id: 'b', name: 'B', physical: ['Wi-Fi'], supply: ['5 V'] },
  ] as unknown as BaseEntry[];
  const find = fieldFinder(
    [
      column('physical', 'Interfaces', 'select'),
      column('supply', 'Supply', 'select'),
      column('notes', 'Notes', 'string'),
    ],
    rows
  );

  test('by its name, its section, or its key', () => {
    expect([...find('interf').keys()]).toEqual(['physical']);
    expect(find('interf').get('physical')).toEqual({ byName: true, values: [] });
    expect(find('inputs').size).toBe(3);
    expect([...find('physical').keys()]).toEqual(['physical']);
  });

  test('by a value it can be filtered on, however that is spelled; prose has none', () => {
    expect([...find('ethernet')]).toEqual([['physical', { byName: false, values: ['Ethernet'] }]]);
    expect(find('wifi').get('physical')?.values).toEqual(['Wi-Fi']);
    expect([...find('5v').keys()]).toEqual(['supply']);
  });

  test('a single letter looks at names only, and nonsense finds nothing', () => {
    expect(find('w').size).toBe(0);
    expect(find('zzz').size).toBe(0);
  });
});

test('no field is labelled with a broken identifier', () => {
  // Words that do mix cases
  const proper = /\b(ICs|PoE|SoC|sACN|KiNET|DigiKey|YouTube)\b/g;
  for (const category of CATEGORIES) {
    for (const { key, label } of buildTableColumns(category.id, loadFieldCatalog(category.id))) {
      const words = label.replace(proper, '');
      expect(words, `${category.id} ${key}`).not.toMatch(/[a-z][A-Z]|_|\b(Ac|Dc|Id|Ip|Url)\b/);
    }
  }
});
