import { describe, expect, it } from 'vitest';
import type { OptimizationSettings, ProjectConstraints, Scenario, SupplierOffer } from '../types.ts';
import { applySelected, runOptimizer } from '../utils/optimization.ts';
import { applyPatch, createScenario } from '../utils/scenario.ts';
import { calculateScenario } from '../utils/calculations.ts';
import { deliveryTrips, distanceTransportCost, packagedPurchase, rankSuppliers, totalProcurementCost, tripTransportCost } from '../utils/procurement.ts';
import { lifecycleCost, paretoFront, presentValue } from '../utils/lifecycleCost.ts';

const settings = (overrides: Partial<OptimizationSettings> = {}): OptimizationSettings => ({ mode: 'balanced', priority: 'initial-cost', budgetTarget: '', includeDesignAlternatives: false, uncertaintyPct: '10', ...overrides });
const noConstraints = (): ProjectConstraints => ({ inputs: {}, lockPipeMaterial: false, lockedRates: [] });

/** A scenario with no markups or tax so expected values are easy to verify by hand. */
function bare(preset: Scenario['presetId']): Scenario {
  const s = createScenario(preset);
  s.commercial.ohpPct = '0';
  s.commercial.contingencyPct = '0';
  s.commercial.tax.enabled = false;
  return s;
}

const offer = (overrides: Partial<SupplierOffer>): SupplierOffer => ({ id: 'o1', rateId: 'manhole', supplier: 'Supplier B', unitPrice: '95', deliveryCharge: '400', specificationMatched: true, scopeMatched: true, quoteExpiry: '', notes: '', ...overrides });
const run = (scenario: Scenario, extra: Partial<Parameters<typeof runOptimizer>[0]> = {}) =>
  runOptimizer({ scenario, constraints: noConstraints(), settings: settings(), offers: [], datasetVersion: 'test', currencyDecimals: 2, today: '2026-11-25', ...extra });

describe('Procurement arithmetic', () => {
  it('Case 1 — Supplier A $10,500 vs Supplier B $9,900 saves $600', () => {
    const a = totalProcurementCost({ quantity: 100, unitPrice: 100, deliveryCharge: 500 });
    const b = totalProcurementCost({ quantity: 100, unitPrice: 95, deliveryCharge: 400 });
    expect(a).toBe(10500);
    expect(b).toBe(9900);
    expect(a - b).toBe(600);
  });
  it('Case 2 — a lower unit price with high delivery is more expensive overall', () => {
    const ranked = rankSuppliers([
      { id: 'b', supplier: 'B', quantity: 100, unitPrice: 90, deliveryCharge: 2000, specificationMatched: true, scopeMatched: true },
      { id: 'a', supplier: 'A', quantity: 100, unitPrice: 100, deliveryCharge: 500, specificationMatched: true, scopeMatched: true },
    ]);
    expect(ranked.map((r) => [r.id, r.total])).toEqual([['a', 10500], ['b', 11000]]);
  });
  it('rounds packaged purchases up and never under-orders', () => {
    const p = packagedPurchase(100, 5, 20);
    expect(p.requiredQuantity).toBeCloseTo(105, 9);
    expect(p.packageCount).toBe(6);
    expect(p.purchasedQuantity).toBe(120);
    expect(p.excess).toBeCloseTo(15, 9);
    expect(packagedPurchase(10, 0, 20, 50).purchasedQuantity).toBe(60);
  });
  it('computes delivery trips and transport costs', () => {
    expect(deliveryTrips(140.66, 8)).toBe(18);
    expect(deliveryTrips(16, 8)).toBe(2);
    expect(tripTransportCost(16, 8, 250)).toBe(500);
    expect(distanceTransportCost(120, 3.5, 100, 20)).toBe(540);
    expect(() => deliveryTrips(10, 0)).toThrow();
  });
});

