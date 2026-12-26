/**
 * Which protocol every pixel and pixel IC takes, for 2026-12-25-protocols.ts.
 * The evidence (datasheet, page, quote) is in plans/pixel-protocols/*.yaml and,
 * for the entries added in December, in each entry's own `sources`.
 */

export interface Source {
  url: string;
  retrieved?: string;
  notes?: string;
}

export interface Assignment {
  /** One id, or a list with the default first */
  protocol: string | string[];
  basis: 'datasheet' | 'claim';
  /** What sets the part apart within its protocol */
  notes?: string;
  /**
   * What to cite: a new source, or the name of another field whose sources
   * show the protocol. Without one, the old sources['data.type'] moves over.
   */
  source?: Source | string;
}

/** The day the research in plans/pixel-protocols/*.yaml was read */
const RESEARCHED = '2026-11-20';

const cite = (url: string, notes: string, retrieved = RESEARCHED): Source => ({
  url,
  retrieved,
  notes,
});
/** The part's own datasheet describes the protocol */
const ds = (
  protocol: string | string[],
  notes?: string,
  source?: Assignment['source']
): Assignment => ({ protocol, basis: 'datasheet', notes, source });
/** Only a maker's or controller maker's statement, or a measurement, does */
const claim = (
  protocol: string | string[],
  notes?: string,
  source?: Assignment['source']
): Assignment => ({ protocol, basis: 'claim', notes, source });

const FALCON = 'https://pixelcontroller.com/store/PixelTypes.html';
const SK6818 =
  'https://www.normandled.com/upload/202609/SK6818-T52491H4RGBWP6-VC-XW-E-A%20LED%20Datasheet.pdf';

