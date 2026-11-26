// Validation applied before any dataset is published. A failing country keeps its previous file.
import type { CountryDataset, ExchangeRates, MarketManifest } from '../../src/types.ts';
import { isValidIsoDate, validateObservation } from '../../src/utils/pricing.ts';

export function validateCountryDataset(ds: CountryDataset, now: Date): string[] {
  const problems: string[] = [];
  if (!/^[A-Z]{2}$/.test(ds.country)) problems.push('invalid country code');
  if (!/^[A-Z]{3}$/.test(ds.currency)) problems.push('invalid currency code');
  if (!ds.version) problems.push('missing version');
  for (const rate of ds.rates) {
    const where = `rate ${rate.materialId}/${rate.region}`;
    if (!Number.isFinite(rate.typical) || rate.typical < 0) problems.push(`${where}: typical must be finite and non-negative`);
    if (rate.low !== null && rate.high !== null && !(rate.low <= rate.typical && rate.typical <= rate.high)) problems.push(`${where}: low ≤ typical ≤ high violated`);
    if ((rate.low === null) !== (rate.high === null)) problems.push(`${where}: low and high must both be set or both be null`);
    if (rate.isIllustrative && (rate.low !== null || rate.confidence !== 'unverified' || rate.sources.length > 0)) problems.push(`${where}: illustrative rates must not carry ranges, sources or confidence`);
    if (!rate.isIllustrative && rate.sources.length === 0) problems.push(`${where}: source-backed rate has no observations`);
    for (const o of rate.sources) {
      const issues = validateObservation(o, now);
      if (issues.length) problems.push(`${where}: observation ${o.id}: ${issues.join(', ')}`);
    }
  }
  for (const series of ds.indexes) {
    if (!series.sourceUrl.startsWith('https://')) problems.push(`index ${series.id}: source URL must be https`);
    if (series.points.length === 0) problems.push(`index ${series.id}: no points`);
    let previous = '';
    for (const p of series.points) {
      if (!isValidIsoDate(p.period)) problems.push(`index ${series.id}: invalid period ${p.period}`);
      if (!(p.value > 0) || !Number.isFinite(p.value)) problems.push(`index ${series.id}: invalid value at ${p.period}`);
      if (p.period <= previous) problems.push(`index ${series.id}: periods not strictly increasing at ${p.period}`);
      if (new Date(p.period).getTime() > now.getTime()) problems.push(`index ${series.id}: future period ${p.period}`);
      previous = p.period;
    }
  }
  return problems;
}

export function validateExchangeRates(fx: ExchangeRates, now: Date): string[] {
  const problems: string[] = [];
  if (fx.base !== 'CAD') problems.push('exchange-rate base must be CAD');
  if (!isValidIsoDate(fx.date) || new Date(fx.date).getTime() > now.getTime()) problems.push('invalid exchange-rate date');
  for (const [code, rate] of Object.entries(fx.rates)) {
    if (!/^[A-Z]{3}$/.test(code)) problems.push(`invalid currency ${code}`);
    if (!(rate > 0) || !Number.isFinite(rate)) problems.push(`invalid rate for ${code}`);
  }
  return problems;
}

export function validateManifest(manifest: MarketManifest): string[] {
  const problems: string[] = [];
  if (manifest.schemaVersion !== 1) problems.push('unsupported manifest schema');
  if (!manifest.datasetVersion) problems.push('missing dataset version');
  for (const [code, entry] of Object.entries(manifest.countries)) {
    if (!entry.file.startsWith(`countries/${code}/`)) problems.push(`manifest file path for ${code} is outside its folder`);
  }
  return problems;
}
