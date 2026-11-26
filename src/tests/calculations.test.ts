import { describe, expect, it } from 'vitest';
import { adjustedQuantity, calculateScenario, categoryTotals, computeTotals, lineCost, runTakeoff } from '../utils/calculations.ts';
import { createScenario, applyPatch, withPipeMaterial } from '../utils/scenario.ts';
import type { Scenario } from '../types.ts';

// Expected values below are calculated by hand from the specification, not from the implementation.
const ctx = { currencyDecimals: 2 };
const qty = (s: Scenario, id: string) => runTakeoff(s).quantities.find((q) => q.id === id)!.baseQuantity;
const scenario = (preset: Scenario['presetId'], inputs: Record<string, string> = {}) => applyPatch(createScenario(preset), { inputs });

describe('Structural podium formulas', () => {
  const s = scenario('podium');
  it('Test 1 — slab concrete volume = 500 × 0.25 = 125 m³', () => expect(qty(s, 'slab-concrete')).toBeCloseTo(125, 9));
  it('Test 2 — column volume = 16 × 0.4 × 0.4 × 3.5 = 8.96 m³', () => expect(qty(s, 'column-concrete')).toBeCloseTo(8.96, 9));
  it('Test 3 — reinforcement = 133.96 × 110 / 1000 = 14.7356 t', () => expect(qty(s, 'rebar')).toBeCloseTo(14.7356, 9));
  it('Test 4 — formwork: edge 22.5, columns 89.6, gross 612.1 m²', () => {
    expect(qty(s, 'edge-formwork')).toBeCloseTo(22.5, 9);
    expect(qty(s, 'column-formwork')).toBeCloseTo(89.6, 9);
    expect(qty(s, 'soffit-formwork') + qty(s, 'edge-formwork') + qty(s, 'column-formwork')).toBeCloseTo(612.1, 9);
  });
  it('deducts openings from slab concrete and soffit', () => {
    const withOpening = scenario('podium', { openingsArea: '20' });
    expect(qty(withOpening, 'slab-concrete')).toBeCloseTo(120, 9);
    expect(qty(withOpening, 'soffit-formwork')).toBeCloseTo(480, 9);
  });
  it('optionally deducts column heads from the soffit', () => {
    const s2 = applyPatch(s, { options: { deductColumnHeads: true } });
    expect(qty(s2, 'soffit-formwork')).toBeCloseTo(500 - 16 * 0.16, 9);
  });
  it('rejects fractional column counts and openings larger than the slab', () => {
    expect(calculateScenario(scenario('podium', { columnCount: '2.5' }), ctx).errors.some((e) => e.fieldId === 'columnCount')).toBe(true);
    expect(calculateScenario(scenario('podium', { openingsArea: '600' }), ctx).errors.some((e) => e.fieldId === 'openingsArea')).toBe(true);
  });
  it('accepts zero columns as an optional count', () => {
    const r = calculateScenario(scenario('podium', { columnCount: '0' }), ctx);
    expect(r.valid).toBe(true);
    expect(r.lines.find((l) => l.id === 'column-concrete')!.baseQuantity).toBe(0);
  });
});

describe('Municipal roadway formulas', () => {
  const s = scenario('roadway');
  it('Test 5 — area 1,875 m² and excavation 1,218.75 m³', () => {
    expect(runTakeoff(s).figures.area).toBeCloseTo(1875, 9);
    expect(qty(s, 'road-excavation')).toBeCloseTo(1218.75, 9);
  });
  it('Test 6 — Granular B volume 562.5 m³, mass 1,181.25 t', () => {
    expect(qty(s, 'granular-b')).toBeCloseTo(1181.25, 9);
    expect(qty(s, 'granular-b') / 2.1).toBeCloseTo(562.5, 9);
  });
  it('Test 7 — Granular A mass 618.75 t', () => expect(qty(s, 'granular-a')).toBeCloseTo(618.75, 9));
  it('Test 8 — asphalt 0.10 m combined = 450 t', () => expect(qty(s, 'hma-base') + qty(s, 'hma-surface')).toBeCloseTo(450, 9));
  it('warns (not errors) when pavement exceeds excavation', () => {
    const r = calculateScenario(scenario('roadway', { excavationDepth: '500' }), ctx);
    expect(r.valid).toBe(true);
    expect(r.warnings.some((w) => w.id === 'pavement-exceeds')).toBe(true);
  });
  it('reports remaining depth and prices optional fill only when enabled', () => {
    const deep = scenario('roadway', { excavationDepth: '700' });
    expect(calculateScenario(deep, ctx).warnings.some((w) => w.id === 'remaining-depth')).toBe(true);
    expect(calculateScenario(deep, ctx).lines.some((l) => l.id === 'imported-fill')).toBe(false);
    const withFill = applyPatch(deep, { options: { includeFill: true } });
    // Pavement = 300 + 150 + 60 + 40 = 550 mm; remaining = 700 − 550 = 150 mm → 1,875 × 0.15 = 281.25 m³
    expect(qty(withFill, 'imported-fill')).toBeCloseTo(281.25, 9);
  });
  it('never applies waste to excavation', () => {
    const line = calculateScenario(s, ctx).lines.find((l) => l.id === 'road-excavation')!;
    expect(line.wastePct).toBe(0);
    expect(line.adjustedQuantity).toBe(line.baseQuantity);
  });
});

