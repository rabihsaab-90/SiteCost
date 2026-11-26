import { describe, expect, it } from 'vitest';
import { parseNumber, validateInput, validateRange } from '../utils/validation.ts';
import { PRESETS } from '../data/presets.ts';
import { displayUnit, fromDisplay, rateFromDisplay, rateToDisplay, toDisplay } from '../utils/unitConversion.ts';
import { currencyDecimals, roundMoney } from '../utils/formatting.ts';

const slab = PRESETS.podium.inputs.find((i) => i.id === 'slabArea')!;
const columns = PRESETS.podium.inputs.find((i) => i.id === 'columnCount')!;

describe('parseNumber', () => {
  it('never converts empty or non-numeric input to zero', () => {
    expect(parseNumber('').ok).toBe(false);
    expect(parseNumber('   ').ok).toBe(false);
    expect(parseNumber('12abc').ok).toBe(false);
    expect(parseNumber('NaN').ok).toBe(false);
    expect(parseNumber('Infinity').ok).toBe(false);
  });
  it('accepts decimals, thousands separators and exponents', () => {
    expect(parseNumber('1,250.5')).toEqual({ ok: true, value: 1250.5 });
    expect(parseNumber('.5')).toEqual({ ok: true, value: 0.5 });
    expect(parseNumber('2e3')).toEqual({ ok: true, value: 2000 });
  });
});

describe('validateInput', () => {
  it('requires positive physical dimensions', () => {
    expect(validateInput(slab, '0').ok).toBe(false);
    expect(validateInput(slab, '-1').ok).toBe(false);
    expect(validateInput(slab, '0.01').ok).toBe(true);
  });
  it('allows zero optional counts but not fractions', () => {
    expect(validateInput(columns, '0').ok).toBe(true);
    expect(validateInput(columns, '3.5').ok).toBe(false);
  });
  it('enforces documented maximums', () => expect(validateInput(slab, '2000000').ok).toBe(false));
  it('validates percentage ranges', () => {
    expect(validateRange('101', { label: 'Waste', min: 0, max: 100 }).ok).toBe(false);
    expect(validateRange('0', { label: 'Waste', min: 0, max: 100 }).ok).toBe(true);
  });
});

describe('Unit conversion and formatting', () => {
  it('10 m displays as ≈32.8084 ft without changing the SI value', () => {
    expect(toDisplay(10, 'm', 'imperial')).toBeCloseTo(32.8084, 4);
    expect(fromDisplay(toDisplay(10, 'm', 'imperial'), 'm', 'imperial')).toBeCloseTo(10, 12);
    expect(displayUnit('m', 'metric')).toEqual({ unit: 'm', factor: 1 });
  });
  it('converts volumes, masses and densities with standard factors', () => {
    expect(toDisplay(1, 'm3', 'imperial')).toBeCloseTo(1.30795, 5);
    expect(toDisplay(1, 't', 'imperial')).toBeCloseTo(1.10231, 5);
    expect(toDisplay(1, 'kg', 'imperial')).toBeCloseTo(2.20462, 5);
    expect(toDisplay(2.4, 't/m3', 'imperial')).toBeCloseTo(149.83, 2);
    expect(toDisplay(25.4, 'mm', 'imperial')).toBeCloseTo(1, 12);
  });
  it('preserves extended cost when rates are shown per imperial unit', () => {
    const qtyYd3 = toDisplay(125, 'm3', 'imperial');
    const ratePerYd3 = rateToDisplay(325, 'm3', 'imperial');
    expect(qtyYd3 * ratePerYd3).toBeCloseTo(125 * 325, 8);
    expect(rateFromDisplay(ratePerYd3, 'm3', 'imperial')).toBeCloseTo(325, 10);
  });
  it('knows currency minor units and rounds half away from zero', () => {
    expect(currencyDecimals('JPY')).toBe(0);
    expect(currencyDecimals('CAD')).toBe(2);
    expect(currencyDecimals('KWD')).toBe(3);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(-1.005)).toBe(-1.01);
    expect(roundMoney(2.5, 0)).toBe(3);
  });
});
