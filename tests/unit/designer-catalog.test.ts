import { describe, expect, test } from 'bun:test';
import {
  buildBoardOption,
  buildCatalog,
  buildConnectorOption,
  buildControllerOption,
  buildFuseOption,
  buildHolderOption,
  buildPixelIcOption,
  buildPixelOption,
  buildPrice,
  costOf,
  drivesNoPixelStrings,
  buildShifterOption,
  buildSourceOption,
  buildSupplyOption,
  buildWireOption,
  byControllerPrice,
  fmtPackages,
  isCopper,
  isDataBuffer,
  isPanelOnly,
  isPlugIn,
  isRetired,
  needsHost,
  nominalVoltage,
  onlyAmps,
  parseIp,
  pixelChannels,
  pixelMaxAmps,
  pixelMaxWatts,
  unitPriceAt,
  withHost,
} from '../../app/lib/designer';
import { loadCategoryData, getRelationGraph } from '../../app/lib/data';
import { CATEGORIES } from '../../app/lib/types';
import type { BaseEntry } from '../../app/lib/types';
import { entry, fixtureCatalog, fixtureIndex, must, powerCatalog, powerIndex } from './fixtures';

describe('pixel options', () => {
  const index = fixtureIndex();

  test('full white is channel current × channels × voltage when the channel current is known', () => {
    const pixel = must(index.pixels, 'rgb5');
    expect(pixel.channels).toBe(3);
    expect(pixel.channelAmps).toBeCloseTo(0.02, 9);
    expect(pixel.ampsBasis).toBe('datasheet');
    expect(pixelMaxWatts(pixel, 5)).toBeCloseTo(0.3, 9); // not 0.1 W
  });

  test('RGBW counts four channels', () => {
    const pixel = must(index.pixels, 'rgbw5');
    expect(pixel.channels).toBe(4);
    expect(pixelMaxWatts(pixel, 5)).toBeCloseTo(0.4, 9);
  });

  test('12 V pixels draw their channel current from the 12 V rail', () => {
    const pixel = must(index.pixels, 'rgb12');
    expect(pixel.voltage).toBe(12);
    expect(pixel.logicVoltage).toBe(5);
    expect(pixelMaxWatts(pixel, 12)).toBeCloseTo(0.36, 9);
    expect(pixel.backupLine).toBe(true);
  });

  test('a 12 V pixel with its dice in series draws its channel current once', () => {
    // The maker's whole-pixel power is one channel's current at 12 V
    const pixel = must(index.pixels, 'series12');
    expect(pixel.series).toBe(true);
    expect(pixel.channels).toBe(3);
    expect(pixelMaxAmps(pixel)).toBeCloseTo(0.01, 9);
    expect(pixelMaxWatts(pixel, 12)).toBeCloseTo(0.12, 9); // not 0.36 W
    // Without the maker's figure nothing says so: the higher draw is assumed
    expect(must(index.pixels, 'rgb12').series).toBe(false);
    // When the maker's power is a little above current × voltage, it wins
    const generous = buildPixelOption(
      entry('g', {
        color: { order: 'RGB' },
        electrical: { led_voltage: '12V', channel_current: '9mA', wattage: '120mW' },
      })
    );
    expect(generous.series).toBe(true);
    expect(pixelMaxWatts(generous, 12)).toBeCloseTo(0.12, 9); // not 9 mA × 12 V = 0.108 W
  });

  test('only a matching whole-pixel power on a high enough rail means series', () => {
    const series = (electrical: Record<string, unknown>) =>
      buildPixelOption(entry('s', { color: { order: 'RGB' }, electrical })).series;
    const at12 = { led_voltage: '12V', channel_current: '10mA' };
    // Within the tolerance either side of 10 mA × 12 V = 120 mW
    expect(series({ ...at12, wattage: '100mW' })).toBe(true);
    expect(series({ ...at12, wattage: '170mW' })).toBe(true);
    // A maker's rounded-up figure, still nearer one channel's worth than three
    // (SK6813 HV: 9 mA a channel, '0.2Watt Power')
    expect(series({ ...at12, wattage: '220mW' })).toBe(true);
    // More than two channels' worth: no telling, so the higher draw is assumed
    expect(series({ ...at12, wattage: '250mW' })).toBe(false);
    // Three channels' worth: the channels are in parallel
    expect(series({ ...at12, wattage: '360mW' })).toBe(false);
    // Far below one channel's worth: that figure is something else (the chip's own dissipation)
    expect(series({ ...at12, wattage: '40mW' })).toBe(false);
    // 5 V can't string three dice, whatever the numbers say
    expect(series({ led_voltage: '5V', channel_current: '20mA', wattage: '100mW' })).toBe(false);
    // One of the two facts missing
    expect(series({ led_voltage: '12V', wattage: '120mW' })).toBe(false);
    expect(series(at12)).toBe(false);
  });

  test('a lone wattage value is the whole pixel at full white', () => {
    const pixel = buildPixelOption(
      entry('w', { color: { order: 'RGB' }, electrical: { led_voltage: '5V', wattage: '300mW' } })
    );
    expect(pixel.ampsBasis).toBe('pixel wattage');
    expect(pixel.channelAmps).toBeCloseTo(0.02, 9);
    expect(pixelMaxWatts(pixel, 5)).toBeCloseTo(0.3, 9);
  });

  test('no electrical data falls back to a typical channel current', () => {
    const bare = must(index.pixels, 'bare');
    expect(bare.ampsBasis).toBe('typical');
    expect(bare.voltage).toBeNull();
    expect(bare.clocked).toBeNull();
    expect(pixelMaxWatts(bare, 5)).toBeCloseTo(0.3, 9);

    // integrated high-voltage pixels run leaner than 20 mA per channel
    const hv = buildPixelOption(entry('hv', { electrical: { led_voltage: '12V' } }));
    expect(hv.channelAmps).toBeLessThan(0.02);
  });

  test('a wide supply range offers the common rails inside it, defaulting to 5 V', () => {
    const wide = must(index.pixels, 'wide');
    expect(wide.voltage).toBe(5);
    expect(wide.voltageChoices).toEqual([3.3, 5]);
  });

  test('a range without 5 V in it starts on its lowest rail', () => {
    const at = (led_voltage: string) =>
      buildPixelOption(entry('v', { electrical: { led_voltage } }));
    expect(at('24-48V')).toMatchObject({ voltage: 24, voltageChoices: [24, 48] });
    expect(at('12-24V')).toMatchObject({ voltage: 12, voltageChoices: [12, 24] });
    // Only one common rail inside the range: nothing to choose
    expect(at('9-13V').voltage).toBe(13);
  });

  test('records protocol facts used by the checks', () => {
    const clk = must(index.pixels, 'clk5');
    expect(clk.clocked).toBe(true);
    expect(clk.protocols).toEqual([{ id: 'apa102', name: 'APA102' }]);
    expect(clk.bitrateHz).toBe(30e6);
    expect(clk.bitsPerPixel).toBe(32);
    expect(clk.maxPerString).toBe(250);
    expect(clk.channelBits).toBe(8);
    expect(clk.logicHighMin).toBe(3.5);
    expect(must(index.pixels, 'deep5').channelBits).toBe(16);
  });

  test('ids, paths and refs', () => {
    const pixel = must(index.pixels, 'rgb5');
    expect(pixel.kind).toBe('pixel');
    expect(pixel.path).toBe('/pixels/rgb5');
    expect(pixel.ref).toBe('pixels/rgb5');
    expect(pixel.image).toBeUndefined();
    // images are the small build-time thumbnails
    const pictured = buildPixelOption(entry('pic', { images: [{ file: 'pic.webp' }] }));
    expect(pictured.image).toBe('/database-thumbs/sm/pixels/pic.webp');
  });
});

