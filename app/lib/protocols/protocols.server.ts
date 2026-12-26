/**
 * What the /protocols page lists: every protocol, and every pixel and pixel IC
 * that takes one.
 */

import { getDatabase, loadProtocols } from '../data';
import { protocolIds, protocolIsClaim } from '../relations';
import type { ProtocolPart, ProtocolSummary } from './types';

const KIND: Record<string, string> = { pixels: 'pixel', 'pixel-ics': 'IC' };

export function protocolOverview(): { protocols: ProtocolSummary[]; parts: ProtocolPart[] } {
  const db = getDatabase();
  const parts: ProtocolPart[] = [];
  for (const category of Object.keys(KIND)) {
    for (const entry of db.get(category) ?? []) {
      const protocols = protocolIds(entry);
      if (!protocols.length) continue;
      const notes = (entry.data as { protocol_notes?: unknown }).protocol_notes;
      parts.push({
        ref: `${category}/${entry.id}`,
        name: entry.name,
        claim: protocolIsClaim(entry),
        ...(typeof notes === 'string' ? { notes } : {}),
        protocols,
      });
    }
  }

  // A pixel and the IC inside it can share a name (GS8208): say which is which
  const seen = new Map<string, number>();
  for (const part of parts) seen.set(part.name, (seen.get(part.name) ?? 0) + 1);
  for (const part of parts) {
    if (seen.get(part.name)! > 1) part.name += ` (${KIND[part.ref.split('/')[0]]})`;
  }
  parts.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));

  return {
    protocols: loadProtocols().map(({ id, name, signal, summary }) => ({
      id,
      name,
      signal,
      summary,
    })),
    parts,
  };
}