describe('Optimizer classification and constraints', () => {
  it('classifies a cheaper, specification-matched offer and applies it through full recalculation', () => {
    const s = bare('storm');
    const result = run(s, { offers: [offer({ unitPrice: '5000', deliveryCharge: '400' })] });
    const rec = result.recommendations.find((r) => r.id === 'offer-o1')!;
    // Current manholes: 5 × 5,500 = 27,500; offer: 5 × 5,000 + 400 = 25,400 → saves 2,100
    expect(rec.status).toBe('specification-matched-procurement');
    expect(rec.estimatedSavings).toBe(2100);
  });
  it('marks offers without documented equivalence as insufficient information', () => {
    const result = run(bare('storm'), { offers: [offer({ unitPrice: '5000', specificationMatched: false })] });
    expect(result.recommendations[0].status).toBe('insufficient-information');
    expect(result.steps.at(-1)!.total).toBe(result.baselineTotal);
  });
  it('rejects an offer whose total cost is higher despite a lower unit price', () => {
    const result = run(bare('storm'), { offers: [offer({ unitPrice: '5400', deliveryCharge: '2000' })] });
    expect(result.recommendations[0].status).toBe('rejected');
    expect(result.recommendations[0].affectedConstraints[0]).toContain('despite a lower advertised unit price');
  });
  it('never changes locked rates', () => {
    const result = runOptimizer({ scenario: bare('storm'), constraints: { ...noConstraints(), lockedRates: ['manhole'] }, settings: settings(), offers: [offer({ unitPrice: '1' })], datasetVersion: 't', currencyDecimals: 2, today: '2026-11-25' });
    expect(result.recommendations[0].status).toBe('rejected');
  });
  it('Case 3 — rejects a slab reduction below a mandatory minimum', () => {
    const constraints: ProjectConstraints = { ...noConstraints(), inputs: { slabThickness: { locked: false, min: '250' } } };
    const result = runOptimizer({ scenario: bare('podium'), constraints, settings: settings({ includeDesignAlternatives: true }), offers: [], datasetVersion: 't', currencyDecimals: 2, today: '2026-11-25' });
    const design = result.recommendations.find((r) => r.category === 'design')!;
    expect(design.status).toBe('rejected');
    expect(design.affectedConstraints[0]).toContain('below the mandatory minimum of 250');
    expect(design.estimatedSavings).toBeGreaterThan(0);
  });
  it('Case 4 — RCP to HDPE requires engineering review and is excluded from optimized totals', () => {
    const result = run(bare('storm'), { settings: settings({ includeDesignAlternatives: true }) });
    const design = result.recommendations.find((r) => r.category === 'design')!;
    expect(design.status).toBe('engineering-review-required');
    expect(design.requiresEngineeringReview).toBe(true);
    expect(result.optimizedTotal).toBe(result.baselineTotal);
    expect(result.engineeringReviewSavings).toBe(design.estimatedSavings);
  });
  it('does not generate design alternatives unless requested', () => {
    expect(run(bare('storm')).recommendations.some((r) => r.category === 'design')).toBe(false);
  });
  it('flags excessive waste as conditional, and rejects it when the waste input is locked', () => {
    const s = bare('podium');
    s.inputs.concreteWaste = '8';
    const open = run(s).recommendations.find((r) => r.id === 'waste-concreteWaste')!;
    expect(open.status).toBe('conditional-efficiency');
    // Concrete 133.96 m³ × (1.08 − 1.05) × $325 = $1,306.11 (rounded per line)
    expect(open.estimatedSavings).toBeCloseTo(1306.11, 1);
    const locked = runOptimizer({ scenario: s, constraints: { ...noConstraints(), inputs: { concreteWaste: { locked: true, min: '' } } }, settings: settings(), offers: [], datasetVersion: 't', currencyDecimals: 2, today: '2026-11-25' });
    expect(locked.recommendations.find((r) => r.id === 'waste-concreteWaste')!.status).toBe('rejected');
  });
  it('detects exact duplicate custom items as confirmed corrections', () => {
    const s = bare('custom');
    s.customItems = [
      { id: 'a', description: 'Mobilization', unit: 'ea', quantity: '1', rate: '5000', waste: '0', notes: '' },
      { id: 'b', description: 'Mobilization', unit: 'ea', quantity: '1', rate: '5000', waste: '0', notes: '' },
    ];
    const result = run(s);
    expect(result.recommendations[0].status).toBe('confirmed-cost-correction');
    expect(result.recommendations[0].estimatedSavings).toBe(5000);
  });
  it('marks offers for the same rate as conflicting and only combines one', () => {
    const result = run(bare('storm'), { offers: [offer({ id: 'x', unitPrice: '5000' }), offer({ id: 'y', unitPrice: '4800' })] });
    const [best, other] = result.recommendations;
    expect(best.id).toBe('offer-y');
    expect(best.conflictingRecommendationIds).toContain('offer-x');
    expect(result.steps.at(-1)!.includedIds).toEqual(['offer-y']);
    expect(result.optimizedTotal).toBe(result.baselineTotal - best.estimatedSavings);
    void other;
  });
  it('is deterministic for identical inputs', () => {
    const s = bare('podium');
    s.inputs.concreteWaste = '8';
    expect(JSON.stringify(run(s).recommendations)).toBe(JSON.stringify(run(s).recommendations));
  });
  it('refuses to run on an invalid estimate', () => {
    const s = bare('podium');
    s.inputs.slabArea = '';
    expect(run(s).ok).toBe(false);
  });
  it('flags savings that disappear under rate uncertainty', () => {
    // Offer saves 2,100 at current rates; with manhole market rates 10% lower (4,950) the offer (fixed) costs more.
    const result = run(bare('storm'), { offers: [offer({ unitPrice: '5000', deliveryCharge: '400' })] });
    expect(result.recommendations[0].robustUnderSensitivity).toBe(false);
  });
});

