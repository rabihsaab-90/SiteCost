import type { CountryDataset, ExchangeRates, MarketConfig, PricingStrategy, RateEntry, Scenario } from '../types.ts';
import { RATE_LIBRARY } from '../data/unitRates.ts';
import { getCountryProfile, taxProfileForRegion } from '../data/countries.ts';
import { convertCurrency, resolveMarketRate, strategyValue, type ResolutionLevel } from './pricing.ts';
import { cloneScenario, defaultCommercial } from './scenario.ts';
import { parseNumber } from './validation.ts';

export interface ResolvedRate {
  rateId: string;
  value: number | null;
  level: ResolutionLevel;
  notice: string | null;
  isIllustrative: boolean;
  hasRange: boolean;
}

/** Resolves every library rate for a market using the geographic fallback order. */
export function resolveRates(dataset: CountryDataset | undefined, market: MarketConfig, strategy: PricingStrategy): ResolvedRate[] {
  return RATE_LIBRARY.map((def) => {
    if (!dataset) return { rateId: def.id, value: null, level: 'none', notice: 'No pricing dataset for this country.', isIllustrative: false, hasRange: false };
    const { rate, level, notice } = resolveMarketRate(dataset.rates, def.id, { country: market.country, region: market.region, area: market.city }, dataset.country);
    if (!rate || rate.currency !== market.currency) return { rateId: def.id, value: null, level: 'none', notice: notice ?? 'Benchmark currency differs from the project currency.', isIllustrative: false, hasRange: false };
    const value = strategyValue(rate, strategy) ?? rate.typical;
    return { rateId: def.id, value, level, notice, isIllustrative: rate.isIllustrative, hasRange: rate.low !== null && rate.high !== null };
  });
}

export interface MarketChangeOptions {
  rateHandling: 'convert' | 'manual';
  preserveManual: boolean;
  retainTax: boolean;
}

/**
 * Applies a new market to a copy of the scenario. Rates are never silently
 * reinterpreted in another currency: they are either FX-converted (and labelled)
 * or marked as requiring local entry.
 */
export function applyMarketChange(scenario: Scenario, next: MarketConfig, options: MarketChangeOptions, fx: ExchangeRates | null, dataset: CountryDataset | undefined): Scenario {
  const s = cloneScenario(scenario);
  const from = s.market.currency;
  const currencyChanged = from !== next.currency;
  const resolved = new Map(resolveRates(dataset, next, s.pricingStrategy).map((r) => [r.rateId, r]));
  const convert = (raw: string): string | null => {
    const p = parseNumber(raw);
    if (!p.ok) return null;
    const v = convertCurrency(p.value, from, next.currency, fx);
    return v === null ? null : v.toFixed(2);
  };
  const rates: Record<string, RateEntry> = {};
  for (const [rateId, entry] of Object.entries(s.rates)) {
    const local = resolved.get(rateId);
    const isUserRate = entry.source === 'manual' || entry.source === 'quote';
    if (!currencyChanged && isUserRate && options.preserveManual) {
      rates[rateId] = entry;
    } else if (local?.value != null) {
      rates[rateId] = { value: local.value.toFixed(2), source: 'dataset', locked: entry.locked, note: local.notice ?? undefined };
    } else if (!currencyChanged) {
      rates[rateId] = entry;
    } else if (options.rateHandling === 'convert') {
      const converted = convert(entry.value);
      rates[rateId] = converted
        ? { value: converted, source: 'fx-converted', locked: entry.locked, note: `Converted from ${from} at the stored exchange-rate snapshot — not local market pricing.` }
        : { value: '', source: 'missing', locked: false, note: 'Exchange rate unavailable — enter a local rate.' };
    } else {
      rates[rateId] = { value: '', source: 'missing', locked: false, note: 'Enter a local rate for this market.' };
    }
  }
  s.rates = rates;
  if (currencyChanged) {
    s.customItems = s.customItems.map((item) => {
      if (options.rateHandling === 'manual') return { ...item, rate: '', notes: item.notes || 'Enter a local rate.' };
      const converted = convert(item.rate);
      return { ...item, rate: converted ?? '', notes: converted ? `${item.notes} (rate converted from ${from})`.trim() : 'Exchange rate unavailable — enter a local rate.' };
    });
  }
  if (!options.retainTax) s.commercial = { ...s.commercial, tax: defaultCommercial(next.country, next.region).tax };
  s.market = { ...next };
  return s;
}

/** Region change within a country: follow the region's tax profile unless the user customized it. */
export function applyRegionChange(scenario: Scenario, region: string, city: string): Scenario {
  const s = cloneScenario(scenario);
  const previousDefault = taxProfileForRegion(s.market.country, s.market.region).id;
  if (s.commercial.tax.profileId === previousDefault) s.commercial.tax = defaultCommercial(s.market.country, region).tax;
  s.market = { ...s.market, region, city };
  return s;
}

export function defaultRegionFor(country: string): { region: string; city: string } {
  const profile = getCountryProfile(country);
  const region = profile.regions[0];
  return { region: region?.code ?? '', city: region?.areas?.[0] ?? '' };
}

/** Applies a pricing strategy to every dataset-sourced, unlocked rate that has a benchmark. */
export function withStrategy(scenario: Scenario, dataset: CountryDataset | undefined, strategy: PricingStrategy): Scenario {
  const s = cloneScenario(scenario);
  s.pricingStrategy = strategy;
  for (const r of resolveRates(dataset, s.market, strategy)) {
    const entry = s.rates[r.rateId];
    if (entry && entry.source === 'dataset' && !entry.locked && r.value !== null) entry.value = r.value.toFixed(2);
  }
  return s;
}