describe('Storm servicing formulas', () => {
  const s = scenario('storm');
  it('Test 9 — trench excavation 600 m³', () => expect(qty(s, 'trench-excavation')).toBeCloseTo(600, 9));
  it('Test 10 — bedding 36 m³ and 64.8 t', () => {
    expect(runTakeoff(s).figures.vBedding).toBeCloseTo(36, 9);
    expect(qty(s, 'bedding')).toBeCloseTo(64.8, 9);
  });
  it('Test 11 — pipe displacement ≈ 47.5166 m³ and backfill ≈ 516.4834 m³', () => {
    expect(runTakeoff(s).figures.vPipe).toBeCloseTo(47.5166, 4);
    expect(qty(s, 'backfill')).toBeCloseTo(516.4834, 4);
  });
  it('sloped trench: W_top = 1.2 + 2 × 1 × 2.5 = 6.2 m, V = (1.2 + 6.2)/2 × 2.5 × 200 = 1,850 m³', () => {
    expect(qty(applyPatch(s, { options: { trenchModel: 'sloped' } }), 'trench-excavation')).toBeCloseTo(1850, 9);
  });
  it('rejects a pipe wider than the trench', () => {
    expect(calculateScenario(scenario('storm', { pipeOD: '1300' }), ctx).errors.some((e) => e.fieldId === 'pipeOD')).toBe(true);
  });
  it('rejects bedding plus pipe deeper than the trench', () => {
    expect(calculateScenario(scenario('storm', { trenchDepth: '0.6' }), ctx).errors.some((e) => e.fieldId === 'trenchDepth')).toBe(true);
  });
  it('rejects fractional manholes and deductions longer than the alignment', () => {
    expect(calculateScenario(scenario('storm', { manholeCount: '4.5' }), ctx).valid).toBe(false);
    expect(calculateScenario(scenario('storm', { pipeDeduction: '250' }), ctx).errors.some((e) => e.fieldId === 'pipeDeduction')).toBe(true);
  });
  it('deducts manhole interruptions from installed pipe and displacement', () => {
    const r = runTakeoff(scenario('storm', { pipeDeduction: '5' }));
    expect(r.quantities.find((q) => q.id === 'pipe')!.baseQuantity).toBeCloseTo(195, 9);
    expect(r.figures.vPipe).toBeCloseTo(Math.PI * 0.275 ** 2 * 195, 9);
  });
  it('switching to HDPE updates the rate and assumed outside diameter', () => {
    const hdpe = withPipeMaterial(s, 'hdpe');
    const line = calculateScenario(hdpe, ctx).lines.find((l) => l.id === 'pipe')!;
    expect(line.rateId).toBe('pipe-hdpe-450');
    expect(line.unitRate).toBe(190);
    expect(runTakeoff(hdpe).figures.vPipe).toBeCloseTo(Math.PI * 0.265 ** 2 * 200, 9);
    expect(s.options.pipeMaterial).toBe('rcp');
  });
});

describe('Waste allowances', () => {
  it('Test 12 — 125 m³ at 5% and $325/m³', () => {
    const adjusted = adjustedQuantity(125, 5, false);
    expect(adjusted).toBeCloseTo(131.25, 9);
    expect(lineCost(125, adjusted, 325, 0)).toEqual({ baseCost: 40625, wasteCost: 2031.25, amount: 42656.25 });
  });
  it('rounds discrete items up to whole units', () => {
    expect(adjustedQuantity(5, 10, true)).toBe(6);
    expect(adjustedQuantity(5, 0, true)).toBe(5);
  });
  it('applies waste only once per line', () => {
    const line = calculateScenario(scenario('podium'), ctx).lines.find((l) => l.id === 'slab-concrete')!;
    expect(line.amount).toBe(42656.25);
    expect(line.baseCost + line.wasteCost).toBe(line.amount);
  });
});