describe('driver IC options', () => {
  const index = fixtureIndex();

  test('are prefixed so they never collide with pixels', () => {
    const ic = must(index.pixels, 'ic-ic12');
    expect(ic.kind).toBe('ic');
    expect(ic.path).toBe('/pixel-ics/ic12');
    expect(ic.ref).toBe('pixel-ics/ic12');
  });

  test('offer the common string voltages the output stage allows, defaulting to 12 V', () => {
    expect(must(index.pixels, 'ic-ic12').voltageChoices).toEqual([5, 12]);
    expect(must(index.pixels, 'ic-ic12').voltage).toBe(12);
    expect(must(index.pixels, 'ic-ic-strong').voltageChoices).toEqual([5, 12, 24]);
    expect(must(index.pixels, 'ic-ic-lowv').voltageChoices).toEqual([5]);
    expect(must(index.pixels, 'ic-ic-lowv').voltage).toBe(5);
  });

  test('an IC known only by its 5 V supply is treated as a 5 V part', () => {
    expect(must(index.pixels, 'ic-ic-integrated').voltage).toBe(5);
    expect(must(index.pixels, 'ic-ic-unknown').voltage).toBe(12);
  });

  test('LED current is the datasheet limit only when it is an LED-sized current', () => {
    const modest = must(index.pixels, 'ic-ic12');
    expect(modest.channelAmps).toBeCloseTo(0.019, 9);
    expect(modest.ampsBasis).toBe('datasheet');

    const strong = must(index.pixels, 'ic-ic-strong');
    expect(strong.channelAmps).toBeCloseTo(0.02, 9);
    expect(strong.ampsBasis).toBe('typical');
    expect(strong.channelAmpsLimit).toBeCloseTo(0.045, 9);
  });

  test('a chip with outputs for several pixels describes one pixel', () => {
    const triple = must(index.pixels, 'ic-ic-triple');
    expect(triple.channels).toBe(3);
    expect(triple.pixelsPerPart).toBe(3);
    expect(pixelMaxWatts(triple, 12)).toBeCloseTo(3 * 0.018 * 12, 9);
    const quad = must(index.pixels, 'ic-ic-quad-rgbw');
    expect(quad.channels).toBe(4);
    expect(quad.pixelsPerPart).toBe(4);
    expect(must(index.pixels, 'ic-ic12').pixelsPerPart).toBe(1);
    expect(must(index.pixels, 'rgb5').pixelsPerPart).toBe(1);
  });

  test('channel count comes from data.channels', () => {
    expect(must(index.pixels, 'ic-ic-unknown').channels).toBe(4);
    expect(buildPixelIcOption(entry('x', { data: { channels: 5 } })).channels).toBe(5);
  });

  test('a chip’s idle current is shared by the pixels it runs', () => {
    const idle = (channels: number) =>
      buildPixelIcOption(
        entry('q', { data: { channels }, electrical: { quiescent_current: '3mA' } })
      ).quiescentAmps;
    expect(idle(3)).toBeCloseTo(0.003, 9);
    expect(idle(9)).toBeCloseTo(0.001, 9);
    expect(buildPixelIcOption(entry('n', { data: { channels: 9 } })).quiescentAmps).toBeNull();
  });
});

