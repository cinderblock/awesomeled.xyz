import { describe, expect, test } from 'bun:test';
import { getAllRoutes, getDatabase, getRelationGraph, loadProtocols } from '../../app/lib/data';
import { loadFieldCatalog } from '../../app/lib/fields.server';
import { protocolOverview } from '../../app/lib/protocols/protocols.server';
import { SIGNAL_LABELS, SIGNAL_ORDER } from '../../app/lib/protocols/types';
import { linksForProtocol } from '../../app/lib/relations';

// The real protocol files, through the loaders the pages use. What each file
// must contain is the schema's and scripts/validate.ts's business.
const protocols = loadProtocols();

describe('pixel protocols', () => {
  test('every signal has a label and a place on the page', () => {
    expect([...SIGNAL_ORDER].sort()).toEqual(Object.keys(SIGNAL_LABELS).sort() as never);
    for (const p of protocols) expect(SIGNAL_ORDER).toContain(p.signal);
  });

  test('names are unique, so a filter or a link says which one', () => {
    const names = protocols.map((p) => p.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  test('each has a prerendered page', () => {
    const routes = new Set(getAllRoutes());
    for (const p of protocols) expect(routes).toContain(`/protocols/${p.id}`);
  });

  test('the /protocols page finds the two parts its checker starts with', () => {
    const refs = protocolOverview().parts.map((p) => p.ref);
    expect(refs).toContain('pixels/ws2812');
    expect(refs).toContain('pixels/sk6812');
  });

  test('parts on the /protocols page can be told apart by name', () => {
    const names = protocolOverview().parts.map((p) => p.name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  test('the page of a protocol lists every part that names it', () => {
    const graph = getRelationGraph();
    for (const p of protocols) {
      const listed = linksForProtocol(graph, getDatabase(), p.id).members.flatMap((r) => r.items);
      expect(listed.length).toBe(graph.protocolMembers.get(p.id)!.length);
    }
  });

  test('tables show protocols by name', () => {
    const field = loadFieldCatalog('pixel-ics').find((f) => f.key === 'data.protocol');
    expect(field?.kind).toBe('tags');
    expect(field?.valueLabels?.apa102).toBe('APA102');
  });
});