describe('Commercial markups', () => {
  const commercial = { ohpPct: 15, contingencyPct: 10, taxEnabled: true, taxes: [{ name: 'HST', rate: 13, compound: false }], applyTaxToContingency: true };
  it('Test 13 — sequential OH&P, contingency and HST', () => {
    const t = computeTotals([{ baseCost: 100000, wasteCost: 0, amount: 100000 }], commercial);
    expect(t.ohp).toBe(15000);
    expect(t.tender).toBe(115000);
    expect(t.contingency).toBe(11500);
    expect(t.subtotal).toBe(126500);
    expect(t.taxTotal).toBe(16445);
    expect(t.total).toBe(142945);
  });
  it('omits tax when disabled and handles zero markups', () => {
    const t = computeTotals([{ baseCost: 100000, wasteCost: 0, amount: 100000 }], { ...commercial, taxEnabled: false, ohpPct: 0, contingencyPct: 0 });
    expect(t.total).toBe(100000);
    expect(t.taxes).toHaveLength(0);
  });
  it('supports compound and multi-component taxes', () => {
    const t = computeTotals([{ baseCost: 1000, wasteCost: 0, amount: 1000 }], { ohpPct: 0, contingencyPct: 0, taxEnabled: true, applyTaxToContingency: true, taxes: [{ name: 'GST', rate: 5, compound: false }, { name: 'X', rate: 10, compound: true }] });
    expect(t.taxes.map((x) => x.amount)).toEqual([50, 105]);
    expect(t.total).toBe(1155);
  });
  it('can exclude the contingency reserve from the tax base', () => {
    const t = computeTotals([{ baseCost: 100000, wasteCost: 0, amount: 100000 }], { ...commercial, applyTaxToContingency: false });
    expect(t.taxTotal).toBe(14950);
  });
  it('uses zero decimals for JPY', () => {
    const t = computeTotals([{ baseCost: 1001, wasteCost: 0, amount: 1001 }], { ...commercial, taxEnabled: false, contingencyPct: 0 }, 0);
    expect(t.ohp).toBe(150);
  });
  it('the default roadway estimate reconciles line items to totals', () => {
    const r = calculateScenario(scenario('roadway'), ctx);
    const sum = r.lines.reduce((acc, l) => acc + l.amount, 0);
    expect(r.totals!.adjustedDirect).toBeCloseTo(sum, 6);
    // Hand calculation: excavation 1,218.75 × 45 = 54,843.75; Gran B 1,240.3125 t × 35 = 43,410.94;
    // Gran A 649.6875 t × 42 = 27,286.88; HMA base 278.1 t × 160 = 44,496.00; surface 185.4 t × 160 = 29,664.00
    expect(r.totals!.adjustedDirect).toBe(199701.57);
    const categorySum = categoryTotals(r.lines).reduce((acc, c) => acc + c.amount, 0);
    expect(categorySum).toBeCloseTo(r.totals!.adjustedDirect, 6);
  });
});

describe('Invalid input handling', () => {
  it.each([
    ['', 'required'],
    ['abc', 'number'],
    ['-5', 'negative'],
    ['0', 'greater than'],
    ['1e20', 'too large'],
  ])('slab area "%s" blocks the estimate', (value, message) => {
    const r = calculateScenario(scenario('podium', { slabArea: value }), ctx);
    expect(r.valid).toBe(false);
    expect(r.totals).toBeNull();
    expect(r.errors.find((e) => e.fieldId === 'slabArea')!.message.toLowerCase()).toContain(message);
  });
  it('rejects invalid percentages, rates and densities', () => {
    expect(calculateScenario(scenario('roadway', { aggregateWaste: '150' }), ctx).valid).toBe(false);
    expect(calculateScenario(scenario('roadway', { granularADensity: '0' }), ctx).valid).toBe(false);
    const s = scenario('roadway');
    s.rates.hma.value = '-1';
    expect(calculateScenario(s, ctx).errors.some((e) => e.fieldId === 'rate:hma')).toBe(true);
    const c = scenario('roadway');
    c.commercial.ohpPct = '120';
    expect(calculateScenario(c, ctx).valid).toBe(false);
  });
  it('accepts zero unit rates', () => {
    const s = scenario('roadway');
    s.rates.hma.value = '0';
    expect(calculateScenario(s, ctx).valid).toBe(true);
  });
  it('validates custom items and requires whole numbers for "ea"', () => {
    const s = createScenario('custom');
    s.customItems = [{ id: 'c1', description: 'Mobilization', unit: 'ea', quantity: '1.5', rate: '1000', waste: '0', notes: '' }];
    expect(calculateScenario(s, ctx).valid).toBe(false);
    s.customItems[0].quantity = '2';
    const r = calculateScenario(s, ctx);
    expect(r.valid).toBe(true);
    expect(r.totals!.adjustedDirect).toBe(2000);
  });
  it('empty custom estimates produce a zero, valid total with an empty-state message', () => {
    const r = calculateScenario(createScenario('custom'), ctx);
    expect(r.totals!.total).toBe(0);
    expect(r.warnings.some((w) => w.id === 'empty')).toBe(true);
  });
});
