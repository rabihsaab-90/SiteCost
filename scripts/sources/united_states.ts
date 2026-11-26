// United States: Bureau of Labor Statistics Producer Price Indexes via the
// public API v1 (no registration key; limited daily queries — weekly use is well within it).
// BLS data are US government works in the public domain.
import type { IndexSeries } from '../../src/types.ts';
import { fetchJson, isRecord } from '../lib/http.ts';

export const BLS_SERIES: { id: string; seriesId: string; title: string; relevantMaterials: string[] }[] = [
  { id: 'us-ppi-ready-mix', seriesId: 'WPU1333', title: 'PPI — Ready-mix concrete', relevantMaterials: ['concrete'] },
  { id: 'us-ppi-aggregates', seriesId: 'WPU1321', title: 'PPI — Construction sand, gravel and crushed stone', relevantMaterials: ['granular-a', 'granular-b', 'bedding'] },
  { id: 'us-ppi-steel-mill', seriesId: 'WPU1017', title: 'PPI — Steel mill products', relevantMaterials: ['rebar'] },
  { id: 'us-ppi-paving-mixtures', seriesId: 'WPU1394', title: 'PPI — Paving mixtures and blocks', relevantMaterials: ['hma'] },
  { id: 'us-ppi-asphalt', seriesId: 'WPU058102', title: 'PPI — Asphalt', relevantMaterials: ['hma'] },
];

export async function fetchBlsSeries(): Promise<{ series: IndexSeries[]; failures: string[] }> {
  const data = await fetchJson('https://api.bls.gov/publicAPI/v1/timeseries/data/', {
    method: 'POST',
    body: JSON.stringify({ seriesid: BLS_SERIES.map((s) => s.seriesId) }),
    headers: { 'Content-Type': 'application/json' },
  });
  if (!isRecord(data) || data.status !== 'REQUEST_SUCCEEDED' || !isRecord(data.Results) || !Array.isArray(data.Results.series)) {
    throw new Error('Unexpected BLS response');
  }
  const retrievedAt = new Date().toISOString();
  const series: IndexSeries[] = [];
  const failures: string[] = [];
  for (const config of BLS_SERIES) {
    const raw = data.Results.series.filter(isRecord).find((s) => s.seriesID === config.seriesId);
    const points = raw && Array.isArray(raw.data)
      ? raw.data
          .filter(isRecord)
          .filter((p) => /^M(0[1-9]|1[0-2])$/.test(String(p.period)))
          .map((p) => ({ period: `${p.year}-${String(p.period).slice(1)}-01`, value: Number(p.value) }))
          .filter((p) => Number.isFinite(p.value) && p.value > 0)
      : [];
    if (points.length === 0) {
      failures.push(config.id);
      continue;
    }
    series.push({
      id: config.id,
      title: config.title,
      sourceName: `US Bureau of Labor Statistics, series ${config.seriesId}`,
      sourceUrl: `https://data.bls.gov/timeseries/${config.seriesId}`,
      geography: 'United States',
      frequency: 'monthly',
      basisNote: 'Producer price index (base 1982 = 100 unless stated by BLS). Recent months are preliminary and subject to revision. Not a dollar price.',
      licence: 'Public domain (US Government work) — https://www.bls.gov/opub/copyright-information.htm',
      relevantMaterials: config.relevantMaterials,
      points: points.sort((a, b) => a.period.localeCompare(b.period)),
      retrievedAt,
    });
  }
  return { series, failures };
}