describe('Combined savings', () => {
  it('Case 5 — rate and quantity changes combine to $1,450, not $1,500', () => {
    const s = bare('custom');
    // 95 units with a waste allowance that makes the priced quantity exactly 100.
    s.customItems = [{ id: 'm', description: 'Material', unit: 'm3', quantity: '95', rate: '100', waste: String((100 / 95 - 1) * 100), notes: '' }];
    const totalOf = (sc: Scenario) => calculateScenario(sc, { currencyDecimals: 2 }).totals!.total;
    expect(totalOf(s)).toBe(10000);
    expect(totalOf(s) - totalOf(applyPatch(s, { customRates: { m: '90' } }))).toBe(1000);
    expect(totalOf(s) - totalOf(applyPatch(s, { customWaste: { m: '0' } }))).toBe(500);
    const combined = applyPatch(s, { customRates: { m: '90' }, customWaste: { m: '0' } });
    expect(totalOf(combined)).toBe(8550);
    expect(totalOf(s) - totalOf(combined)).toBe(1450);
  });
  it('Case 6 — unachievable budget reports the remaining gap', () => {
    const s = bare('custom');
    s.customItems = [{ id: 'u', description: 'Precast units', unit: 'ea', quantity: '232', rate: '1000', waste: '7.7', notes: '' }];
    const result = run(s, { settings: settings({ mode: 'budget', budgetTarget: '200000' }) });
    expect(result.baselineTotal).toBe(250000);
    expect(result.optimizedTotal).toBe(232000);
    expect(result.budget!.originalGap).toBe(50000);
    expect(result.budget!.remainingGap).toBe(32000);
    expect(result.budget!.achievable).toBe(false);
    expect(result.budget!.message).toContain('cannot currently be achieved');
  });
  it('applySelected skips engineering-sensitive and conflicting recommendations', () => {
    const s = bare('storm');
    const result = run(s, { settings: settings({ includeDesignAlternatives: true }), offers: [offer({ id: 'x', unitPrice: '5000' }), offer({ id: 'y', unitPrice: '4800' })] });
    const selected = applySelected(s, result.recommendations, result.recommendations.map((r) => r.id));
    expect(selected.applied).toEqual(['offer-y']);
    expect(selected.skipped).toEqual(expect.arrayContaining(['offer-x', 'design-storm']));
    expect(s.rates.manhole.source).toBe('dataset');
  });
});

describe('Lifecycle cost', () => {
  it('Case 7 — higher initial cost B has the lower lifecycle cost', () => {
    const a = lifecycleCost({ initialCost: 100000, annualMaintenance: 3000, replacements: [], residualValue: 0 }, 25, 4);
    const b = lifecycleCost({ initialCost: 115000, annualMaintenance: 1000, replacements: [], residualValue: 0 }, 25, 4);
    expect(a.lifecycleCost).toBeCloseTo(146866, 0);
    expect(b.lifecycleCost).toBeCloseTo(130622, 0);
    expect(a.lifecycleCost - b.lifecycleCost).toBeCloseTo(16244, 0);
  });
  it('handles zero discount rates, replacements and residual value', () => {
    const r = lifecycleCost({ initialCost: 1000, annualMaintenance: 10, replacements: [{ year: 5, cost: 500 }, { year: 30, cost: 999 }], residualValue: 100 }, 10, 0);
    expect(r.lifecycleCost).toBe(1000 + 100 + 500 - 100);
    expect(presentValue(1000, 4, 1)).toBeCloseTo(961.5385, 4);
  });
  it('rejects invalid discount rates and periods', () => {
    expect(() => lifecycleCost({ initialCost: 1, annualMaintenance: 0, replacements: [], residualValue: 0 }, 10, -5)).toThrow();
    expect(() => lifecycleCost({ initialCost: 1, annualMaintenance: 0, replacements: [], residualValue: 0 }, 0, 4)).toThrow();
  });
  it('filters Pareto-dominated alternatives and does not compare unknown values', () => {
    const front = paretoFront([
      { id: 'a', objectives: [100, 2] },
      { id: 'b', objectives: [90, 3] },
      { id: 'c', objectives: [110, 3] },
      { id: 'd', objectives: [80, null] },
    ]);
    expect(front.map((f) => [f.item.id, f.dominated, f.incomparable])).toEqual([['a', false, false], ['b', false, false], ['c', true, false], ['d', false, true]]);
  });
});
