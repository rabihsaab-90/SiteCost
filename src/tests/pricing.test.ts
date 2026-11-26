import { describe, expect, it } from 'vitest';
import type { IndexSeries, MarketRate, PriceObservation } from '../types.ts';
import {
  buildMarketRate,
  canCompare,
  classifyFreshness,
  convertCurrency,
  convertMassVolumePrice,
  convertPricePerUnit,
  dedupeObservations,
  diffAgainstDataset,
  indexAdjust,
  indexValueAt,
  isCountryDataset,
  isIndexStale,
  isQuoteExpired,
  percentile,
  resolveMarketRate,
  summarizeIndex,
  validateObservation,
} from '../utils/pricing.ts';
import { createScenario } from '../utils/scenario.ts';

const NOW = new Date('2026-11-25T12:00:00Z');

const obs = (overrides: Partial<PriceObservation>): PriceObservation => ({
  id: 'o1',
  materialId: 'hma',
  description: 'HMA',
  sourceName: 'Example municipality',
  sourceUrl: 'https://example.org/tender.pdf',
  supplierOrProjectId: 'p1',
  region: 'CA-ON',
  currency: 'CAD',
  unit: 't',
  unitPrice: 150,
  pricingBasis: 'tender-unit-rate',
  observationDate: '2026-10-01',
  retrievedAt: '2026-11-24',
  taxIncluded: false,
  deliveryIncluded: true,
  installationIncluded: true,
  ...overrides,
});

describe('Statistics', () => {
  it('computes type-7 percentiles', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.25)).toBe(2);
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([10, 20, 30, 40, 50, 60], 0.75)).toBe(47.5);
  });
});

describe('Observation validation', () => {
  it('accepts a well-formed observation', () => expect(validateObservation(obs({}), NOW)).toEqual([]));
  it('rejects non-positive, non-finite, future-dated and badly dated prices', () => {
    expect(validateObservation(obs({ unitPrice: 0 }), NOW).length).toBeGreaterThan(0);
    expect(validateObservation(obs({ unitPrice: Number.POSITIVE_INFINITY }), NOW).length).toBeGreaterThan(0);
    expect(validateObservation(obs({ observationDate: '2027-06-01' }), NOW)).toContain('observation date is in the future');
    expect(validateObservation(obs({ observationDate: 'yesterday' }), NOW)).toContain('invalid observation date');
  });
  it('never publishes illustrative values or private quotations as observations', () => {
    expect(validateObservation(obs({ pricingBasis: 'illustrative' }), NOW).length).toBeGreaterThan(0);
    expect(validateObservation(obs({ pricingBasis: 'user-quotation' }), NOW).length).toBeGreaterThan(0);
  });
  it('detects duplicate observations', () => {
    const { unique, duplicates } = dedupeObservations([obs({}), obs({ id: 'o2' }), obs({ id: 'o3', unitPrice: 151 })]);
    expect(unique).toHaveLength(2);
    expect(duplicates).toHaveLength(1);
  });
});

describe('Normalization and comparability', () => {
  it('converts kg prices to tonne prices', () => {
    expect(convertPricePerUnit(2.4, 'kg', 't')).toBe(2400);
    expect(convertPricePerUnit(2400, 't', 'kg')).toBe(2.4);
    expect(convertPricePerUnit(10, 'm3', 't')).toBeNull();
  });
  it('converts $/t to $/m³ only with a valid density', () => {
    expect(convertMassVolumePrice(42, 't', 'm3', 2.2)).toBeCloseTo(92.4, 9);
    expect(convertMassVolumePrice(42, 't', 'm3', 0)).toBeNull();
  });
  it('blocks incompatible units, scopes and currencies', () => {
    expect(canCompare({ unit: 't', pricingBasis: 'material-only', currency: 'CAD' }, { unit: 't', pricingBasis: 'supply-and-install', currency: 'CAD' }).ok).toBe(false);
    expect(canCompare({ unit: 't', pricingBasis: 'material-only', currency: 'CAD' }, { unit: 'm3', pricingBasis: 'material-only', currency: 'CAD' }).ok).toBe(false);
    expect(canCompare({ unit: 't', pricingBasis: 'material-only', currency: 'CAD' }, { unit: 't', pricingBasis: 'material-only', currency: 'USD' }).ok).toBe(false);
  });
  it('converts currencies through CAD and rejects invalid rates', () => {
    const fx = { rates: { USD: 1.4, EUR: 1.5, JPY: 0.009 } };
    expect(convertCurrency(100, 'USD', 'CAD', fx)).toBeCloseTo(140, 9);
    expect(convertCurrency(140, 'CAD', 'USD', fx)).toBeCloseTo(100, 9);
    expect(convertCurrency(100, 'USD', 'EUR', fx)).toBeCloseTo(93.3333, 4);
    expect(convertCurrency(100, 'USD', 'GBP', fx)).toBeNull();
    expect(convertCurrency(100, 'USD', 'CAD', { rates: { USD: 0 } })).toBeNull();
    expect(convertCurrency(100, 'USD', 'CAD', null)).toBeNull();
  });
});