describe('controller options', () => {
  const index = fixtureIndex();

  test('clocked support', () => {
    expect(must(index.controllers, 'big16').clockedSupport).toBe('both');
    expect(must(index.controllers, 'async4').clockedSupport).toBe('async');
    expect(must(index.controllers, 'raw1').clockedSupport).toBe('clocked');
    expect(must(index.controllers, 'mystery').clockedSupport).toBe('unknown');
  });

  test('input protocols are normalized and de-duplicated', () => {
    expect(must(index.controllers, 'big16').inputProtocols).toEqual(['artnet', 'sacn', 'ddp']);
    expect(must(index.controllers, 'async4').inputProtocols).toEqual(['sacn']);
    expect(must(index.controllers, 'raw1').inputProtocols).toEqual(['dmx']);
  });

  test('no recorded input protocols is unknown; an empty list is none', () => {
    const inputs = (protocols?: string[]) =>
      buildControllerOption(entry('x', { inputs: { protocols } })).inputProtocols;
    expect(inputs()).toBeNull();
    expect(inputs([])).toEqual([]);
    // Names we have no token for don't make it a controller that takes none
    expect(inputs(['Smoke signals'])).toBeNull();
    expect(must(index.controllers, 'mb-esp').inputProtocols).toBeNull();
  });

  test('physical inputs skip the ones marked false', () => {
    expect(must(index.controllers, 'big16').inputs).toEqual(['Ethernet', 'Wi-Fi']);
  });

  test('electrical limits', () => {
    const big = must(index.controllers, 'big16');
    expect(big.voltageMin).toBe(5);
    expect(big.voltageMax).toBe(24);
    expect(big.boardAmps).toBe(60);
    const small = must(index.controllers, 'async4');
    expect(small.outputAmps).toBe(3);
    expect(small.outputFuse).toBe('3A');
    expect(small.outputFuseAmps).toBe(3);
    expect(big.outputFuseAmps).toBeNull();
    expect(small.maxPerOutput).toBe(680);
    expect(small.maxTotal).toBeNull();
    expect(must(index.controllers, 'total8').maxTotal).toBe(2400);
    expect(must(index.controllers, 'total8').maxPerOutput).toBeNull();
  });

  test("a board's pixel limit is what its memory holds, at three bytes a pixel", () => {
    const limit = (ram: unknown) =>
      buildBoardOption(entry('b', { compute: { ram }, io: { max_outputs: 1 } }))?.maxTotal;
    expect(limit('2kB')).toBe(682);
    expect(limit('512B')).toBe(170);
    expect(limit(undefined)).toBeNull();
    // Versions with different memory: no single limit
    expect(limit(['1GB', '2GB'])).toBeNull();
  });

  test('listed pixel protocols resolve through names, aliases and variants', () => {
    const c = must(index.controllers, 'async4');
    expect(c.listedProtocols).toEqual(['RGB5', 'IC-Twelve']);
    expect(c.drives).toEqual(['rgb5', 'ic-ic12']);
    expect(c.driveProtocols).toEqual(['ws2811']);
    expect(must(index.controllers, 'big16').drives).toEqual([]);
  });

  test('the output connector resolves to its entry', () => {
    expect(must(index.controllers, 'big16').outputConnector).toEqual({
      id: 'screw',
      label: 'Screw Terminal',
      notes: '5.08 mm pitch',
    });
    expect(must(index.controllers, 'mystery').outputConnector).toBeNull();
  });

  test('firmware and host boards resolve through the relation graph', () => {
    const big = must(index.controllers, 'big16');
    expect(big.firmware).toEqual(['FPP']);
    expect(big.firmwareIds).toEqual(['player']);

    const cape = must(index.controllers, 'cape');
    expect(cape.requiresHost).toBe('PiBoard');
    expect(cape.hostIds).toEqual(['mb-pi']);
    expect(cape.fpsMax).toBe(20);
    expect(cape.waterproof).toBe('IP65');
  });

  test('wled_compatible counts as WLED firmware', () => {
    expect(must(index.controllers, 'raw1').firmware).toEqual(['WLED']);
  });

  test('prices keep their currency; license tiers stay separate', () => {
    const eur = must(index.controllers, 'raw1').price;
    expect(eur.currency).toBe('EUR');
    expect(eur.text).toBe('€20');
    expect(eur.tiers[0].usd).toBeGreaterThan(20);

    const range = must(index.controllers, 'wild8').price;
    expect(range.text).toBe('$3–8');
    expect(range.tiers[0].usd).toBe(3);

    const licensed = must(index.controllers, 'licensed');
    expect(licensed.price.tiers).toHaveLength(0);
    expect(licensed.licenseTiers.map((t) => [t.usd, t.pixels])).toEqual([
      [299, 1024],
      [599, 4096],
    ]);
  });

  test('hardware that only drives matrix panels is left out', () => {
    expect(index.controllers.has('panels')).toBe(false);
    expect(isPanelOnly({ listedProtocols: ['HUB75'] })).toBe(true);
    expect(isPanelOnly({ listedProtocols: ['HUB75E', 'HUB 08', 'hub-12'] })).toBe(true);
    // A pixel protocol alongside, or no list at all, keeps it in
    expect(isPanelOnly({ listedProtocols: ['HUB75', 'WS2812B'] })).toBe(false);
    expect(isPanelOnly({ listedProtocols: [] })).toBe(false);
    expect(isPanelOnly({ listedProtocols: ['Hubble 75'] })).toBe(false);
  });

  test('hardware that records only auxiliary outputs has no pixel outputs to offer', () => {
    expect(index.controllers.has('dmxbox')).toBe(false);
    const dmx = buildControllerOption(entry('d', { outputs: { auxiliary: { DMX512: 4 } } }));
    expect(dmx.outputs).toBe(0);
    expect(drivesNoPixelStrings(dmx)).toBe(true);
    // DMX ports next to pixel outputs don't count against it
    const both = buildControllerOption(
      entry('b', { outputs: { count: 4, auxiliary: { DMX512: 1 } } })
    );
    expect(both.outputs).toBe(4);
    expect(drivesNoPixelStrings(both)).toBe(false);
    // No record of its outputs is unknown, not zero: it stays, with a note to check
    const mystery = must(index.controllers, 'mystery');
    expect(mystery.outputs).toBeNull();
    expect(drivesNoPixelStrings(mystery)).toBe(false);
  });
});

