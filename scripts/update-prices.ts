// Scheduled pricing pipeline (run weekly by .github/workflows/update-prices.yml).
// Usage: node scripts/update-prices.ts
// Requires Node ≥ 22.18 (native TypeScript type stripping). No API keys are needed.
//
// Each country updates independently. A failed source keeps its previous data,
// and a country that fails validation keeps its previous published file.
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CountryDataset, ExchangeRates, IndexSeries, ManifestCountry, MarketManifest, MarketRate, PriceObservation, SourceRegistryEntry } from '../src/types.ts';
import { ILLUSTRATIVE_CURRENCY, ILLUSTRATIVE_REGION, RATE_LIBRARY } from '../src/data/unitRates.ts';
import { buildMarketRate, comparabilityKey, dedupeObservations, validateObservation } from '../src/utils/pricing.ts';
import { fetchBankOfCanadaFx, fetchStatCanSeries } from './sources/canada.ts';
import { fetchBlsSeries } from './sources/united_states.ts';
import { fetchEcbEurCad } from './sources/europe.ts';
import { validateCountryDataset, validateExchangeRates, validateManifest } from './lib/validate.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public', 'data');
const OBSERVATIONS = join(ROOT, 'data-sources', 'observations');
const now = new Date();
const nowIso = now.toISOString();
const summary: string[] = [];

