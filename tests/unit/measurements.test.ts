import { describe, expect, test } from 'bun:test';
import { measurementsOf, unconfirmedOf } from '../../app/lib/types';

describe('measurementsOf', () => {
  const entry = {
    color: { pwm_frequency: '1.2kHz' },
    measurements: { 'color.pwm_frequency': [{ value: '4.7kHz', by: 'cpldcpu' }] },
  };

  test("a field's measurements, by dotted path", () => {
    expect(measurementsOf(entry, 'color.pwm_frequency')).toEqual([
      { value: '4.7kHz', by: 'cpldcpu' },
    ]);
  });

  test('none for an unmeasured field or an entry without measurements', () => {
    expect(measurementsOf(entry, 'electrical.channel_current')).toEqual([]);
    expect(measurementsOf({}, 'color.pwm_frequency')).toEqual([]);
    expect(measurementsOf(null, 'color.pwm_frequency')).toEqual([]);
  });
});

describe('unconfirmedOf', () => {
  test('the doubts by dotted path, or none', () => {
    const doubt = { reason: 'Two sheets disagree.', test: 'Light one LED red.' };
    expect(unconfirmedOf({ unconfirmed: { 'color.order': doubt } })).toEqual({
      'color.order': doubt,
    });
    expect(unconfirmedOf({ unconfirmed: null })).toEqual({});
    expect(unconfirmedOf({})).toEqual({});
    expect(unconfirmedOf(null)).toEqual({});
  });
});