export const ASSIGNMENTS: Record<string, Assignment> = {
  // -- WS2811: 24 bits per pixel -------------------------------------------
  'pixel-ics/ws2811': ds('ws2811', 'RGB order'),
  'pixel-ics/ws2811-v1-4': ds('ws2811', 'RGB order'),
  'pixels/ws2812': ds('ws2811', 'GRB order; the reset grew from 50µs to 280µs with V5 (2019)'),
  'pixels/ws2813': ds('ws2811', 'GRB order; backup input'),
  'pixels/ws2815': ds('ws2811', 'GRB order; backup input; 12V'),
  'pixel-ics/ws2818': ds('ws2811', 'Backup input'),
  'pixel-ics/ws2818a': ds('ws2811', 'Backup input'),
  'pixel-ics/ws2818b': ds('ws2811', 'RGB order; backup input'),
  'pixel-ics/ws2808': ds('ws2811', 'GRB order; backup input'),
  'pixels/ws2851': claim('ws2811', 'Contains a WS2811'),
  'pixels/sk6812': ds('ws2811', 'GRB order'),
  'pixel-ics/sk6812-5050': ds('ws2811', 'GRB order'),
  'pixels/sk6805': ds('ws2811', 'GRB order'),
  'pixel-ics/sk6805': ds('ws2811', 'GRB order'),
  'pixels/sk6812-wwa': ds(
    'ws2811',
    'White, amber, and white bytes in place of RGB',
    cite(
      'https://datasheet.lcsc.com/datasheet/pdf/da311bc40b0f49c953cd4fed47b27c8e.pdf?productCode=C7423112',
      "SKC6812WWA-000 A/0, page 9: '24bit data structure', W7..W0 A7..A0 W7..W0, high bit first, sent in W, A, W order; page 7: T0H 0.2 / 0.3 / 0.4 us, T1H 0.65 / 0.75 / 1.0 us, reset over 200 us"
    )
  ),
  'pixels/sk6813': ds('ws2811', 'GRB order; backup input'),
  'pixels/sk6813-hv': ds('ws2811', 'Backup input; GRB order in 2019, RGB from 2023'),
  'pixels/sk6851': ds('ws2811', 'GRB order'),
  'pixels/apa104': ds(
    'ws2811',
    "Per APA's own sheet; a sheet hosted by Newstar prints APA106 timing",
    cite(
      'https://neon-world.com/uploads/soft/20170622/1498136682.pdf',
      'APA-104-4RGB specification (APA Electronic), page 5: 800 kbps, T0H 0.3 us, T1H 0.6 us, reset 80 us; 24 bits per LED'
    )
  ),
  'pixels/apa105': claim('ws2811'),
  'pixel-ics/tm1804': ds(['ws2811', 'ws2811-400k'], 'RGB order; the SET pin selects 400 kbit/s'),
  'pixel-ics/tm1809': ds(
    ['ws2811', 'ws2811-400k'],
    'Three RGB pixels per chip; the SET pin selects 400 kbit/s'
  ),
  'pixel-ics/tm1812': ds('ws2811', 'Four RGB pixels per chip'),
  'pixel-ics/tm1903': ds('ws2811', 'RGB order; reset between 200µs and 20ms'),
  'pixel-ics/tm1934': ds('ws2811', 'RGB order; backup input'),
  'pixel-ics/sm16703': ds('ws2811', 'RGB order'),
  'pixel-ics/sm16712': ds('ws2811', 'Four RGB pixels per chip'),
  'pixel-ics/gs8206': ds('ws2811', 'Backup input'),
  'pixel-ics/gs8208': ds('ws2811', 'Backup input'),
  'pixels/gs8208': ds('ws2811', 'Backup input'),
  'pixels/cs8812': ds('ws2811', 'Backup input; its datasheet is a renamed GS8208 one'),
  'pixels/lc8808b': ds('ws2811', 'Backup input; its datasheet is a renamed GS8208 one'),
  'pixels/ge8812': ds('ws2811', 'GRB order'),
  'pixel-ics/ge1603': ds(
    'ws2811',
    'RGB order; backup input; reset at least 350µs',
    cite(
      'https://www.greeled.net/uploadfile/03/20803/attach/ge1603r-mini-ic-datasheet.pdf',
      "GE1603R datasheet, page 6: code period 1.20 us or more, T0H 0.20 to 0.35 us, T1H 0.55 to 1.0 us, reset at least 350 us; page 5: 24 bits, high bit first, 'the data is sent in the order of RGB'"
    )
  ),
  'pixels/tx1818': ds('ws2811', 'RGB order; backup input'),
  'pixels/ink1002': ds(
    'ws2811',
    'Contains the INK1003',
    cite(
      'https://embdev.net/attachment/199047/INK1002_RGB_LED__GEINK1002RGB_.pdf',
      'INK1002 datasheet, page 1: 24-bit data packets at 800 kHz. The INK1003 inside it prints T0H 0.25 us and T1H 1.0 us'
    )
  ),
  'pixel-ics/ink1003': ds('ws2811', 'RGB order'),
  'pixel-ics/lb1908': ds('ws2811', 'RGB order; backup input'),
  'pixel-ics/fw1906': ds('ws2811', 'Two RGB pixels (48 bits) per chip'),
  'pixel-ics/ucs1904': ds(
    'ws2811',
    'RGB order; may latch after as little as 8µs of low',
    cite(
      'https://datasheet4u.com/pdf/1350120/UCS1904.pdf',
      'UCS1904 datasheet, page 7: suggested controller timing of 0.4 us high for a 0 and 0.85 us for a 1 in a 1.25 us bit; page 6: a high time under 0.55 us is read as a 0, over 0.69 us as a 1; reset at least 24 us'
    )
  ),
  'pixel-ics/ucs1909': ds(
    'ws2811',
    'Three RGB pixels per chip. This is the current UCS1909B; the 2011 UCS1909 used UCS1903 timing',
    cite(
      'https://datasheet4u.com/pdf/905176/UCS1909B.pdf',
      'UCS1909B ver2.2, page 5: T0H 0.4 us, T1H 0.8 us, reset over 24 us; 72 bits per chip, R G B, high bit first'
    )
  ),
  'pixel-ics/ucs1912': ds(
    'ws2811',
    'Four RGB pixels per chip. This is the current UCS1912B; the 2011 UCS1912 used UCS1903 timing',
    cite(
      'https://datasheet4u.com/pdf/753096/UCS1912B.pdf',
      'UCS1912B ver2.3, page 6: T0H 0.4 us, T1H 0.8 us, reset over 24 us; 96 bits per chip, R G B, high bit first'
    )
  ),
  'pixel-ics/ucs2903': claim('ws2811'),
  'pixel-ics/ucs2909': claim(
    'ws2811',
    undefined,
    cite(
      FALCON,
      "Third party (Falcon): the pixel-type table lists the UCS2909 under its WS2811 type. No datasheet found; the maker's table gives 800K and 256 levels"
    )
  ),
  'pixel-ics/ucs2912': claim('ws2811'),
  'pixel-ics/ucs2603': claim(
    'ws2811',
    'Backup input',
    cite(
      'https://www.advateklighting.com/pixel-protocols/ucs2603',
      'Third party (Advatek): RGB, 8 bits, 800 kbps, data only. It also lists a 4-bit current control per color; no datasheet shows where that sits in the frame'
    )
  ),
  'pixel-ics/ns8808': claim('ws2811', 'Backup input'),
  'pixels/hd8808': claim('ws2811', 'Backup input'),
  'pixel-ics/p9883': claim('ws2811'),
  'pixels/gs8208b': ds('ws2811', 'RGB order; backup input'),
  'pixels/lc8805b': ds('ws2811', 'GRB order'),
  'pixels/lc8806b': ds('ws2811', 'GRB order'),
  'pixels/lc8812': ds('ws2811', 'GRB order'),
  'pixels/ostw2020c1e': ds('ws2811', 'GRB order'),
  'pixels/sk5812': ds('ws2811', 'GRB order'),
  'pixels/sk6112': ds(
    'ws2811',
    'GRB order; its feedback, setup, and sleep modes take extra commands'
  ),
  'pixels/sk6808': ds('ws2811', 'GRB order'),
  'pixels/tx1813': ds('ws2811', 'GRB order; backup input'),
  'pixel-ics/fw1935': ds('ws2811', 'RGB order; backup input'),
  'pixel-ics/gs8303d': ds('ws2811', 'In its 8-bit mode; backup input'),
  'pixel-ics/ucs1903b': ds('ws2811', 'RGB order'),
  'pixel-ics/gw6201b': claim('ws2811', undefined, 'data.clocked'),

  // -- WS2811 with more or deeper channels, or slower ----------------------
  'pixels/sk6812-rgbw': ds('ws2811-rgbw', 'GRBW order (RGBW on the 2015 sheet)'),
  'pixels/apa109': ds('ws2811-rgbw', 'GRBW order'),
  'pixels/sk6818': ds(
    'ws2811-rgbw',
    'GRBW order',
    cite(
      SK6818,
      'SK6818 provisional specification (Normand), page 9: 32-bit data structure G7..G0 R7..R0 B7..B0 W7..W0; page 8: T0H 0.2 / 0.3 / 0.4 us, T1H 0.7 / 0.9 / 1.0 us, reset over 200 us'
    )
  ),
  'pixel-ics/sk6818': ds(
    'ws2811-rgbw',
    'GRBW order',
    cite(
      SK6818,
      'Provisional specification of the SK6818 LED (Normand), page 9: 32-bit data structure G7..G0 R7..R0 B7..B0 W7..W0; page 8: T0H 0.2 / 0.3 / 0.4 us, T1H 0.7 / 0.9 / 1.0 us, reset over 200 us'
    )
  ),
  'pixel-ics/sm16704': ds('ws2811-rgbw', 'RGBW order'),
  'pixel-ics/tm1824': ds('ws2811-rgbw', 'RGBW order'),
  'pixel-ics/ucs2904': ds('ws2811-rgbw', 'RGBW order (UCS2904B)'),
  'pixel-ics/ws2814': ds(
    'ws2811-rgbw',
    'RGBW order on the SOP12 part, WRGB on the WS2814A, WS2814B, and WS2814F'
  ),
  'pixels/ws2815-rgbw': ds('ws2811-rgbw', 'GRBW order; backup input'),
  'pixels/p9412': claim('ws2811-rgbw'),
  'pixels/lc8816e': ds('ws2811-rgbw', 'GRBW order'),
  'pixel-ics/ws2805': ds('ws2805', 'Backup input'),
  'pixels/ws2816': ds(
    'ws2811-16bit',
    'GRB order; the WS2816A adds a current-gain word to every frame'
  ),
  'pixel-ics/ucs8903': ds('ws2811-16bit', 'RGB order; needs at least 1ms of low to latch'),
  'pixel-ics/ucs8904': ds('ws2811-16bit-rgbw', 'RGBW order'),
  'pixels/smart-pxl': claim(
    ['ws2811-16bit', 'ws2811-16bit-rgbw'],
    'RGB dots take 48 bits, RGBW dots 64'
  ),
  'pixel-ics/tm1803': ds('ws2811-400k', 'RGB order; 400 kbit/s only (V1.5)'),

  // -- Other single-wire frames and timings --------------------------------
  'pixels/apa106': ds('apa106', 'RGB order'),
  'pixels/pl9823': ds('apa106', 'RGB order'),
  'pixels/sk6822': ds('apa106', 'RGB order; backup input; a 12µs gap after every pixel'),
  'pixels/p943': ds(
    'apa106',
    'RGB order; two inputs; a 12µs gap after every pixel',
    cite(
      'http://www.will-led.com/content/?70.html',
      "WEERSOM's P943 page: T0H 0.35 us, T1H 1.36 us (+/-150 ns), reset 50 us, a 12 us wait between pixels; 24 bits, R G B, high bit first"
    )
  ),
  'pixel-ics/ucs1903': ds('ucs1903', 'RGB order; the SET pin selects 400 kbit/s'),
  'pixel-ics/lpd1886': ds('lpd1886'),
  'pixel-ics/lpd1882': ds('lpd1882', undefined, 'data.bitrate'),
  'pixel-ics/ucs3903': ds('ucs3903', undefined, 'data.pixel_size_bits'),
  'pixel-ics/tm1904': ds('tm1908', 'Backup input', 'data.bitrate'),
  'pixel-ics/tm1908': ds('tm1908', 'Backup input', 'data.bitrate'),
  'pixel-ics/ucs9812': ds('ucs9812'),
  'pixel-ics/sm16803': ds('sm16803'),
  'pixels/sk9816': ds('sk9816', undefined, 'data.pixel_size_bits'),
  'pixel-ics/sm16823e': claim(
    'sk9816',
    undefined,
    cite(
      'https://github.com/Makuna/NeoPixelBus/blob/master/src/internal/features/NeoSm168x3Features.h',
      "Third party (NeoPixelBus): 3 bytes R, G, B per pixel and a 2-byte settings word at the end of the stream, 'RGB0 4 bits each' for the SM16823E and '0RGB 4 bits each' for the SM16803PB. Sunmoon's public brief doesn't show the frame",
      '2026-12-10'
    )
  ),
  'pixel-ics/sm16804': ds('sm16804'),
  'pixel-ics/sm16824e': ds('sm16804'),
  'pixel-ics/sm16714': ds(
    'sm16714',
    'The SM16714P and SM16714PHT sheets print different timing for a 1'
  ),
  'pixel-ics/sm16825e': ds('sm16825', undefined, 'data.pixel_size_bits'),
  'pixel-ics/sm16711': claim(
    'sm16711',
    undefined,
    cite(
      'https://datasheet4u.com/pdf/905204/SM16711.pdf',
      'SM16711 datasheet V1.2: return-to-zero code at 833 kHz (417 kHz at low speed), with the output polarity and the R, G, B gains set by an instruction register in the data. The frame is not drawn'
    )
  ),
  'pixel-ics/ucs7604': ds('ucs7604', 'Backup input'),
  'pixel-ics/ucs5603': ds('ucs5603', 'Backup input'),
  'pixel-ics/sj1221': ds('ucs5603', 'Backup input'),
  'pixel-ics/ucs7804': claim('ucs7804'),
  'pixel-ics/tm1913': ds('tm1913', 'RGB order'),
  'pixel-ics/tm1909': ds(
    ['tm1913', 'tm1913-400k'],
    'Three RGB pixels per chip; the SET pin selects 400 kbit/s',
    'data.bitrate'
  ),
  'pixel-ics/tm1912': ds('tm1913', 'Four RGB pixels per chip', 'data.bitrate'),
  'pixel-ics/tm1925': ds('tm1913', 'Three RGB pixels per chip'),
  'pixel-ics/tm1926': ds('tm1913', 'Four RGB pixels per chip'),
  'pixel-ics/tm1814': ds('tm1814'),
  'pixel-ics/tm1815b': ds('tm1814-400k', undefined, 'data.bitrate'),
  'pixel-ics/tm1815a': ds('tm1814-200k', undefined, 'data.bitrate'),
  'pixel-ics/tm1914': ds('tm1914', 'Backup input'),
  'pixel-ics/tm1829': ds('tm1829', 'The newer TM1829B takes the TM1814 frame instead'),
  'pixel-ics/mbi6120': ds('mbi6120'),
  'pixel-ics/tlc5973': ds('tlc5973', undefined, 'data.pixel_size_bits'),
  'pixels/ge-color-effects-g35': claim('gece', undefined, 'data.bitrate'),
  'pixel-ics/tls3001': ds('tls3001'),
  'pixel-ics/qed3001': claim(
    'tls3001',
    undefined,
    cite(
      FALCON,
      'Third party (Falcon): the pixel-type table lists the QED3001 with the CY3005 and TLS3002 under its TLS3001 type (3 channels, 12 bits)'
    )
  ),
  'pixel-ics/cyt3005': claim(
    'tls3001',
    undefined,
    cite(
      'http://sandevices.com/wp-content/uploads/2017/11/E682_Operating_Manual.pdf',
      "Third party (SanDevices, E682 manual): 'CYT3005 = TLS3001'. Falcon's pixel-type table files it under TLS3001 too, and the maker's trade listing says it takes Manchester code; the datasheet gives no frame",
      '2026-12-11'
    )
  ),
  'pixel-ics/tls3008': ds('tls3008', undefined, 'data.pixel_size_bits'),
  'pixel-ics/bs0815': ds('bs0815', undefined, 'data.clocked'),
  'pixels/adafruit-pixie': ds('pixie'),

  // -- Clock and data ------------------------------------------------------
  'pixels/apa102': ds('apa102'),
  'pixels/apa102c': ds('apa102'),
  'pixels/apa107': ds('apa102'),
  'pixels/sk9822': ds('apa102', 'Shows each frame only after the next start frame'),
  'pixels/sk9822-a': ds('apa102', 'Takes green, red, blue'),
  'pixels/hd107s': ds('apa102', 'Rated for a 40MHz clock'),
  'pixel-ics/ns107s': ds('apa102'),
  'pixels/ge8822': ds('apa102'),
  'pixels/lc8822': ds('apa102'),
  'pixels/lc8823': ds('apa102'),
  'pixels/lc2823-2020': ds(
    'apa102',
    undefined,
    cite(
      'https://www.szledcolor.com/Public/editor/attached/file/20191030/LC8823%202020.pdf',
      'LC8823-2020 datasheet, page 5: a 32-bit start frame of zeros, then per LED a marker, 5 bits of brightness (D4 to D0) and 8 bits each of blue, green, red'
    )
  ),
  'pixel-ics/apa101': ds('apa101', undefined, 'data.pixel_size_bits'),
  'pixels/sk9826': ds('sk9826', 'GRB order'),
  'pixel-ics/ns108': ds(
    'sk9826',
    'GRB order',
    cite(
      'https://voron.ua/files/pdf/led/NS108_5050.pdf',
      "NS108 specification, page 7, section 12: at least 128 bits of start frame, then per chip '1'b1+15bits+48bits' in G, R, B order, then one extra clock per chip"
    )
  ),
  'pixels/ns108e': ds('sk9826', 'GRB order'),
  'pixels/hd108': ds('sk9826', "RGB order, and no end frame needed, per Rose Lighting's sheet"),
  'pixel-ics/ws2801': ds('ws2801'),
  'pixel-ics/ws2803': claim('ws2801', '18 outputs (six RGB pixels) per chip'),
  'pixel-ics/lpd6803': ds('lpd6803'),
  'pixel-ics/d705': ds('lpd6803'),
  'pixel-ics/ucs6909': ds('lpd6803', 'Three RGB pixels per chip; clock up to 15MHz'),
  'pixel-ics/lpd1101': ds('lpd6803'),
  'pixel-ics/ucs5903': ds('lpd6803'),
  'pixel-ics/ucs6912': ds('lpd6803', 'Four RGB pixels per chip'),
  'pixel-ics/ucs7009': ds('lpd6803', 'Three RGB pixels per chip'),
  'pixels/dycoled-pb3': claim(
    'lpd6803',
    undefined,
    cite(
      'https://www.dmx4all.de/download/manuals_english/dmx_multipixx_control_english.pdf',
      "Third party (controller maker DMX4ALL, DMX-MultiPixx Control manual): one LED-type setting 'DycoLED PB3 / APA-101 / LPD1101 / LPD6803'",
      '2026-12-11'
    )
  ),
  'pixel-ics/lpd8806': ds('lpd8806'),
  'pixel-ics/lpd8803': ds('lpd8806'),
  'pixel-ics/sm16716': ds('sm16716'),
  'pixel-ics/sm16726': ds('sm16716', 'With SET high'),
  'pixel-ics/p9813': ds('p9813'),
  'pixel-ics/my9221': ds('my9221'),
  'pixel-ics/my9231': ds('my9231'),
  'pixel-ics/my9291': ds('my9231', 'Four channels'),
  'pixel-ics/mbi6020': ds('mbi6023', 'Three words per chip'),
  'pixel-ics/mbi6023': ds('mbi6023', 'Twelve words per chip'),
  'pixel-ics/mbi6024': ds(
    'mbi6023',
    'Twelve words per chip, plus correction and configuration packets'
  ),
  'pixel-ics/mbi6033': ds('mbi6033', undefined, 'data.pixel_size_bits'),
  'pixel-ics/tlc59711': ds('tlc59711', undefined, 'data.pixel_size_bits'),
  'pixel-ics/dm412': ds('dm412'),
  'pixel-ics/dm413': ds('dm413', undefined, 'data.pixel_size_bits'),
  'pixel-ics/ld1510': ds('ld1510'),
  'pixel-ics/icnd2110': ds(
    'icnd2110',
    undefined,
    cite(
      'https://downloads.olympianled.com/PDF/Driver%20ICs/ICND2110-datasheet-EN-2018-V1.1-including-PG.pdf',
      'ICND2110 V1.1, page 8: a 128-bit start frame of ones, a 16-bit register, 96-bit data blocks with 16-bit blanks between them, and a 145-bit end frame of ones'
    )
  ),

  // -- DMX512 --------------------------------------------------------------
  'pixel-ics/dmx512': claim('dmx512', 'A generic pixel type, not one chip'),
  'pixel-ics/ucs512b': ds('dmx512'),
  'pixel-ics/ucs512b3': ds('dmx512'),
  'pixel-ics/ucs512b4l': claim('dmx512', undefined, 'data.clocked'),
  'pixel-ics/ws2821': ds('dmx512'),
  'pixels/ws2822s': ds('dmx512'),
  'pixel-ics/sm16511': claim('dmx512'),
  'pixel-ics/sm18512p': ds('dmx512-d', undefined, 'data.clocked'),
  'pixel-ics/ucs512c1': ds('dmx512-d', undefined, 'data.clocked'),
  'pixel-ics/ucs512c4': ds('dmx512-d', undefined, 'data.clocked'),
  'pixel-ics/ucs512cn': claim('dmx512-d', undefined, 'data.clocked'),
  'pixel-ics/ucs512d': claim('dmx512-d', undefined, 'data.clocked'),
  'pixel-ics/ucs512g4': claim('dmx512-d', undefined, 'data.clocked'),
  'pixel-ics/ucs512g6': claim('dmx512-d', 'Up to six slots per chip', 'data.clocked'),
  'pixel-ics/ucs512h4': ds('dmx512-d', undefined, 'data.clocked'),
  'pixel-ics/ucs512h5l': ds('dmx512-d', undefined, 'data.clocked'),
};