describe('Market benchmarks', () => {
  it('requires 5 observations from 3 independent sources for a range', () => {
    const limited = buildMarketRate([obs({ id: 'a' }), obs({ id: 'b', supplierOrProjectId: 'p2', unitPrice: 160 })], { materialId: 'hma', description: 'HMA', region: 'CA-ON', currency: 'CAD', unit: 't', pricingBasis: 'tender-unit-rate', scope: '', now: NOW })!;
    expect(limited.low).toBeNull();
    expect(limited.high).toBeNull();
    expect(limited.typical).toBe(155);
    expect(limited.methodology).toContain('Limited-data');
  });
  it('uses per-source medians so one contract cannot dominate', () => {
    const list = [
      obs({ id: '1', supplierOrProjectId: 'p1', unitPrice: 100 }),
      obs({ id: '2', supplierOrProjectId: 'p1', unitPrice: 300 }),
      obs({ id: '3', supplierOrProjectId: 'p2', unitPrice: 150 }),
      obs({ id: '4', supplierOrProjectId: 'p3', unitPrice: 160 }),
      obs({ id: '5', supplierOrProjectId: 'p4', unitPrice: 170 }),
      obs({ id: '6', supplierOrProjectId: 'p5', unitPrice: 180 }),
    ];
    const rate = buildMarketRate(list, { materialId: 'hma', description: 'HMA', region: 'CA-ON', currency: 'CAD', unit: 't', pricingBasis: 'tender-unit-rate', scope: '', now: NOW })!;
    // Source medians: p1 = 200, 150, 160, 170, 180 → sorted 150,160,170,180,200
    expect(rate.independentSourceCount).toBe(5);
    expect(rate.low).toBe(160);
    expect(rate.typical).toBe(170);
    expect(rate.high).toBe(180);
    expect(rate.confidence).toBe('high');
  });
  it('never pools incompatible pricing bases', () => {
    const rate = buildMarketRate([obs({}), obs({ id: 'x', pricingBasis: 'material-only', unitPrice: 50 })], { materialId: 'hma', description: 'HMA', region: 'CA-ON', currency: 'CAD', unit: 't', pricingBasis: 'tender-unit-rate', scope: '', now: NOW })!;
    expect(rate.observationCount).toBe(1);
  });
});

describe('Index adjustment', () => {
  it('$140 × 132 / 120 = $154 (10% increase)', () => {
    const r = indexAdjust({ price: 140, historicalIndex: 120, latestIndex: 132, historicalSeriesId: 's', latestSeriesId: 's' });
    expect(r.ok && r.adjusted).toBeCloseTo(154, 9);
    expect(r.ok && r.changePct).toBeCloseTo(10, 9);
  });
  it('rejects missing data, zero denominators and mismatched series', () => {
    expect(indexAdjust({ price: 140, historicalIndex: 0, latestIndex: 132, historicalSeriesId: 's', latestSeriesId: 's' }).ok).toBe(false);
    expect(indexAdjust({ price: 140, historicalIndex: null, latestIndex: 132, historicalSeriesId: 's', latestSeriesId: 's' }).ok).toBe(false);
    expect(indexAdjust({ price: 140, historicalIndex: 120, latestIndex: 132, historicalSeriesId: 's', latestSeriesId: 't' }).ok).toBe(false);
  });
  const series: IndexSeries = {
    id: 's', title: 'Test', sourceName: 'Test', sourceUrl: 'https://x', geography: 'CA', frequency: 'monthly', basisNote: '', licence: '', relevantMaterials: [], retrievedAt: '',
    points: Array.from({ length: 14 }, (_, i) => ({ period: `2025-${String((i % 12) + 1).padStart(2, '0')}-01`.replace('2025', i >= 12 ? '2026' : '2025'), value: 100 + i })),
  };
  it('summarizes month-on-month and year-on-year change', () => {
    const s = summarizeIndex(series)!;
    expect(s.latest.value).toBe(113);
    expect(s.changePct).toBeCloseTo((113 / 112 - 1) * 100, 9);
    expect(s.yearChangePct).toBeCloseTo((113 / 101 - 1) * 100, 9);
    expect(indexValueAt(series, '2025-03-15')).toBe(102);
  });
  it('detects stale index series against their publication schedule', () => expect(isIndexStale(series, NOW)).toBe(true));
});

