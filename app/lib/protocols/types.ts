/**
 * The shape of a pixel protocol (database/protocols/*.yaml) and the words the
 * site uses for its parts. Pure, so pages can import it; protocols.server.ts
 * does the loading.
 */

import type { BaseEntry, SourceRecord } from '../types';

export type SignalKind =
  | 'single-wire'
  | 'single-wire-inverted'
  | 'packet'
  | 'manchester'
  | 'uart'
  | 'clocked'
  | 'dmx512';

/** Kinds of signal, in the order pages list them */
export const SIGNAL_ORDER: SignalKind[] = [
  'single-wire',
  'single-wire-inverted',
  'packet',
  'manchester',
  'uart',
  'clocked',
  'dmx512',
];

export const SIGNAL_LABELS: Record<SignalKind, string> = {
  'single-wire': 'Single wire, pulse width',
  'single-wire-inverted': 'Single wire, inverted',
  clocked: 'Clock and data',
  dmx512: 'DMX512',
  uart: 'Asynchronous serial',
  manchester: 'Manchester code',
  packet: 'Single wire, packets',
};

/** Display words for `data.protocol_basis` */
export const BASIS_LABELS: Record<string, string> = {
  datasheet: 'Its datasheet',
  claim: 'A claim, not a datasheet',
};

/** A protocol file as loaded (database/_schema/protocol.json) */
export interface Protocol extends BaseEntry {
  signal: SignalKind;
  summary: string;
  aliases?: string[];
  notes?: string;
  timing?: Record<string, unknown>;
  frame?: Record<string, unknown> & {
    pixel_bits?: number | number[];
    slot_bits?: number;
  };
  sources: Record<string, SourceRecord | SourceRecord[]>;
}

/** A part as the /protocols page lists it */
export interface ProtocolPart {
  /** "pixel-ics/ws2811" */
  ref: string;
  /** The entry's name, plus its category when a pixel and an IC share it */
  name: string;
  /** No datasheet shows the protocol */
  claim: boolean;
  /** What sets it apart within its protocol */
  notes?: string;
  /** Protocol ids, the default first */
  protocols: string[];
}

export interface ProtocolSummary {
  id: string;
  name: string;
  signal: SignalKind;
  summary: string;
}