/** Nothing found says which protocol these take: `protocol` stays absent. */
export const NO_PROTOCOL = new Set([
  'pixels/9pdot',
  'pixels/dycoled-pc5',
  'pixel-ics/gs8202',
  'pixel-ics/gs8205',
  'pixel-ics/gs8304',
  'pixel-ics/gs8304d',
  'pixel-ics/gw6205',
  'pixel-ics/sm16705pd',
  'pixel-ics/sm8606s',
  'pixel-ics/tc2811',
  'pixel-ics/ucs8603',
]);

/**
 * Wording in the moved notes that argued about labels or about the YAML
 * ("New label: ...", "the YAML's datasheet"), which means nothing beside a
 * protocol. Each pair must match, so a changed note stops the run.
 */
export const NOTE_EDITS: Record<string, [string, string][]> = {
  'pixels/adafruit-pixie': [['New label: plain UART serial', 'Plain UART serial']],
  'pixels/apa102': [["The YAML's datasheet. It is an image-only", 'An image-only']],
  'pixels/apa106': [[' New value (YAML had none).', '']],
  'pixels/apa107': [["the YAML's Newstar product page", 'the Newstar product page']],
  'pixels/hd107s': [["the YAML's datasheet URL (site now", 'the original URL (site now']],
  'pixels/hd8808': [["(the YAML's datasheet link, Wayback)", '(Wayback)']],
  'pixels/lc8808b': [
    [" (the YAML's datasheet)", ''],
    [' New value (YAML had none).', ''],
  ],
  'pixels/ns108e': [[" (the YAML's datasheet)", '']],
  'pixels/p9412': [
    ['New label: no datasheet', 'No datasheet'],
    ['as its own protocol', 'on a page of its own'],
  ],
  'pixels/pl9823': [["The YAML's datasheet", 'PL9823 datasheet']],
  'pixels/sk6812-rgbw': [["The YAML's datasheet: ", '']],
  'pixels/sk6812': [["The YAML's datasheet: ", '']],
  'pixels/sk9822': [["The YAML's datasheet: ", '']],
  'pixels/sk9826': [
    [
      "The YAML's (dead, previously unarchived) datasheet, found in Wayback (2020-09-25): ",
      'Wayback capture of 2020-09-25: ',
    ],
  ],
  'pixels/ws2813': [["The YAML's datasheet: ", '']],
  'pixels/ws2815-rgbw': [
    ["The YAML's datasheet: ", ''],
    [' New value (YAML had none).', ''],
  ],
  'pixels/ws2815': [['; the LCSC part already used for the YAML price)', ')']],
  'pixels/ws2816': [[', the LCSC part already used for the YAML price', '']],
  'pixels/ws2851': [["The YAML's datasheet link: ", '']],
  'pixels/smart-pxl': [
    [
      'The family here is that of the RGB dots; RGBW dots follow the 4-channel UCS8904 frame (4chUCS8903).',
      'RGB dots take the UCS8903 frame, RGBW dots the 4-channel UCS8904 one.',
    ],
  ],
  'pixel-ics/dm412': [['New label: no existing family fits. ', '']],
  'pixel-ics/dmx512': [[' Confirms the existing label.', '']],
  'pixel-ics/ld1510': [['New label: no other family found with this latch. ', '']],
  'pixel-ics/lpd1886': [
    ['New label: single-wire', 'Single-wire'],
    [' No existing family matches.', ''],
  ],
  'pixel-ics/lpd6803': [[' Confirms the existing label.', '']],
  'pixel-ics/lpd8806': [[' Confirms the existing label.', '']],
  'pixel-ics/mbi6023': [
    ['New label. ', ''],
    [
      "header's IC count differs for the same pixel count; kept apart from MBI6020.",
      "header's IC count differs for the same pixel count.",
    ],
  ],
  'pixel-ics/mbi6120': [["New label: Macroblock's", "Macroblock's"]],
  'pixel-ics/p9883': [
    [
      'New label: no maker datasheet found, and Advatek lists',
      'No maker datasheet found. Advatek lists',
    ],
  ],
  'pixel-ics/sj1221': [[', the part that defines this family.', '.']],
  'pixel-ics/sk6805': [["(the YAML's own datasheet)", '']],
  'pixel-ics/sk6812-5050': [["; the YAML's own datasheet)", ')']],
  'pixel-ics/sm16714': [
    ['New label. ', ''],
    [' and the frame is not plain 4chWS2811/12.', ' after the pixel data.'],
  ],
  'pixel-ics/sm16803': [
    ['New label. ', ''],
    ['is not plain WS2811/12.', 'is longer than a plain WS2811 one.'],
  ],
  'pixel-ics/sm16804': [['New label (4-channel SM16803 protocol). ', '']],
  'pixel-ics/tm1913': [
    ['New label: inverted', 'Inverted'],
    [', so it is kept apart.', '.'],
  ],
  'pixel-ics/tm1934': [[', labelled like WS2813/WS2815.', '.']],
  'pixel-ics/ucs5603': [
    [
      'New label: no existing family is 12-bit RGB with a dual-input bad-point resume. ',
      '12-bit RGB with a dual-input bad-point resume. ',
    ],
  ],
  'pixel-ics/ucs7604': [['New label: selectable', 'Selectable']],
  'pixel-ics/ucs7804': [
    ['New label (no datasheet found): ', 'No datasheet found. '],
    [', so it is not the same family.', '.'],
  ],
};
