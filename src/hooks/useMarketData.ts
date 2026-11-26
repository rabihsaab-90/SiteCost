import { useEffect, useState } from 'react';
import type { CountryDataset, ExchangeRates, MarketManifest } from '../types.ts';
import { isCountryDataset } from '../utils/pricing.ts';
import { cacheDataset, readCachedDataset } from '../utils/storage.ts';

export type DataSource = 'live' | 'cached' | 'built-in' | 'loading';

export interface MarketData {
  manifest: MarketManifest | null;
  datasets: Record<string, CountryDataset>;
  fx: ExchangeRates | null;
  source: DataSource;
  error: string | null;
}

const base = import.meta.env.BASE_URL;

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(`${base}data/${path}`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

const isManifest = (v: unknown): v is MarketManifest => typeof v === 'object' && v !== null && typeof (v as MarketManifest).datasetVersion === 'string' && typeof (v as MarketManifest).countries === 'object';
const isFx = (v: unknown): v is ExchangeRates => typeof v === 'object' && v !== null && (v as ExchangeRates).base === 'CAD' && typeof (v as ExchangeRates).rates === 'object';

/**
 * Loads static pricing data with the documented fallback order:
 * 1. latest validated dataset deployed with the app, 2. previously cached copy,
 * 3. built-in illustrative rates (always available in the bundle).
 * Only the selected countries are loaded.
 */
export function useMarketData(countries: string[]): MarketData {
  const [state, setState] = useState<MarketData>({ manifest: null, datasets: {}, fx: null, source: 'loading', error: null });
  const key = [...new Set(countries)].sort().join(',');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let manifest: MarketManifest | null;
      let fx: ExchangeRates | null = null;
      const datasets: Record<string, CountryDataset> = {};
      let source: DataSource = 'live';
      let error: string | null = null;
      try {
        const m = await getJson('market-manifest.json');
        if (!isManifest(m)) throw new Error('Invalid manifest');
        manifest = m;
        cacheDataset('manifest', m);
      } catch (e) {
        const cached = readCachedDataset('manifest');
        manifest = isManifest(cached) ? cached : null;
        source = manifest ? 'cached' : 'built-in';
        error = `Pricing data could not be retrieved (${e instanceof Error ? e.message : 'network error'}).`;
      }
      try {
        const f = await getJson('exchange-rates.json');
        if (isFx(f)) {
          fx = f;
          cacheDataset('fx', f);
        }
      } catch {
        const cached = readCachedDataset('fx');
        fx = isFx(cached) ? cached : null;
      }
      for (const country of key.split(',').filter(Boolean)) {
        const entry = manifest?.countries[country];
        if (!entry) continue;
        try {
          const d = await getJson(entry.file);
          if (!isCountryDataset(d)) throw new Error('Invalid dataset');
          datasets[country] = d as CountryDataset;
          cacheDataset(country, d);
        } catch {
          const cached = readCachedDataset(country);
          if (isCountryDataset(cached)) {
            datasets[country] = cached as CountryDataset;
            if (source === 'live') source = 'cached';
          }
        }
      }
      if (!cancelled) setState({ manifest, datasets, fx, source, error });
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}
