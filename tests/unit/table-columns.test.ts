import { describe, expect, test } from 'bun:test';
import { buildTableColumns } from '../../app/components/data/table-columns';
import { matchesFilter } from '../../app/lib/table-model';
import type { BaseEntry } from '../../app/lib/types';

const row = (kind?: unknown) =>
  ({ id: 'x', name: 'X', ...(kind === undefined ? {} : { kind }) }) as BaseEntry;

describe('a list recorded as empty', () => {
  const protocols = buildTableColumns('controllers', []).find((c) => c.key === 'inputs.protocols')!;
  const controller = (inputs: object) => ({ ...row(), inputs }) as BaseEntry;

  test('input protocols: checked and none is a value, unknown is not', () => {
    const none = controller({ protocols: [] });
    expect(protocols.hasValue(none)).toBe(true);
    expect(protocols.values(none)).toEqual(['None']);
    expect(protocols.text(none)).toBe('None');
    expect(matchesFilter(protocols, none, { selected: ['None'], exclude: false })).toBe(true);
    expect(protocols.hasValue(controller({}))).toBe(false);
    expect(protocols.text(controller({}))).toBe('');
  });
});

describe('labelled enum columns', () => {
  // pattern-driver.json `kind`: one value, or a list
  const kind = buildTableColumns('pattern-drivers', []).find((c) => c.key === 'kind')!;

  test('one value and a list both read under their labels', () => {
    expect(kind.values(row('live'))).toEqual(['Live / VJ']);
    expect(kind.values(row(['sequencer', 'player']))).toEqual(['Sequencer', 'Player']);
    expect(kind.values(row())).toEqual([]);
  });

  test('a filter on the label matches the raw value', () => {
    const filter = { selected: ['Live / VJ'], exclude: false };
    expect(matchesFilter(kind, row(['live', 'sequencer']), filter)).toBe(true);
    expect(matchesFilter(kind, row('player'), filter)).toBe(false);
  });
});