describe('dev boards as controllers', () => {
  const index = fixtureIndex();

  test('boards with recorded pixel outputs join the list, prefixed', () => {
    const esp = must(index.controllers, 'mb-esp');
    expect(esp.kind).toBe('board');
    expect(esp.path).toBe('/microboards/esp');
    expect(esp.outputs).toBe(8);
    expect(esp.dataVoltage).toBe(3.3);
    expect(esp.voltageMax).toBe(5);
    expect(esp.clockedSupport).toBe('unknown');
    expect(esp.platformTokens).toContain('esp32');
  });

  test('boards without recorded outputs are left out', () => {
    expect(index.controllers.has('mb-no-outputs')).toBe(false);
  });

  test('but every board can be the host a controller plugs into', () => {
    expect(must(index.hosts, 'mb-no-outputs').name).toBe('No Outputs');
    expect(must(index.hosts, 'mb-pi')).toMatchObject({ name: 'PiBoard', path: '/microboards/pi' });
    expect(must(index.hosts, 'mb-pi').price.tiers[0].usd).toBe(35);
  });

  test('aliases and the instruction set become platform tokens', () => {
    expect(must(index.controllers, 'mb-pi').platformTokens).toContain('piboard4');
    expect(must(index.controllers, 'mb-avr5').platformTokens).toContain('avr');
  });
});

describe('adapters as controllers', () => {
  const catalog = fixtureCatalog();
  const adapter = (id: string) => catalog.controllers.find((c) => c.id === id);

  test('offered once the outputs and the host board are known', () => {
    const ids = catalog.controllers.filter((c) => c.kind === 'adapter').map((c) => c.id);
    expect(ids).toEqual(['ad-breakout2', 'ad-dmxshield', 'ad-duo2', 'ad-plain8', 'ad-shield4']);
    expect(adapter('ad-orphan')).toBeUndefined(); // no host link
    expect(adapter('ad-noouts')).toBeUndefined(); // no outputs
    expect(adapter('ad-panelcape')).toBeUndefined(); // panel outputs only
  });

  test('carries the shared controller facts and its own page', () => {
    const shield = adapter('ad-shield4')!;
    expect(shield.path).toBe('/adapters/shield4');
    expect(shield.ref).toBe('adapters/shield4');
    expect(shield.outputs).toBe(4);
    expect(shield.clockedSupport).toBe('async');
    expect(shield.requiresHost).toBe('ESP Board or Old Board');
    expect(shield.outputConnector?.label).toBe('Screw terminals');
    expect(shield.price.tiers[0].usd).toBe(12);
  });

  test('hosts still on sale come first', () => {
    expect(adapter('ad-shield4')!.hostIds).toEqual(['mb-esp', 'mb-oldboard']);
  });

  test('a buffer IC on board means buffered outputs', () => {
    expect(adapter('ad-shield4')!.buffered).toBe(true);
    expect(adapter('ad-shield4')!.dataVoltage).toBeNull(); // buffered: 5 V by rule
    expect(adapter('ad-plain8')!.buffered).toBeNull();
  });

  test('a line transceiver on board says nothing about the pixel outputs', () => {
    // It is there for DMX, and can't put 5 V logic on a data line anyway
    expect(adapter('ad-dmxshield')!.buffered).toBeNull();
    expect(adapter('ad-dmxshield')!.dataVoltage).toBeNull();
  });

  test('only outputs recorded as unbuffered take the host’s logic level', () => {
    expect(adapter('ad-breakout2')!.dataVoltage).toBe(3.3);
    // Unrecorded is not unbuffered: most adapters exist to add a buffer
    expect(adapter('ad-plain8')!.dataVoltage).toBeNull();
  });

  test('software platforms are matched through the host boards', () => {
    const tokens = adapter('ad-shield4')!.platformTokens;
    for (const token of ['esp32', 'esp8266', 'espboard']) expect(tokens).toContain(token);
  });

  test('on one board, an adapter takes that board’s platforms, and its level if unbuffered', () => {
    const host = (id: string) => catalog.hosts.find((h) => h.id === id)!;
    // Two boards at different levels: no single level until one is chosen
    expect(adapter('ad-duo2')!.dataVoltage).toBeNull();
    const onAvr = withHost(adapter('ad-duo2')!, host('mb-avr5'));
    expect(onAvr.hostName).toBe('AVR Five');
    expect(onAvr.dataVoltage).toBe(5);
    expect(onAvr.platformTokens).toEqual(host('mb-avr5').platformTokens);
    expect(onAvr.platformTokens).not.toContain('esp32');
    // The catalog entry itself is left alone
    expect(adapter('ad-duo2')!.hostName).toBeUndefined();
    // A buffered adapter keeps its own output level
    const shield = adapter('ad-shield4')!;
    expect(withHost(shield, host('mb-oldboard')).dataVoltage).toBe(shield.dataVoltage);
    expect(withHost(shield, host('mb-oldboard')).platformTokens).not.toContain('esp32');
  });

  test('every dev board is a possible host, with its level and platform names', () => {
    const esp = catalog.hosts.find((h) => h.id === 'mb-esp')!;
    expect(esp.dataVoltage).toBe(3.3);
    expect(esp.platformTokens).toContain('esp32');
    expect(catalog.hosts.find((h) => h.id === 'mb-oldboard')!.status).toBe('discontinued');
  });
});

