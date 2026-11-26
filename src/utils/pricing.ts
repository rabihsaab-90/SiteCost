// Pricing intelligence utilities shared by the React app and the scheduled
// data pipeline (scripts/). Keep this file free of runtime imports so Node can
// execute it directly with native TypeScript type stripping.
import type {
  ConfidenceLevel,
  ExchangeRates,
  IndexSeries,
  MarketRate,
  PriceObservation,
  PricingBasis,
  PricingStrategy,
  RateEntry,
} from '../types.ts';

export const PRICING_BASES: PricingBasis[] = [
  'material-only',
  'material-delivered',
  'labour-only',
  'equipment-only',
  'supply-and-install',
  'tender-unit-rate',
  'engineers-estimate',
  'index-adjusted',
  'illustrative',
  'user-quotation',
  'fx-converted',
];

export const BASIS_LABELS: Record<PricingBasis, string> = {
  'material-only': 'Material only',
  'material-delivered': 'Material delivered',
  'labour-only': 'Labour only',
  'equipment-only': 'Equipment only',
  'supply-and-install': 'Supply and installation',
  'tender-unit-rate': 'Contractor tender unit rate',
  'engineers-estimate': "Engineer's estimate",
  'index-adjusted': 'Index-adjusted benchmark',
  illustrative: 'Illustrative assumption',
  'user-quotation': 'User-entered supplier quotation',
  'fx-converted': 'Foreign-exchange converted reference',
};

/** Minimum coverage before a low/typical/high market range is published. */
export const MIN_RANGE_OBSERVATIONS = 5;
export const MIN_INDEPENDENT_SOURCES = 3;

const DAY_MS = 86_400_000;

// ---------- Statistics ----------

/**
 * Percentile using linear interpolation between closest ranks
 * (Hyndman & Fan type 7, identical to Excel PERCENTILE.INC).
 */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) throw new Error('percentile of empty set');
  if (p < 0 || p > 1) throw new Error('p must be between 0 and 1');
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (sorted.length - 1) * p;
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (rank - lower);
}

export const median = (values: number[]): number => percentile(values, 0.5);

// ---------- Dates and freshness ----------

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return false;
  return !Number.isNaN(new Date(value).getTime());
}

export type Freshness = 'recent' | 'moderately-recent' | 'historical' | 'stale' | 'invalid';

/** Freshness of a direct price observation: ≤30 d, 31–90 d, 91–365 d, >365 d. */
export function classifyFreshness(observationDate: string, now: Date): Freshness {
  if (!isValidIsoDate(observationDate)) return 'invalid';
  const age = (now.getTime() - new Date(observationDate).getTime()) / DAY_MS;
  if (age < -1) return 'invalid';
  if (age <= 30) return 'recent';
  if (age <= 90) return 'moderately-recent';
  if (age <= 365) return 'historical';
  return 'stale';
}

/** Index series are judged against their publication schedule (monthly ≈ 75 d lag, quarterly ≈ 200 d). */
export function isIndexStale(series: IndexSeries, now: Date): boolean {
  const latest = series.points.at(-1);
  if (!latest || !isValidIsoDate(latest.period)) return true;
  const age = (now.getTime() - new Date(latest.period).getTime()) / DAY_MS;
  return age > (series.frequency === 'monthly' ? 75 : 200);
}

// ---------- Observation validation ----------

const SUPPORTED_UNITS = new Set(['m', 'm2', 'm3', 'kg', 't', 'ea']);