describe('Freshness, quotations and fallbacks', () => {
  it('classifies observation age', () => {
    expect(classifyFreshness('2026-11-10', NOW)).toBe('recent');
    expect(classifyFreshness('2026-09-10', NOW)).toBe('moderately-recent');
    expect(classifyFreshness('2026-03-01', NOW)).toBe('historical');
    expect(classifyFreshness('2024-01-01', NOW)).toBe('stale');
    expect(classifyFreshness('2027-01-01', NOW)).toBe('invalid');
  });
  it('detects expired quotations', () => {
    expect(isQuoteExpired('2026-11-24', '2026-11-25')).toBe(true);
    expect(isQuoteExpired('2026-11-25', '2026-11-25')).toBe(false);
    expect(isQuoteExpired('', '2026-11-25')).toBe(false);
  });
  const rate = (region: string): MarketRate => ({ materialId: 'hma', description: '', region, currency: 'CAD', unit: 't', pricingBasis: 'illustrative', low: null, typical: 160, high: null, observationCount: 0, independentSourceCount: 0, confidence: 'unverified', latestObservationDate: null, lastCheckedAt: '', sources: [], methodology: '', isIndexAdjusted: false, isIllustrative: true, scope: '' });
  it('falls back area → region with a notice', () => {
    const r = resolveMarketRate([rate('CA-ON')], 'hma', { country: 'CA', region: 'ON', area: 'Greater Toronto Area' }, 'CA');
    expect(r.level).toBe('region');
    expect(r.notice).toContain('Area-level pricing unavailable');
  });
  it('falls back region → national', () => {
    expect(resolveMarketRate([rate('CA')], 'hma', { country: 'CA', region: 'BC', area: '' }, 'CA').level).toBe('national');
  });
  it('flags use of another region within the same country', () => {
    const r = resolveMarketRate([rate('CA-ON')], 'hma', { country: 'CA', region: 'QC', area: '' }, 'CA');
    expect(r.level).toBe('fallback-region');
    expect(r.notice).toContain('may not represent');
  });
  it('never substitutes another country’s prices', () => {
    const r = resolveMarketRate([rate('CA-ON')], 'hma', { country: 'AU', region: 'NSW', area: '' }, 'CA');
    expect(r.rate).toBeNull();
    expect(r.level).toBe('none');
  });
});

describe('Estimate locking and snapshots', () => {
  it('lists changes and protects manual, quoted and locked rates', () => {
    const s = createScenario('roadway');
    s.rates.hma = { value: '170', source: 'manual', locked: false };
    s.rates['granular-a'] = { value: '42.00', source: 'dataset', locked: true };
    const changes = diffAgainstDataset(s.rates, { hma: 165, 'granular-a': 44, 'granular-b': 36, 'road-excavation': 45 });
    expect(changes.find((c) => c.rateId === 'hma')!.protectedReason).toBe('Manually edited rate');
    expect(changes.find((c) => c.rateId === 'granular-a')!.protectedReason).toBe('Rate is locked');
    const gb = changes.find((c) => c.rateId === 'granular-b')!;
    expect(gb.protectedReason).toBeNull();
    expect(gb.differencePct).toBeCloseTo((1 / 35) * 100, 9);
    expect(changes.some((c) => c.rateId === 'road-excavation')).toBe(false);
  });
  it('validates downloaded dataset shape and rejects invalid JSON structures', () => {
    expect(isCountryDataset({ country: 'CA', version: '1', rates: [{ materialId: 'x', typical: 1, unit: 't' }], indexes: [] })).toBe(true);
    expect(isCountryDataset({ country: 'CA', version: '1', rates: [{ materialId: 'x', typical: -1, unit: 't' }], indexes: [] })).toBe(false);
    expect(isCountryDataset('not json')).toBe(false);
    expect(isCountryDataset(null)).toBe(false);
  });
});