describe('level shifters, connectors and sources', () => {
  test('level shifter fields', () => {
    const quad = buildShifterOption(
      entry('q', { name: 'Q', io: { channels: 4 }, electrical: { max_voltage: '5.5V' } })
    );
    expect(quad.channels).toBe(4);
    expect(quad.maxVoltage).toBe(5.5);
    expect(quad.differential).toBe(false);
    // bare numbers and differential receivers
    expect(buildShifterOption(entry('n', { electrical: { max_voltage: 6 } })).maxVoltage).toBe(6);
    expect(buildShifterOption(entry('d', { io: { differential: true } })).differential).toBe(true);
    // ICs record a supply range: the top of it is the limit; packages list
    const ic = buildShifterOption(
      entry('r', {
        electrical: { supply_voltage: '1.65-5.5V' },
        physical: { packages: ['SOT-23-5', 'SC-70-5'] },
      })
    );
    expect(ic.maxVoltage).toBe(5.5);
    expect(ic.packages).toEqual(['SOT-23-5', 'SC-70-5']);
    // A board records none
    expect(buildShifterOption(entry('b', { electrical: { max_voltage: 5 } })).packages).toEqual([]);
  });

  test('an auto-direction translator has weak outputs, recorded or not', () => {
    const buffered = (io: Record<string, unknown>) =>
      buildShifterOption(entry('x', { io })).buffered;
    expect(buffered({ direction: 'auto' })).toBe(false);
    // Other directions say nothing about drive; a recorded value always wins
    expect(buffered({ direction: 'fixed' })).toBeNull();
    expect(buffered({ direction: 'dir-pin' })).toBeNull();
    expect(buffered({ direction: 'auto', buffered: true })).toBe(true);
    expect(buffered({})).toBeNull();
  });

  test('a data buffer can put 5 V logic on a pixel line', () => {
    const index = fixtureIndex();
    expect(isDataBuffer(must(index.shifters, 'quad'))).toBe(true);
    // No voltage recorded: not ruled out
    expect(isDataBuffer(must(index.shifters, 'octal'))).toBe(true);
    // Tops out at 3.6 V, or works on differential pairs
    expect(isDataBuffer(must(index.shifters, 'lowv'))).toBe(false);
    expect(isDataBuffer(must(index.shifters, 'rs485'))).toBe(false);
    expect(isDataBuffer(must(index.shifters, 'diff'))).toBe(false);
  });

  test('connector ratings parse with or without a space before the unit', () => {
    const c = buildConnectorOption(
      entry('c', {
        ratings: { max_current: '10 A', max_voltage: '300 V', ip_rating: 'IP67' },
        mechanical: { min_pins: 2, max_pins: 4, wire_to_wire: true },
      })
    );
    expect(c.contactAmps).toBe(10);
    expect(c.maxVoltage).toBe(300);
    expect(c.ip).toBe(67);
    expect(c.pinsMax).toBe(4);
    expect(
      buildConnectorOption(entry('m', { ratings: { max_current: '500mA' } })).contactAmps
    ).toBe(0.5);
  });

  test('IP ratings take the best case of a range', () => {
    expect(parseIp('IP68')).toBe(68);
    expect(parseIp('IP20-IP65')).toBe(65);
    expect(parseIp('IP65 Available')).toBe(65);
    expect(parseIp(undefined)).toBeNull();
    expect(parseIp('sealed')).toBeNull();
  });

  test('sources list what they can send, and what they run on', () => {
    const seq = buildSourceOption(
      entry('s', {
        outputs: { protocols: { artnet: 'Output', sacn: 'Both', ddp: 'Input', kinet: true } },
        price: 'free',
      })
    );
    expect(seq.outputProtocols).toEqual(['artnet', 'sacn', 'kinet']);
    expect(seq.price.tiers[0].usd).toBe(0);
    expect(seq.price.text).toBe('Free');

    const fw = buildSourceOption(
      entry('f', {
        name: 'Fw',
        aliases: ['F W'],
        platforms: { hardware: ['ESP32'] },
        price: [
          { name: 'Free', price: 0 },
          { name: 'Pro', price: { amount: 99, per: 'year' } },
        ],
      })
    );
    expect(fw.hardware).toEqual(['ESP32']);
    expect(fw.nameKeys).toEqual(['fw', 'fw']);
    // Sold in versions: priced at the cheapest, and the note names the others
    expect(fw.price.tiers[0].usd).toBe(0);
    expect(fw.price.text).toBe('Free');
    expect(fw.price.versionNote).toBe('Price is for Free; Pro is $99/year');
    expect(buildSourceOption(entry('p', { price: 299 })).price.tiers[0].usd).toBe(299);
    expect(buildSourceOption(entry('o', { price: 'contact' })).price.tiers).toHaveLength(0);
  });

  test('sources that can neither send a protocol nor run on a board are left out', () => {
    const ids = fixtureCatalog().sources.map((s) => s.id);
    expect(ids).toContain('seq');
    expect(ids).toContain('espfw');
    expect(ids).not.toContain('silent');
  });
});

