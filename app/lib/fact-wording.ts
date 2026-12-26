/**
 * How a key fact reads away from its column heading. In a table "8" sits under
 * "Color Depth"; in a search result or a page description it could be bits,
 * channels, or outputs, so each field says what its value is.
 */

type Wording = (text: string) => string;

const asIs: Wording = (text) => text;
const lower: Wording = (text) => text.toLowerCase();
/** "Live / VJ" → "live / VJ": ordinary words, while abbreviations keep their capitals */
const plainWords: Wording = (text) => text.replace(/\b[A-Z](?=[a-z])/g, (c) => c.toLowerCase());
const before =
  (word: string): Wording =>
  (text) =>
    `${word} ${text}`;
const after =
  (word: string): Wording =>
  (text) =>
    `${text} ${word}`;
const count =
  (one: string, many = `${one}s`): Wording =>
  (text) =>
    `${text} ${text === '1' ? one : many}`;
const words =
  (labels: Record<string, string>, other: Wording): Wording =>
  (text) =>
    labels[text] ?? other(text);
/** "8, 16" → "8/16-bit" */
const bits: Wording = (text) => `${text.replace(/, /g, '/')}-bit`;

/** "5V" → "5 V", "256MB,512MB" → "256 MB, 512 MB" */
export function spacedUnits(text: string): string {
  return text.replace(/(\d)(?=[a-zA-ZµΩ°])/g, '$1 ').replace(/,(?=\S)/g, ', ');
}

// By field key. Quantities arrive with their units spaced.
const WORDING: Record<string, Wording> = {
  // Shared
  price: asIs,
  'pricing.price': plainWords,
  'outputs.count': count('output'),
  'linked.pixels': (text) => `drives ${count('pixel type')(text)}`,
  'physical.packages': asIs,
  foss: () => 'open source',

  // Controllers and adapters
  'outputs.pixels.max_per_output': (text) => `up to ${text} pixels per output`,
  'inputs.protocols': asIs,
  wled_compatible: () => 'WLED-compatible',
  'outputs.clocked': words(
    { Both: 'clocked and single-wire pixels' },
    (text) => `${text.toLowerCase()} pixels`
  ),

  // Pixels and pixel ICs
  'color.order': after('order'),
  'electrical.led_voltage': after('LEDs'),
  'color.channel_bits': (text) => `${bits(text)} color`,
  'color.pwm_frequency': after('PWM'),
  'data.channels': count('channel'),
  'data.clocked': () => 'clocked',
  'data.backup_line': () => 'backup data line',
  'data.bitrate': after('data'),
  'linked.hardware': count('compatible device'),
  'linked.libraries': count('compatible library', 'compatible libraries'),

  // Pattern software and driver libraries
  kind: plainWords,
  'platforms.os': asIs,
  platforms: asIs,
  language: asIs,
  license: after('license'),
  'capabilities.live': () => 'live output',
  'capabilities.visualizer': words({ Yes: 'visualizer' }, after('visualizer')),
  'linked.runsOn': (text) => `runs on ${count('device')(text)}`,

  // Power supplies, fuses, and wire
  form: plainWords,
  'output.voltage': asIs,
  'output.current': asIs,
  'output.power': asIs,
  efficiency: (text) => `${text}% efficient`,
  cooling: (text) => `${text.toLowerCase()}-cooled`,
  ip_rating: asIs,
  fuse_type: asIs,
  current_ratings: after('A'),
  circuits: count('circuit'),
  'electrical.max_current': before('up to'),
  'electrical.max_voltage': before('up to'),
  'conductor.gauge': after('AWG'),
  conductors: count('conductor'),
  'conductor.material': lower,
  'electrical.resistance': (text) => `${text}/m`,
  'electrical.ampacity': before('up to'),
  spool_length: after('spool'),

  // Connectors
  'mechanical.outline': plainWords,
  'ratings.max_current': before('up to'),
  'ratings.max_voltage': before('up to'),
  'ratings.ip_rating': asIs,
  'mechanical.locking': words({ Friction: 'friction fit' }, lower),
  'linked.usedBy': (text) => `used by ${count('product')(text)}`,

  // Microcontroller boards
  'compute.soc': asIs,
  'compute.cpu': asIs,
  'compute.clock_speed': asIs,
  'compute.flash': after('flash'),
  'compute.ram': after('RAM'),
  'connectivity.wifi': words({ 'add-on': 'Wi-Fi add-on' }, (text) => `${spacedUnits(text)} Wi-Fi`),
  'connectivity.ethernet': words({ 'add-on': 'Ethernet add-on' }, after('Ethernet')),
  'linked.hosts': count('add-on'),

  // Level converters and pixel decoders
  'io.channels': count('channel'),
  'io.direction': words({ Auto: 'automatic direction sensing', 'DIR pin': 'direction pin' }, lower),
  'outputs.types': (text) =>
    text
      .replace('pixel-data', 'pixel data')
      .replace(/\b(pwm|dmx512)\b/g, (name) => name.toUpperCase()),

  // Diffusers: the ratings run from 1 to 5
  materials: asIs,
  'optical.diffusivity': (text) => `diffusivity ${text} of 5`,
  'optical.light_transmission': (text) => `light transmission ${text} of 5`,
  'optical.color_rendition': (text) => `color rendition ${text} of 5`,
  'physical.flexible': () => 'flexible',
  'pricing.price_range': asIs,

  // Commercial systems
  'specs.pixels_per_run': (text) => `up to ${count('pixel per run', 'pixels per run')(text)}`,
  'specs.color_type': asIs,
  'specs.dimming_bits': (text) => `${bits(text)} dimming`,
  'pricing.tier': plainWords,
};

// One field, two meanings: a pixel's driver has a supply of its own, next to
// the LEDs'; a level converter has only the one
const SUPPLY_WORDING: Record<string, Wording> = {
  pixels: after('logic'),
  'level-converters': after('supply'),
};

/** The words for a category's fact, or undefined when the field has none yet. */
export function factWording(categoryId: string, key: string): Wording | undefined {
  return key === 'electrical.supply_voltage' ? SUPPLY_WORDING[categoryId] : WORDING[key];
}
