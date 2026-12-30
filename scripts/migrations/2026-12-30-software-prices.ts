#!/usr/bin/env bun
/**
 * Pattern drivers: prices in the shape every other category uses.
 *
 * - pricing.price (free text: "Expensive", "39/week +", "Free - $399") and
 *   pricing.tiers -> `price`: free, one price, or the versions sold
 * - pricing.source -> `price_source`
 * - pricing.license_type (a sentence) -> `payment`, a list from a fixed set,
 *   with what the list can't say in `payment_notes`
 * - pricing.demo -> `trial` and `trial_notes`
 *
 * Only what the entries already said is moved here, some of it out of their
 * price notes. New research is in the commit after it.
 */

import { getJS, migrateCategory, remove, renameKey, setJS } from './lib';

type Fields = Partial<
  Record<'price' | 'payment' | 'payment_notes' | 'trial' | 'trial_notes', unknown>
>;

const EUR = (amount: number, more: object = {}) => ({ amount, currency: 'EUR', ...more });

const TABLE: Record<string, Fields> = {
  arkaos: { price: 299 },
  bekonix: { price: { amount: 0, max: 99 }, trial: true },
  chromatik: {
    price: [
      { name: 'Free', price: 0, pixels: 1000 },
      { name: 'Lite', price: 99 },
      { name: 'Basic', price: 199 },
      { name: 'Pro', price: 399, pixels: 50000 },
    ],
    payment: ['free', 'one-time'],
  },
  'dmx-core': { price: 999, payment: ['with-hardware'] },
  dylos: {
    price: 'free',
    payment: ['free'],
    payment_notes: 'The free ONYX license runs 1 universe and 2 DYLOS zones. Paid ones run more.',
  },
  elm: {
    price: [
      { name: 'Free', price: 0, includes: '2 universes', sku: '70581-FREE' },
      { name: 'Professional', price: 250, includes: '16 universes', sku: '70581-PROF' },
      { name: 'Architectural', price: 1999, includes: '256 universes', sku: '70581-ARCH' },
    ],
    payment: ['free', 'one-time'],
    payment_notes: 'The free license needs an account.',
    trial: true,
    trial_notes: 'Watermark on the output',
  },
  filament: {
    price: EUR(49),
    payment: ['one-time'],
    payment_notes: 'One license runs on 2 computers and includes all updates.',
    trial: true,
    trial_notes:
      'No time limit, but not for commercial shows. Export is blocked (WLED export stays free), live output is interrupted about every 20 seconds, and video output is watermarked',
  },
  'geopix-2-0-full': {
    price: 'free',
    payment: ['free'],
    payment_notes: 'Runs in TouchDesigner, which has its own license.',
  },
  'led-lab': {
    price: [
      { name: 'App', price: 0 },
      { name: 'Everything Pack', price: 209.99 },
    ],
    payment: ['free', 'one-time'],
    payment_notes:
      'Features unlock one by one with in-app purchases from $9.99 (Live Microphone, Live Video) to $84.99 (Advanced Mapping).',
  },
  'led-strip-studio-software': {
    price: [
      { name: '1 universe', price: EUR(53) },
      { name: '6 universes', price: EUR(200) },
      { name: '12 universes', price: EUR(336) },
      { name: '64 universes', price: EUR(1008) },
      { name: '512 universes', price: EUR(3584) },
    ],
    payment: ['rental', 'with-hardware'],
    payment_notes:
      'A license runs 1 or 5 years. LED Strip Studio controllers include a lifetime license for their own outputs.',
    trial: true,
    trial_notes: 'No output',
  },
  lightjams: {
    price: [
      { name: 'Express', price: 125, includes: '1 universe' },
      { name: 'Pro', price: 250, includes: '4 universes' },
      { name: 'Super', price: 350, includes: '16 universes' },
      { name: 'Ultimate', price: 450, includes: '256 universes' },
    ],
    payment: ['one-time', 'rental'],
    payment_notes: 'Renting 256 universes costs $40 for 2 days, $125 for 33 days, or $250 a year.',
    trial: true,
  },
  lumiastream: {
    price: [
      { name: 'Free', price: 0 },
      { name: 'Premium, monthly', price: { amount: 5.99, per: 'month' } },
      { name: 'Premium, yearly', price: { amount: 59.99, per: 'year' } },
    ],
    payment: ['free', 'subscription'],
  },
  'lx-studio-chromatik': {
    price: 'free',
    payment: ['free'],
    payment_notes: 'Free for small projects. Larger commercial projects need a license.',
  },
  madmapper: { price: EUR(479), payment: ['one-time', 'rental'] },
  'madrix-5': {
    price: [
      { name: 'Entry', price: 330 },
      { name: 'Start', price: 600 },
      { name: 'Professional', price: 1650 },
      { name: 'Maximum', price: 3300 },
    ],
    payment: ['one-time'],
    trial: true,
    trial_notes: 'No data output',
  },
  magicq: {
    price: 'free',
    payment: ['free'],
    payment_notes:
      'Without ChamSys hardware connected it sends 64 universes over Art-Net and sACN.',
  },
  'mapio-pro': {
    price: [
      { name: 'LITE', price: EUR(100) },
      { name: 'PRO', price: EUR(200), includes: 'LED strip output' },
    ],
    payment: ['one-time'],
    trial: true,
    trial_notes: 'Watermark',
  },
  millumin: {
    price: { amount: 39, per: 'week' },
    payment: ['one-time', 'rental'],
    trial: true,
    trial_notes: '30 days',
  },
  pixelblaze: {
    price: 39,
    payment: ['with-hardware'],
    payment_notes: 'The editor runs on the controller.',
  },
  'pixout-server': {
    price: [
      { name: '1 universe', price: EUR(344) },
      { name: '16 universes', price: EUR(664) },
      { name: '64 universes', price: EUR(1197) },
    ],
    payment: ['with-hardware', 'one-time'],
    payment_notes:
      'The versions are the S-100 recorder for outdoor use (IP67). A license without the box, for your own Raspberry Pi, starts at €104.',
  },
  'protopixel-create': {
    price: EUR(149, { per: 'month' }),
    payment: ['subscription'],
    trial: true,
    trial_notes: 'Watermark',
  },
  qlc: {
    price: 'free',
    payment: ['free'],
    payment_notes: 'The ready-made Raspberry Pi image asks for a €15 donation.',
  },
  resolume: {
    price: [
      { name: 'Avenue', price: EUR(299) },
      { name: 'Arena', price: EUR(799), includes: 'advanced output mapping and LED control' },
    ],
    payment: ['one-time'],
    trial: true,
    trial_notes: 'Watermark on the output',
  },
  signalrgb: {
    price: 'free',
    payment: ['free', 'subscription'],
    payment_notes:
      'The free version shows ads and has 2 macros. Pro adds the full effect library, audio visualizers, game integrations, and the local API.',
  },
  'smartshow-lms': {
    price: 'free',
    payment: ['free'],
    payment_notes:
      'Paid work is included. Redistribution, bundling, and white-labeling are by arrangement.',
  },
  smode: {
    price: 'contact',
    payment: ['free'],
    payment_notes: 'Free for SD card output. The price goes up with the resolution.',
  },
  touchdesigner: {
    price: [
      { name: 'Non-Commercial', price: 0, includes: 'output up to 1280 × 1280' },
      { name: 'Educational', price: 300 },
      { name: 'Commercial', price: 600 },
      { name: 'Pro', price: 2200, includes: 'priority support' },
    ],
    payment: ['free', 'one-time'],
    payment_notes: 'The free version is for non-commercial use only.',
  },
};

const SOURCES: Record<string, string> = {
  pricing: 'payment',
  'pricing.price': 'price',
  'pricing.license_type': 'payment',
  'pricing.demo': 'trial',
};

const changed = migrateCategory('pattern-drivers', (doc, { id }) => {
  const pricing = getJS(doc, ['pricing']) as Record<string, unknown> | undefined;
  if (pricing === undefined) return false;
  const plain = /^(free|foss)$/i.test(String(pricing.price));
  const fields = TABLE[id] ?? (plain ? { price: 'free', payment: ['free'] } : null);
  if (!fields) throw new Error(`${id}: no row for ${JSON.stringify(pricing)}`);
  remove(doc, ['pricing']);
  for (const [key, value] of Object.entries(fields)) setJS(doc, [key], value);
  if (pricing.source) setJS(doc, ['price_source'], pricing.source);
  for (const [from, to] of Object.entries(SOURCES)) {
    if (getJS(doc, ['sources', from]) !== undefined) renameKey(doc, ['sources'], from, to);
  }
  return true;
});
console.log(`${changed.length} entries migrated`);
