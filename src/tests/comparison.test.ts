import { describe, expect, it } from 'vitest';
import { computeSavings, diffLines, savingsLabel } from '../utils/comparison.ts';
import { calculateScenario } from '../utils/calculations.ts';
import { applyPatch, cloneScenario, createScenario, withPipeMaterial } from '../utils/scenario.ts';

describe('Value engineering savings', () => {
  it('Test 14 — $150,000 → $135,000 saves $15,000 (10%)', () => {
    const r = computeSavings(150000, 135000);
    expect(r.net).toBe(15000);
    expect(r.pct).toBeCloseTo(10, 9);
    expect(r.status).toBe('savings');
    expect(savingsLabel(r)).toBe('Potential cost savings — engineering verification required');
  });
  it('Test 15 — $100,000 → $110,000 is a cost increase of −10%', () => {
    const r = computeSavings(100000, 110000);
    expect(r.net).toBe(-10000);
    expect(r.pct).toBeCloseTo(-10, 9);
    expect(savingsLabel(r)).toBe('Cost increase');
  });
  it('Test 16 — zero baseline gives a not-applicable percentage', () => {
    const r = computeSavings(0, 5000);
    expect(r.net).toBe(-5000);
    expect(r.pct).toBeNull();
  });
  it('equal costs show "No cost difference"', () => expect(savingsLabel(computeSavings(5, 5))).toBe('No cost difference'));
});

describe('Scenario independence', () => {
  it('editing a deep copy never mutates the baseline', () => {
    const a = createScenario('podium');
    const b = cloneScenario(a);
    b.inputs.slabThickness = '225';
    b.rates.concrete.value = '300';
    b.customItems.push({ id: 'x', description: 'Pump', unit: 'm3', quantity: '1', rate: '1', waste: '0', notes: '' });
    expect(a.inputs.slabThickness).toBe('250');
    expect(a.rates.concrete.value).toBe('325.00');
    expect(a.customItems).toHaveLength(0);
    const patched = applyPatch(a, { inputs: { slabThickness: '200' } });
    expect(a.inputs.slabThickness).toBe('250');
    expect(patched.inputs.slabThickness).toBe('200');
  });
  it('identifies material, quantity and rate changes between RCP and HDPE', () => {
    const a = createScenario('storm');
    const b = withPipeMaterial(a, 'hdpe');
    const diffs = diffLines(calculateScenario(a, { currencyDecimals: 2 }).lines, calculateScenario(b, { currencyDecimals: 2 }).lines);
    const pipe = diffs.find((d) => d.id === 'pipe')!;
    expect(pipe.changes).toContain('Material change');
    expect(pipe.changes).toContain('Unit-rate change');
    expect(pipe.difference).toBe(-10000);
    expect(diffs.find((d) => d.id === 'backfill')!.changes).toContain('Quantity change');
  });
  it('identifies added and removed items', () => {
    const a = createScenario('custom');
    const b = cloneScenario(a);
    b.customItems.push({ id: 'n', description: 'New', unit: 'ea', quantity: '1', rate: '10', waste: '0', notes: '' });
    const diffs = diffLines(calculateScenario(a, { currencyDecimals: 2 }).lines, calculateScenario(b, { currencyDecimals: 2 }).lines);
    expect(diffs[0].changes).toEqual(['Added item']);
  });
});