function readJson<T>(path: string): T | null {
  try {
    return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : null;
  } catch {
    summary.push(`- ⚠️ Could not parse ${path}; treating as missing.`);
    return null;
  }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

/** Removes retrieval timestamps so "no meaningful change" can be detected. */
function stable(value: unknown): string {
  return JSON.stringify(value, (key, v) => (['retrievedAt', 'generatedAt', 'lastCheckedAt', 'version'].includes(key) ? undefined : v));
}

const previousManifest = readJson<MarketManifest>(join(DATA, 'market-manifest.json'));

const REGISTRY: Omit<SourceRegistryEntry, 'status' | 'lastAttempted' | 'lastSuccessful' | 'message'>[] = [
  { id: 'statcan-ippi', organization: 'Statistics Canada', country: 'CA', coverage: 'Canada', url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810026601', accessMethod: 'Web Data Service JSON API', categories: ['concrete', 'asphalt', 'steel', 'concrete products'], dataType: 'price-index', frequency: 'Monthly', licence: 'Statistics Canada Open Licence' },
  { id: 'statcan-bcpi', organization: 'Statistics Canada', country: 'CA', coverage: 'Toronto and Ontario', url: 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810028901', accessMethod: 'Web Data Service JSON API', categories: ['concrete division', 'earthwork', 'utilities', 'exterior improvements'], dataType: 'price-index', frequency: 'Quarterly', licence: 'Statistics Canada Open Licence' },
  { id: 'boc-fx', organization: 'Bank of Canada', country: 'CA', coverage: 'International currencies vs CAD', url: 'https://www.bankofcanada.ca/valet/docs', accessMethod: 'Valet JSON API', categories: ['exchange rates'], dataType: 'exchange-rate', frequency: 'Daily (business days)', licence: 'Bank of Canada terms of use (attribution)' },
  { id: 'ecb-fx', organization: 'European Central Bank', country: 'EU', coverage: 'EUR reference rates', url: 'https://data.ecb.europa.eu/', accessMethod: 'ECB Data Portal API', categories: ['exchange rates (cross-check)'], dataType: 'exchange-rate', frequency: 'Daily (TARGET days)', licence: 'ECB data reuse policy (attribution)' },
  { id: 'bls-ppi', organization: 'US Bureau of Labor Statistics', country: 'US', coverage: 'United States', url: 'https://www.bls.gov/ppi/', accessMethod: 'Public Data API v1 (no key)', categories: ['ready-mix concrete', 'aggregates', 'steel mill products', 'paving mixtures', 'asphalt'], dataType: 'price-index', frequency: 'Monthly', licence: 'Public domain' },
  { id: 'curated-observations', organization: 'SiteCost maintainers', country: 'CA', coverage: 'Manually curated public tender and supplier observations', url: 'https://github.com/', accessMethod: 'Reviewed JSON files in data-sources/observations', categories: ['unit prices'], dataType: 'unit-price', frequency: 'Irregular', licence: 'Per observation' },
];

const status = new Map<string, Pick<SourceRegistryEntry, 'status' | 'message' | 'lastSuccessful'>>();
const previousSource = (id: string) => previousManifest?.sources.find((s) => s.id === id);
function mark(id: string, ok: boolean, message?: string, statusOverride?: SourceRegistryEntry['status']) {
  status.set(id, { status: statusOverride ?? (ok ? 'active' : 'temporarily-unavailable'), message, lastSuccessful: ok ? nowIso : previousSource(id)?.lastSuccessful ?? null });
}

/** Merges fresh series with previous ones so a failed series keeps its last-known-good data. */
function mergeSeries(fresh: IndexSeries[], previous: IndexSeries[] | undefined): IndexSeries[] {
  const byId = new Map((previous ?? []).map((s) => [s.id, s]));
  for (const s of fresh) byId.set(s.id, s);
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function curatedRates(country: string): { rates: MarketRate[]; observations: PriceObservation[] } {
  const raw = readJson<PriceObservation[]>(join(OBSERVATIONS, `${country}.json`)) ?? [];
  const valid = raw.filter((o) => {
    const issues = validateObservation(o, now);
    if (issues.length) summary.push(`- ${country}: rejected observation ${o.id ?? '?'} — ${issues.join(', ')}`);
    return issues.length === 0;
  });
  const { unique, duplicates } = dedupeObservations(valid);
  if (duplicates.length) summary.push(`- ${country}: ${duplicates.length} duplicate observation(s) ignored`);
  const groups = new Map<string, PriceObservation[]>();
  for (const o of unique) groups.set(comparabilityKey(o), [...(groups.get(comparabilityKey(o)) ?? []), o]);
  const rates: MarketRate[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    const rate = buildMarketRate(group, { materialId: first.materialId, description: first.description, region: first.region, currency: first.currency, unit: first.unit, pricingBasis: first.pricingBasis, scope: first.specification ?? '', now });
    if (rate) rates.push(rate);
  }
  return { rates, observations: unique };
}

function illustrativeRates(): MarketRate[] {
  return RATE_LIBRARY.map((r) => ({
    materialId: r.id,
    description: r.description,
    region: ILLUSTRATIVE_REGION,
    currency: ILLUSTRATIVE_CURRENCY,
    unit: r.unit,
    pricingBasis: 'illustrative',
    low: null,
    typical: r.value,
    high: null,
    observationCount: 0,
    independentSourceCount: 0,
    confidence: 'unverified',
    latestObservationDate: null,
    lastCheckedAt: nowIso,
    sources: [],
    methodology: 'Illustrative estimating assumption — not market-verified. Used only when no source-backed benchmark exists.',
    isIndexAdjusted: false,
    isIllustrative: true,
    scope: r.scope,
  }));
}

interface CountryJob {
  code: string;
  currency: string;
  includeIllustrative: boolean;
  fetchIndexes: () => Promise<{ series: IndexSeries[]; failures: string[] }>;
  sourceIds: string[];
  notes: string[];
}

const JOBS: CountryJob[] = [
  {
    code: 'CA',
    currency: 'CAD',
    includeIllustrative: true,
    fetchIndexes: fetchStatCanSeries,
    sourceIds: ['statcan-ippi', 'statcan-bcpi'],
    notes: [
      'Unit rates are Ontario illustrative assumptions unless a source-backed benchmark is listed.',
      'Statistics Canada indexes describe price movement only; they are not dollar prices.',
    ],
  },
  {
    code: 'US',
    currency: 'USD',
    includeIllustrative: false,
    fetchIndexes: fetchBlsSeries,
    sourceIds: ['bls-ppi'],
    notes: ['No US unit-rate observations are bundled. Enter local rates; BLS indexes describe national price movement only.'],
  },
];

const manifestCountries: Record<string, ManifestCountry> = { ...(previousManifest?.countries ?? {}) };
let anyChange = false;

async function runCountry(job: CountryJob): Promise<void> {
  const path = join(DATA, 'countries', job.code, 'rates.json');
  const previous = readJson<CountryDataset>(path);
  let indexes = previous?.indexes ?? [];
  try {
    const { series, failures } = await job.fetchIndexes();
    indexes = mergeSeries(series, previous?.indexes);
    for (const id of job.sourceIds) mark(id, failures.length < series.length + failures.length, failures.length ? `Series kept from previous data: ${failures.join(', ')}` : undefined);
    summary.push(`- ${job.code}: ${series.length} index series retrieved${failures.length ? `, ${failures.length} failed (previous data kept)` : ''}`);
  } catch (error) {
    for (const id of job.sourceIds) mark(id, false, String(error));
    summary.push(`- ${job.code}: index retrieval failed (${String(error)}); previous series kept`);
  }
  const curated = curatedRates(job.code);
  const rates = [...curated.rates, ...(job.includeIllustrative ? illustrativeRates() : [])];
  const candidate: CountryDataset = { country: job.code, version: versionString(), generatedAt: nowIso, currency: job.currency, rates, indexes, notes: job.notes };
  const problems = validateCountryDataset(candidate, now);
  if (problems.length) {
    summary.push(`- ❌ ${job.code}: validation failed — previous dataset kept:\n  - ${problems.join('\n  - ')}`);
    process.exitCode = 1;
    return;
  }
  const history = { country: job.code, observations: curated.observations };
  if (previous && stable(previous) === stable(candidate)) {
    summary.push(`- ${job.code}: no meaningful change`);
  } else {
    anyChange = true;
    writeJson(path, candidate);
    writeJson(join(DATA, 'countries', job.code, 'history.json'), history);
    summary.push(`- ${job.code}: dataset updated`);
  }
  const verified = rates.filter((r) => !r.isIllustrative);
  const latestIndex = indexes.flatMap((s) => s.points.slice(-1).map((p) => p.period)).sort().at(-1) ?? null;
  manifestCountries[job.code] = {
    file: `countries/${job.code}/rates.json`,
    coverage: verified.some((r) => r.low !== null) ? 'verified' : verified.length > 0 ? 'partial' : indexes.length > 0 ? 'index-supported' : 'manual',
    verifiedObservationCount: curated.observations.length,
    illustrativeRateCount: rates.filter((r) => r.isIllustrative).length,
    indexSeriesCount: indexes.length,
    latestObservationDate: curated.observations.map((o) => o.observationDate).sort().at(-1) ?? null,
    latestIndexPeriod: latestIndex,
  };
}

function versionString(): string {
  return `${nowIso.slice(0, 10).replace(/-/g, '.')}-${nowIso.slice(11, 16).replace(':', '')}`;
}

async function runFx(): Promise<void> {
  const path = join(DATA, 'exchange-rates.json');
  const previous = readJson<ExchangeRates>(path);
  try {
    const fx = await fetchBankOfCanadaFx();
    const problems = validateExchangeRates(fx, now);
    if (problems.length) throw new Error(problems.join(', '));
    mark('boc-fx', true);
    try {
      const ecb = await fetchEcbEurCad();
      const diff = fx.rates.EUR ? Math.abs(fx.rates.EUR - ecb.cadPerEur) / ecb.cadPerEur : 0;
      mark('ecb-fx', true, `EUR/CAD cross-check difference ${(diff * 100).toFixed(2)}% (ECB ${ecb.date})`, diff > 0.02 ? 'requires-manual-review' : 'active');
    } catch (error) {
      mark('ecb-fx', false, String(error));
    }
    if (!previous || stable(previous) !== stable(fx)) {
      anyChange = true;
      writeJson(path, fx);
      summary.push(`- FX: Bank of Canada rates for ${fx.date} (${Object.keys(fx.rates).length} currencies)`);
    } else summary.push('- FX: no change');
  } catch (error) {
    mark('boc-fx', false, String(error));
    summary.push(`- FX: retrieval failed (${String(error)}); previous rates kept`);
  }
}

await Promise.allSettled([...JOBS.map(runCountry), runFx()]);

const curatedCount = Object.values(manifestCountries).reduce((sum, c) => sum + c.verifiedObservationCount, 0);
mark('curated-observations', curatedCount > 0, curatedCount > 0 ? undefined : 'No curated observations yet', curatedCount > 0 ? 'active' : 'requires-manual-review');

const manifest: MarketManifest = {
  schemaVersion: 1,
  datasetVersion: anyChange ? versionString() : previousManifest?.datasetVersion ?? versionString(),
  generatedAt: anyChange ? nowIso : previousManifest?.generatedAt ?? nowIso,
  lastAttemptedAt: nowIso,
  lastSuccessfulAt: process.exitCode !== 1 ? nowIso : previousManifest?.lastSuccessfulAt ?? nowIso,
  countries: manifestCountries,
  sources: REGISTRY.map((entry) => ({ ...entry, lastAttempted: nowIso, lastSuccessful: null, status: 'disabled', ...status.get(entry.id) })),
};

const manifestProblems = validateManifest(manifest);
if (manifestProblems.length) {
  summary.push(`- ❌ Manifest invalid: ${manifestProblems.join(', ')}`);
  process.exitCode = 1;
} else if (anyChange || !previousManifest) {
  writeJson(join(DATA, 'market-manifest.json'), manifest);
  writeJson(join(DATA, 'material-catalog.json'), RATE_LIBRARY.map(({ id, description, unit, category, scope }) => ({ id, description, unit, category, scope })));
} else {
  summary.push('- No meaningful data changes; files left untouched (no commit needed).');
}

const report = `## SiteCost pricing update — ${nowIso}\n\n${summary.join('\n')}\n`;
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