describe('power supplies, fuses and wire', () => {
  const power = powerIndex();

  test('a supply is known by its output', () => {
    expect(must(power.supplies, 'box5-300')).toMatchObject({
      id: 'box5-300',
      path: '/power-supplies/box5-300',
      name: 'BOX5-300',
      status: 'active',
      form: 'enclosed',
      voltage: 5,
      amps: 60,
      watts: 300,
      ip: null,
      fan: false,
    });
    expect(must(power.supplies, 'box5-300').price.tiers).toEqual([{ qty: 1, usd: 40 }]);
    expect(must(power.supplies, 'sealed5-300')).toMatchObject({ ip: 67, ipText: 'IP67' });
    expect(must(power.supplies, 'box5-500').fan).toBe(true);
  });

  test('power follows from volts × amps, and amps from power, when one is missing', () => {
    expect(must(power.supplies, 'bare24')).toMatchObject({ voltage: 24, amps: 5, watts: 120 });
    const wattsOnly = buildSupplyOption(entry('w', { output: { voltage: '12V', power: '60W' } }));
    expect(wattsOnly).toMatchObject({ voltage: 12, amps: 5, watts: 60 });
  });

  test('what it takes from the mains, or unknown when not recorded', () => {
    const output = { voltage: '12V', power: '60W' };
    const input = { voltage: '85-264V', current: '1.4A', pfc: false };
    expect(buildSupplyOption(entry('i', { output, input }))).toMatchObject({
      inputAmps: 1.4,
      pfc: false,
    });
    expect(buildSupplyOption(entry('u', { output }))).toMatchObject({ inputAmps: null, pfc: null });
  });

  test('efficiency is a fraction, and unknown when not recorded', () => {
    const output = { voltage: '12V', power: '60W' };
    expect(buildSupplyOption(entry('e', { output, efficiency: 89 }))?.efficiency).toBeCloseTo(
      0.89,
      9
    );
    expect(buildSupplyOption(entry('u', { output }))?.efficiency).toBeNull();
  });

  test('a supply with no output on record is left out', () => {
    expect(power.supplies.has('blank')).toBe(false);
    expect(buildSupplyOption(entry('v', { output: { voltage: '12V' } }))).toBeNull();
    expect(buildSupplyOption(entry('a', { output: { current: '5A' } }))).toBeNull();
  });

  test('a supply that runs on one kind of mains only says which', () => {
    const mains = (voltage?: string) =>
      buildSupplyOption(
        entry('m', { input: { voltage }, output: { voltage: '12V', current: '5A' } })
      )?.mainsOnly;
    expect(mains('90-132V')).toBe(120);
    expect(mains('180-305V')).toBe(230);
    expect(mains('85-264V')).toBeNull();
    expect(mains('100-240V')).toBeNull();
    expect(mains(undefined)).toBeNull();
  });

  test('a supply that gives less on 120 V mains counts for its lower rating', () => {
    const output = { voltage: '12V', current: '10A', power: '120W' };
    expect(
      buildSupplyOption(entry('low', { output: { ...output, power_120v: '84W' } }))
    ).toMatchObject({ watts: 84, amps: 7, watts230: 120 });
    expect(buildSupplyOption(entry('same', { output }))).toMatchObject({
      watts: 120,
      amps: 10,
      watts230: null,
    });
  });

  test('desktop and wall-plug adapters need no mains wiring', () => {
    expect(isPlugIn(must(power.supplies, 'brick5'))).toBe(true);
    expect(isPlugIn({ form: 'wall-plug' })).toBe(true);
    expect(isPlugIn(must(power.supplies, 'box5-300'))).toBe(false);
    expect(isPlugIn({ form: undefined })).toBe(false);
  });

  test('a fuse series lists its ratings in ascending order', () => {
    const series = buildFuseOption(
      entry('f', {
        kind: 'fuse',
        fuse_type: 'ATO',
        current_ratings: [10, 3, 5, 0, 'x'],
        electrical: { max_voltage: '32V' },
      })
    );
    expect(series).toMatchObject({ fuseType: 'ATO', ratings: [3, 5, 10], maxVoltage: 32 });
    expect(must(power.fuses, 'ato-cheap').path).toBe('/fuses/ato-cheap');
    expect(must(power.fuses, 'ato-cheap').price.tiers).toEqual([{ qty: 100, usd: 0.2 }]);
  });

  test('holders and blocks are told apart from fuses by kind', () => {
    expect([...power.fuses.keys()].sort()).toEqual(['ato-cheap', 'ato-dear', 'lp58', 'mini']);
    expect([...power.holders.keys()].sort()).toEqual([
      'block12',
      'inline20',
      'inline30',
      'mini-inline',
    ]);
    expect(must(power.holders, 'block12')).toMatchObject({
      kind: 'block',
      fuseType: 'ATO',
      circuits: 12,
      maxAmps: 30,
      maxTotalAmps: 100,
      maxVoltage: 32,
      ip: null,
    });
    expect(must(power.holders, 'inline20')).toMatchObject({
      kind: 'holder',
      circuits: 1,
      maxAmps: 20,
      maxTotalAmps: null,
      ip: 67,
    });
    // each builder refuses the other kind, and an entry that doesn't say what fuse it takes
    const holder = entry('h', { kind: 'holder', fuse_type: 'ATO' });
    const series = entry('f', { kind: 'fuse', fuse_type: 'ATO', current_ratings: [5] });
    expect(buildFuseOption(holder)).toBeNull();
    expect(buildHolderOption(series)).toBeNull();
    expect(buildHolderOption(entry('n', { kind: 'holder' }))).toBeNull();
    expect(buildFuseOption(entry('e', { kind: 'fuse', fuse_type: 'ATO' }))).toBeNull();
    expect(buildHolderOption(holder)?.circuits).toBe(1);
  });

  test('a wire is known by its gauge; the rest is kept when recorded', () => {
    expect(must(power.wires, 'pair16')).toMatchObject({
      id: 'pair16',
      path: '/wire/pair16',
      awg: 16,
      conductors: 2,
      material: 'copper',
      amps: 10,
      spoolMeters: 30,
      outdoor: null,
    });
    expect(must(power.wires, 'pair16').ohmsPerMeter).toBeCloseTo(0.0135, 6);
    expect(must(power.wires, 'pair18')).toMatchObject({ ohmsPerMeter: null, amps: null });
    expect(must(power.wires, 'marine14').outdoor).toBe(true);
    expect(must(power.wires, 'unpriced10')).toMatchObject({ spoolMeters: null });
    expect(must(power.wires, 'unpriced10').price.tiers).toEqual([]);
    expect(power.wires.has('mystery')).toBe(false);
    expect(buildWireOption(entry('g', { conductor: { gauge: 12 } }))).toMatchObject({
      awg: 12,
      conductors: 1,
    });
  });

  test('only copper counts as copper', () => {
    expect(isCopper(must(power.wires, 'pair14'))).toBe(true);
    expect(isCopper({ material: 'tinned copper' })).toBe(true);
    expect(isCopper({ material: undefined })).toBe(true);
    expect(isCopper(must(power.wires, 'cca14'))).toBe(false);
    expect(isCopper({ material: 'aluminum' })).toBe(false);
  });

  test('a database without the three categories has empty lists', () => {
    const bare = fixtureCatalog();
    expect([bare.supplies, bare.fuses, bare.holders, bare.wires]).toEqual([[], [], [], []]);
    expect(powerCatalog().supplies).toHaveLength(8);
  });
});