/** Treats every observation as untrusted input. Returns a list of problems (empty = valid). */
export function validateObservation(o: PriceObservation, now: Date): string[] {
  const problems: string[] = [];
  if (!o.id) problems.push('missing id');
  if (!o.materialId) problems.push('missing materialId');
  if (!Number.isFinite(o.unitPrice) || o.unitPrice <= 0) problems.push('unit price must be positive and finite');
  if (!/^[A-Z]{3}$/.test(o.currency)) problems.push('currency must be an ISO 4217 code');
  if (!SUPPORTED_UNITS.has(o.unit)) problems.push(`unsupported unit "${o.unit}"`);
  if (!PRICING_BASES.includes(o.pricingBasis)) problems.push(`unknown pricing basis "${o.pricingBasis}"`);
  if (o.pricingBasis === 'illustrative' || o.pricingBasis === 'user-quotation') problems.push('illustrative or private quotation data cannot be published as an observation');
  if (!/^https:\/\//.test(o.sourceUrl)) problems.push('source URL must use https');
  if (!o.supplierOrProjectId) problems.push('missing supplier or project id');
  if (!isValidIsoDate(o.observationDate)) problems.push('invalid observation date');
  else if (new Date(o.observationDate).getTime() > now.getTime() + DAY_MS) problems.push('observation date is in the future');
  return problems;
}

const observationKey = (o: PriceObservation) =>
  [o.materialId, o.supplierOrProjectId, o.unit, o.currency, o.pricingBasis, o.observationDate, o.unitPrice].join('|');

export function dedupeObservations(observations: PriceObservation[]): { unique: PriceObservation[]; duplicates: PriceObservation[] } {
  const seen = new Set<string>();
  const unique: PriceObservation[] = [];
  const duplicates: PriceObservation[] = [];
  for (const o of observations) {
    const key = observationKey(o);
    if (seen.has(key)) duplicates.push(o);
    else {
      seen.add(key);
      unique.push(o);
    }
  }
  return { unique, duplicates };
}

/** Observations can only be pooled when unit, basis, currency, region and specification match. */
export function comparabilityKey(o: Pick<PriceObservation, 'materialId' | 'region' | 'currency' | 'unit' | 'pricingBasis' | 'specification'>): string {
  return [o.materialId, o.region, o.currency, o.unit, o.pricingBasis, o.specification ?? ''].join('|');
}

export function canCompare(
  a: { unit: string; pricingBasis: PricingBasis; currency: string },
  b: { unit: string; pricingBasis: PricingBasis; currency: string },
): { ok: boolean; reason?: string } {
  if (a.unit !== b.unit) return { ok: false, reason: `Incompatible units (${a.unit} vs ${b.unit}).` };
  if (a.pricingBasis !== b.pricingBasis) return { ok: false, reason: `Incompatible pricing scopes (${BASIS_LABELS[a.pricingBasis]} vs ${BASIS_LABELS[b.pricingBasis]}).` };
  if (a.currency !== b.currency) return { ok: false, reason: `Different currencies (${a.currency} vs ${b.currency}).` };
  return { ok: true };
}

// ---------- Unit and currency normalization ----------

/** Converts a price per unit between mass units (kg ↔ t). Returns null for incompatible units. */
export function convertPricePerUnit(price: number, from: string, to: string): number | null {
  if (from === to) return price;
  if (from === 'kg' && to === 't') return price * 1000;
  if (from === 't' && to === 'kg') return price / 1000;
  return null;
}

/** $/t ↔ $/m³ using a material-specific density (t/m³). */
export function convertMassVolumePrice(price: number, from: 't' | 'm3', to: 't' | 'm3', density: number): number | null {
  if (!(density > 0) || !Number.isFinite(density)) return null;
  if (from === to) return price;
  return from === 't' ? price * density : price / density;
}

/**
 * Converts using Bank of Canada style rates (CAD per unit of currency).
 * Returns null when either rate is unavailable or invalid.
 */
export function convertCurrency(amount: number, from: string, to: string, fx: Pick<ExchangeRates, 'rates'> | null): number | null {
  if (from === to) return amount;
  if (!fx) return null;
  const rateFrom = from === 'CAD' ? 1 : fx.rates[from];
  const rateTo = to === 'CAD' ? 1 : fx.rates[to];
  if (!(rateFrom > 0) || !(rateTo > 0) || !Number.isFinite(rateFrom) || !Number.isFinite(rateTo)) return null;
  return (amount * rateFrom) / rateTo;
}

// ---------- Index adjustment ----------

export type IndexAdjustment =
  | { ok: true; adjusted: number; changePct: number }
  | { ok: false; reason: string };

/** Adjusted price = historical price × (latest index / historical index). */
export function indexAdjust(args: {
  price: number;
  historicalIndex: number | null | undefined;
  latestIndex: number | null | undefined;
  historicalSeriesId: string;
  latestSeriesId: string;
}): IndexAdjustment {
  const { price, historicalIndex, latestIndex } = args;
  if (args.historicalSeriesId !== args.latestSeriesId) return { ok: false, reason: 'Index series do not match.' };
  if (historicalIndex == null || latestIndex == null) return { ok: false, reason: 'Index observation missing.' };
  if (!Number.isFinite(historicalIndex) || !Number.isFinite(latestIndex)) return { ok: false, reason: 'Index values must be finite.' };
  if (historicalIndex === 0) return { ok: false, reason: 'Historical index value is zero.' };
  if (!(price > 0)) return { ok: false, reason: 'Price must be positive.' };
  const ratio = latestIndex / historicalIndex;
  return { ok: true, adjusted: price * ratio, changePct: (ratio - 1) * 100 };
}

/** Finds the index value for the period containing a date (latest point not after the date). */
export function indexValueAt(series: IndexSeries, date: string): number | null {
  let value: number | null = null;
  for (const point of series.points) {
    if (point.period <= date) value = point.value;
  }
  return value;
}

export interface IndexChange {
  latest: { period: string; value: number };
  previous: { period: string; value: number } | null;
  yearAgo: { period: string; value: number } | null;
  changePct: number | null;
  yearChangePct: number | null;
}

export function summarizeIndex(series: IndexSeries): IndexChange | null {
  const points = series.points;
  if (points.length === 0) return null;
  const latest = points[points.length - 1];
  const previous = points.length > 1 ? points[points.length - 2] : null;
  const stepsPerYear = series.frequency === 'monthly' ? 12 : 4;
  const yearAgo = points.length > stepsPerYear ? points[points.length - 1 - stepsPerYear] : null;
  return {
    latest,
    previous,
    yearAgo,
    changePct: previous && previous.value !== 0 ? (latest.value / previous.value - 1) * 100 : null,
    yearChangePct: yearAgo && yearAgo.value !== 0 ? (latest.value / yearAgo.value - 1) * 100 : null,
  };
}

// ---------- Market benchmarks ----------

/**
 * Builds a market rate from comparable observations.
 * Observations from the same supplier/project are collapsed to their median first,
 * so several bidders on one contract (or repeated prices from one supplier) are not overweighted.
 */
export function buildMarketRate(
  observations: PriceObservation[],
  meta: { materialId: string; description: string; region: string; currency: string; unit: string; pricingBasis: PricingBasis; scope: string; now: Date },
): MarketRate | null {
  const comparable = observations.filter(
    (o) => o.materialId === meta.materialId && o.region === meta.region && o.currency === meta.currency && o.unit === meta.unit && o.pricingBasis === meta.pricingBasis,
  );
  if (comparable.length === 0) return null;
  const bySource = new Map<string, number[]>();
  for (const o of comparable) bySource.set(o.supplierOrProjectId, [...(bySource.get(o.supplierOrProjectId) ?? []), o.unitPrice]);
  const sourceValues = [...bySource.values()].map((prices) => median(prices));
  const independent = sourceValues.length;
  const hasRange = comparable.length >= MIN_RANGE_OBSERVATIONS && independent >= MIN_INDEPENDENT_SOURCES;
  const latest = comparable.map((o) => o.observationDate).sort().at(-1) ?? null;
  const typical = median(sourceValues);
  const low = hasRange ? percentile(sourceValues, 0.25) : null;
  const high = hasRange ? percentile(sourceValues, 0.75) : null;
  return {
    materialId: meta.materialId,
    description: meta.description,
    region: meta.region,
    currency: meta.currency,
    unit: meta.unit,
    pricingBasis: meta.pricingBasis,
    low,
    typical,
    high,
    observationCount: comparable.length,
    independentSourceCount: independent,
    confidence: classifyConfidence(independent, latest, meta.now, low, high, typical),
    latestObservationDate: latest,
    lastCheckedAt: meta.now.toISOString(),
    sources: comparable,
    methodology: hasRange
      ? 'Per-source medians; low = 25th percentile, typical = median, high = 75th percentile (linear interpolation).'
      : `Limited-data benchmark: median of ${independent} independent source(s). A range requires ${MIN_RANGE_OBSERVATIONS} observations from ${MIN_INDEPENDENT_SOURCES} sources.`,
    isIndexAdjusted: false,
    isIllustrative: false,
    scope: meta.scope,
  };
}

/** Confidence considers independent coverage, age and dispersion. Freshness is reported separately. */
export function classifyConfidence(independent: number, latest: string | null, now: Date, low: number | null, high: number | null, typical: number): ConfidenceLevel {
  if (independent === 0 || !latest) return 'unverified';
  const freshness = classifyFreshness(latest, now);
  const dispersion = low !== null && high !== null && typical > 0 ? (high - low) / typical : null;
  if (independent >= 5 && (freshness === 'recent' || freshness === 'moderately-recent' || freshness === 'historical') && dispersion !== null && dispersion < 0.5) return 'high';
  if (independent >= MIN_INDEPENDENT_SOURCES && freshness !== 'stale') return 'medium';
  return 'low';
}

export function strategyValue(rate: MarketRate, strategy: PricingStrategy): number | null {
  if (strategy === 'typical') return rate.typical;
  return strategy === 'low' ? rate.low : rate.high;
}

// ---------- Geographic resolution ----------

export interface MarketLocation {
  country: string;
  region: string;
  area: string;
}

export type ResolutionLevel = 'area' | 'region' | 'national' | 'fallback-region' | 'none';

/**
 * Resolves the most local benchmark: area → region → national.
 * Never substitutes another country's prices. When only a different region's
 * benchmark exists (e.g. Ontario illustrative rates for a Quebec project) it is
 * returned with an explicit fallback notice.
 */
export function resolveMarketRate(
  rates: MarketRate[],
  materialId: string,
  location: MarketLocation,
  datasetCountry: string,
): { rate: MarketRate | null; level: ResolutionLevel; notice: string | null } {
  if (datasetCountry !== location.country) {
    return { rate: null, level: 'none', notice: 'No pricing dataset for this country. Enter local rates manually.' };
  }
  const candidates = rates.filter((r) => r.materialId === materialId);
  const regionKey = `${location.country}-${location.region}`;
  const areaKey = `${regionKey}:${location.area}`;
  const byArea = candidates.find((r) => r.region === areaKey);
  if (byArea) return { rate: byArea, level: 'area', notice: null };
  const byRegion = candidates.find((r) => r.region === regionKey);
  if (byRegion) {
    return { rate: byRegion, level: 'region', notice: location.area && !location.area.endsWith('General') ? 'Area-level pricing unavailable — using regional reference rates.' : null };
  }
  const national = candidates.find((r) => r.region === location.country);
  if (national) return { rate: national, level: 'national', notice: 'Regional pricing unavailable — using national reference rates.' };
  const otherRegion = candidates.find((r) => r.region.startsWith(`${location.country}-`));
  if (otherRegion) {
    return { rate: otherRegion, level: 'fallback-region', notice: `Regional pricing unavailable — using ${otherRegion.region} reference rates, which may not represent this region.` };
  }
  return { rate: null, level: 'none', notice: 'No benchmark available. Enter a local rate.' };
}

// ---------- Snapshots and quotations ----------

export interface PriceChange {
  rateId: string;
  previous: number;
  updated: number;
  difference: number;
  differencePct: number | null;
  protectedReason: string | null;
}

/**
 * Lists rate differences between an estimate and a new dataset.
 * Manual rates, supplier quotations and locked rates are flagged as protected and are never applied automatically.
 */
export function diffAgainstDataset(
  rates: Record<string, RateEntry>,
  datasetValues: Record<string, number>,
): PriceChange[] {
  const changes: PriceChange[] = [];
  for (const [rateId, updated] of Object.entries(datasetValues)) {
    const entry = rates[rateId];
    if (!entry) continue;
    const previous = Number(entry.value);
    if (!Number.isFinite(previous) || Math.abs(previous - updated) < 1e-9) continue;
    const protectedReason = entry.locked ? 'Rate is locked' : entry.source === 'manual' ? 'Manually edited rate' : entry.source === 'quote' ? 'Supplier quotation' : null;
    changes.push({ rateId, previous, updated, difference: updated - previous, differencePct: previous === 0 ? null : ((updated - previous) / previous) * 100, protectedReason });
  }
  return changes;
}

export function isQuoteExpired(expiryDate: string, today: string): boolean {
  if (!isValidIsoDate(expiryDate)) return false;
  return expiryDate.slice(0, 10) < today.slice(0, 10);
}

/** Validates the shape of a downloaded country dataset before the app trusts it. */
export function isCountryDataset(value: unknown): value is { country: string; version: string; rates: MarketRate[]; indexes: IndexSeries[] } {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (typeof v.country !== 'string' || typeof v.version !== 'string' || !Array.isArray(v.rates) || !Array.isArray(v.indexes)) return false;
  return v.rates.every((r) => {
    const rate = r as Record<string, unknown>;
    return typeof rate.materialId === 'string' && typeof rate.typical === 'number' && Number.isFinite(rate.typical) && rate.typical >= 0 && typeof rate.unit === 'string';
  });
}