describe('prices', () => {
  test('quantity tiers pick the deepest tier the quantity reaches', () => {
    const price = buildPrice(
      entry('p', {
        price: [
          { qty: 1000, price: 0.06 },
          { qty: 5, price: 0.1 },
          { qty: 5000, price: 0.05 },
        ],
        price_source: { vendor: 'LCSC', retrieved: '2026-07-03' },
      })
    );
    expect(price.vendor).toBe('LCSC');
    expect(price.tiers.map((t) => t.qty)).toEqual([5, 1000, 5000]);
    expect(unitPriceAt(price, 1)?.usd).toBe(0.1); // below the first tier: its price
    expect(unitPriceAt(price, 999)?.usd).toBe(0.1);
    expect(unitPriceAt(price, 1000)?.usd).toBe(0.06);
    expect(unitPriceAt(price, 40000)?.usd).toBe(0.05);
  });

  test('a product sold in versions is priced at the cheapest, and says so', () => {
    const price = buildPrice(
      entry('p', {
        price: [
          { name: 'Ready to run', price: 510, includes: 'power supply and enclosure' },
          { name: 'Bare board', price: 255 },
        ],
      })
    );
    expect(price.tiers).toEqual([{ qty: 1, usd: 255 }]);
    expect(price.versionNote).toBe(
      'Price is for Bare board; Ready to run (power supply and enclosure) is $510'
    );
    // Versions with no pixel counts are not license sizes
    const controller = buildControllerOption(
      entry('c', {
        outputs: { count: 16 },
        price: [
          { name: 'Bare board', price: 255 },
          { name: 'Ready to run', price: 510 },
        ],
      })
    );
    expect(controller.licenseTiers).toEqual([]);
    expect(controller.price.tiers[0].usd).toBe(255);
  });

  test('unpriceable values have no tiers', () => {
    for (const value of [undefined, null, 'varies', 'contact', 'unknown']) {
      const price = buildPrice(entry('p', { price: value }));
      expect(price.tiers).toHaveLength(0);
      expect(unitPriceAt(price, 10)).toBeNull();
    }
    expect(buildPrice(entry('f', { price: 'free' })).tiers[0].usd).toBe(0);
  });

  test('a published range keeps both ends through to the total', () => {
    const price = buildPrice(entry('p', { price: { amount: 0.1, max: 0.25 } }));
    expect(price.text).toBe('$0.10–0.25');
    expect(price.maxUSD).toBe(0.25);
    const cost = costOf(price, 200);
    expect(cost?.unitUSD).toBe(0.1);
    expect(cost?.unitMaxUSD).toBe(0.25);
    expect(cost?.totalUSD).toBeCloseTo(20, 9);
    expect(cost?.totalMaxUSD).toBeCloseTo(50, 9);
  });

  test('ranges in another currency convert at both ends', () => {
    const price = buildPrice(entry('p', { price: { amount: 100, max: 200, currency: 'EUR' } }));
    expect(price.currency).toBe('EUR');
    const cost = costOf(price, 1)!;
    expect(cost.unitMaxUSD! / cost.unitUSD).toBeCloseTo(2, 9);
  });

  test('a single figure has no range, and quantity tiers ignore one', () => {
    expect(costOf(buildPrice(entry('p', { price: 25 })), 3)).toMatchObject({
      unitUSD: 25,
      unitMaxUSD: null,
      totalUSD: 75,
      totalMaxUSD: null,
    });
    expect(costOf(buildPrice(entry('p', { price: 'varies' })), 3)).toBeNull();
  });
});

describe('helpers', () => {
  test('packages are summed up by what a builder can solder', () => {
    // A through-hole package is the one to name, wherever it is in the list
    expect(fmtPackages(['SOIC-14', 'DIP-14', 'TSSOP-14'])).toBe('DIP-14 (through-hole)');
    expect(fmtPackages(['PDIP-20'])).toBe('PDIP-20 (through-hole)');
    // Surface-mount only: the first two, and a sign that there are more
    expect(fmtPackages(['SOT-23-5', 'SC-70-5'])).toBe('surface-mount (SOT-23-5, SC-70-5)');
    expect(fmtPackages(['TSSOP-20', 'VSSOP-20', 'VQFN-20'])).toBe(
      'surface-mount (TSSOP-20, VSSOP-20, …)'
    );
    expect(fmtPackages([])).toBeNull();
  });

  test('nominalVoltage', () => {
    expect(nominalVoltage('12V')).toBe(12);
    expect(nominalVoltage(5)).toBe(5);
    expect(nominalVoltage('3-7.5V')).toBe(5);
    expect(nominalVoltage('9-13V')).toBe(13);
    expect(nominalVoltage(undefined)).toBeNull();
  });

  test('pixelChannels', () => {
    expect(pixelChannels(entry('a', { color: { order: 'RGB' } }))).toBe(3);
    expect(pixelChannels(entry('b', { color: { order: 'RGBW' } }))).toBe(4);
    expect(pixelChannels(entry('c', { name: 'Thing RGBW' }))).toBe(4);
    expect(pixelChannels(entry('d', { data: { channels: 5 }, color: { order: 'RGB' } }))).toBe(5);
    // Warm white, white, and amber: three dice
    expect(pixelChannels(entry('e', { name: 'Thing WWA' }))).toBe(3);
  });

  test('onlyAmps reads a fuse rating when the text gives exactly one', () => {
    expect(onlyAmps('3A')).toBe(3);
    expect(onlyAmps('7.5 A fuse per port')).toBe(7.5);
    expect(onlyAmps('5 A per port, 5 A spare')).toBe(5);
    expect(onlyAmps('5 A or 7.5 A')).toBeNull();
    expect(onlyAmps('Per port, replaceable')).toBeNull();
    expect(onlyAmps(undefined)).toBeNull();
  });

  test('isRetired', () => {
    expect(isRetired('discontinued')).toBe(true);
    expect(isRetired('end-of-life')).toBe(true);
    expect(isRetired('active')).toBe(false);
    expect(isRetired(undefined)).toBe(false);
  });
});

// The real database: only invariants, never specific values, so a data
// correction elsewhere can't fail this — but a schema change that breaks the
// designer's assumptions will. The bounds are deliberately loose: they catch
// a unit mix-up (milliamps read as amps), not an unusual part.
describe('the real database builds a sane catalog', () => {
  const db = new Map<string, BaseEntry[]>(
    CATEGORIES.map((c) => [c.id, loadCategoryData(c.id)] as [string, BaseEntry[]])
  );
  const catalog = buildCatalog(db, getRelationGraph());

  test('every list has options and unique ids', () => {
    for (const list of [
      catalog.pixels,
      catalog.controllers,
      catalog.shifters,
      catalog.connectors,
      catalog.sources,
      catalog.supplies,
      catalog.fuses,
      catalog.holders,
      catalog.wires,
    ]) {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list.map((o) => o.id)).size).toBe(list.length);
    }
  });

  test('every pixel has a usable power figure', () => {
    for (const pixel of catalog.pixels) {
      // channels are per pixel: a many-output chip counts as several pixels
      expect(pixel.channels).toBeGreaterThanOrEqual(1);
      expect(pixel.channels).toBeLessThanOrEqual(48);
      expect(Number.isInteger(pixel.pixelsPerPart)).toBe(true);
      expect(pixel.pixelsPerPart).toBeGreaterThanOrEqual(1);
      expect(pixel.channelAmps).toBeGreaterThan(0);
      // one colour channel is tens of milliamps, a watt-class pixel a few hundred
      expect(pixel.channelAmps).toBeLessThan(2);
      expect(pixelMaxWatts(pixel, pixel.voltage ?? 5)).toBeGreaterThan(0);
      for (const choice of pixel.voltageChoices) expect(choice).toBeGreaterThan(0);
      if (pixel.voltage != null && pixel.voltageChoices.length) {
        expect(pixel.voltageChoices).toContain(pixel.voltage);
      }
    }
  });

  test('controllers and boards carry consistent limits', () => {
    for (const c of catalog.controllers) {
      if (c.outputs != null) expect(c.outputs).toBeGreaterThanOrEqual(1);
      if (c.maxPerOutput != null) expect(c.maxPerOutput).toBeGreaterThan(0);
      if (c.voltageMin != null && c.voltageMax != null) {
        expect(c.voltageMin).toBeLessThanOrEqual(c.voltageMax);
      }
      if (c.kind === 'board') expect(c.id.startsWith('mb-')).toBe(true);
      for (const id of c.drives) expect(catalog.pixels.some((p) => p.id === id)).toBe(true);
      for (const id of c.hostIds) expect(catalog.hosts.some((b) => b.id === id)).toBe(true);
    }
  });

  test('power parts carry plausible ratings', () => {
    for (const supply of catalog.supplies) {
      expect(supply.voltage).toBeGreaterThanOrEqual(3);
      expect(supply.voltage).toBeLessThanOrEqual(60);
      expect(supply.amps).toBeGreaterThan(0.1);
      expect(supply.amps).toBeLessThan(400);
      // the three figures agree, within what a maker rounds
      expect(supply.watts / (supply.voltage * supply.amps)).toBeGreaterThan(0.8);
      expect(supply.watts / (supply.voltage * supply.amps)).toBeLessThan(1.25);
    }
    for (const fuse of catalog.fuses) {
      expect(fuse.ratings[0]).toBeGreaterThan(0);
      expect(fuse.ratings[fuse.ratings.length - 1]).toBeLessThanOrEqual(500);
      if (fuse.maxVoltage != null) expect(fuse.maxVoltage).toBeGreaterThanOrEqual(12);
    }
    for (const holder of catalog.holders) {
      expect(holder.circuits).toBeGreaterThanOrEqual(1);
      expect(holder.kind === 'block' || holder.circuits === 1).toBe(true);
      if (holder.maxAmps != null) expect(holder.maxAmps).toBeGreaterThanOrEqual(5);
      // a holder is only useful with a fuse series of its size in the database
      expect(catalog.fuses.some((f) => f.fuseType === holder.fuseType)).toBe(true);
    }
    for (const wire of catalog.wires) {
      expect(wire.awg).toBeGreaterThanOrEqual(0);
      expect(wire.awg).toBeLessThanOrEqual(30);
      // ohms per meter: 8 AWG is 2 mΩ, 22 AWG 53 mΩ
      if (wire.ohmsPerMeter != null) {
        expect(wire.ohmsPerMeter).toBeGreaterThan(0.0005);
        expect(wire.ohmsPerMeter).toBeLessThan(0.2);
      }
      if (wire.spoolMeters != null) expect(wire.spoolMeters).toBeGreaterThan(1);
    }
  });

  test('prices are non-negative and tiers ascend by quantity', () => {
    const priced = [
      ...catalog.pixels,
      ...catalog.controllers,
      ...catalog.shifters,
      ...catalog.connectors,
      ...catalog.supplies,
      ...catalog.fuses,
      ...catalog.holders,
      ...catalog.wires,
    ];
    for (const option of priced) {
      const tiers = option.price.tiers;
      for (let i = 0; i < tiers.length; i++) {
        expect(tiers[i].usd).toBeGreaterThanOrEqual(0);
        if (i > 0) expect(tiers[i].qty).toBeGreaterThanOrEqual(tiers[i - 1].qty);
      }
    }
  });
});

describe('controllers that need a host board', () => {
  const alone = { kind: 'controller' as const, hostIds: [] };
  const board = { kind: 'board' as const, hostIds: [] };
  const cape = { kind: 'controller' as const, requiresHost: 'PocketBeagle', hostIds: [] };
  const linked = { kind: 'controller' as const, hostIds: ['mb-pi'] };
  const shield = { kind: 'adapter' as const, hostIds: ['mb-pi'] };

  test('shields, capes, and anything linked to a host do; boards and controllers do not', () => {
    expect([alone, board, cape, linked, shield].map(needsHost)).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
  });

  test('come after the ones that work alone, each group cheapest first', () => {
    const sorted = [
      { name: 'shield $4', controller: shield, totalUSD: 4 },
      { name: 'unpriced', controller: alone, totalUSD: null },
      { name: 'unpriced cape', controller: cape, totalUSD: null },
      { name: '$200', controller: alone, totalUSD: 200 },
      { name: '$20', controller: board, totalUSD: 20 },
    ].sort(byControllerPrice);
    expect(sorted.map((r) => r.name)).toEqual([
      '$20',
      '$200',
      'unpriced',
      'shield $4',
      'unpriced cape',
    ]);
  });
});
