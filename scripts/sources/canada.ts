// Canadian sources: Statistics Canada price indexes (Web Data Service) and
// Bank of Canada daily exchange rates (Valet API). Both are free, keyless,
// official APIs published for reuse with attribution.
import type { ExchangeRates, IndexSeries } from '../../src/types.ts';
import { fetchJson, isRecord } from '../lib/http.ts';

const WDS = 'https://www150.statcan.gc.ca/t1/wds/rest/getDataFromCubePidCoordAndLatestNPeriods';
const STATCAN_LICENCE = 'Statistics Canada Open Licence — https://www.statcan.gc.ca/en/reference/licence';

interface StatCanSeriesConfig {
  id: string;
  productId: number;
  coordinate: string;
  title: string;
  geography: string;
  frequency: 'monthly' | 'quarterly';
  tableUrl: string;
  relevantMaterials: string[];
}

const IPPI_URL = 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810026601';
const BCPI_URL = 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=1810028901';

export const STATCAN_SERIES: StatCanSeriesConfig[] = [
  { id: 'ca-ippi-ready-mix', productId: 18100266, coordinate: '1.311.0.0.0.0.0.0.0.0', title: 'IPPI — Ready-mixed concrete', geography: 'Canada', frequency: 'monthly', tableUrl: IPPI_URL, relevantMaterials: ['concrete'] },
  { id: 'ca-ippi-concrete-products', productId: 18100266, coordinate: '1.306.0.0.0.0.0.0.0.0', title: 'IPPI — Concrete products', geography: 'Canada', frequency: 'monthly', tableUrl: IPPI_URL, relevantMaterials: ['pipe-rcp-450', 'manhole'] },
  { id: 'ca-ippi-asphalt', productId: 18100266, coordinate: '1.154.0.0.0.0.0.0.0.0', title: 'IPPI — Asphalt (except natural) and asphalt products', geography: 'Canada', frequency: 'monthly', tableUrl: IPPI_URL, relevantMaterials: ['hma'] },
  { id: 'ca-ippi-hot-rolled-steel', productId: 18100266, coordinate: '1.161.0.0.0.0.0.0.0.0', title: 'IPPI — Hot-rolled iron or steel products', geography: 'Canada', frequency: 'monthly', tableUrl: IPPI_URL, relevantMaterials: ['rebar'] },
  { id: 'ca-bcpi-toronto-nonres-concrete', productId: 18100289, coordinate: '13.7.4.0.0.0.0.0.0.0', title: 'BCPI — Toronto, non-residential buildings, concrete division', geography: 'Toronto, Ontario', frequency: 'quarterly', tableUrl: BCPI_URL, relevantMaterials: ['concrete', 'rebar', 'formwork'] },
  { id: 'ca-bcpi-toronto-nonres-earthwork', productId: 18100289, coordinate: '13.7.22.0.0.0.0.0.0.0', title: 'BCPI — Toronto, non-residential buildings, earthwork division', geography: 'Toronto, Ontario', frequency: 'quarterly', tableUrl: BCPI_URL, relevantMaterials: ['road-excavation', 'trench-excavation', 'backfill'] },
  { id: 'ca-bcpi-toronto-nonres-utilities', productId: 18100289, coordinate: '13.7.24.0.0.0.0.0.0.0', title: 'BCPI — Toronto, non-residential buildings, utilities division', geography: 'Toronto, Ontario', frequency: 'quarterly', tableUrl: BCPI_URL, relevantMaterials: ['pipe-rcp-450', 'pipe-hdpe-450', 'manhole', 'bedding'] },
  { id: 'ca-bcpi-toronto-nonres-exterior', productId: 18100289, coordinate: '13.7.23.0.0.0.0.0.0.0', title: 'BCPI — Toronto, non-residential buildings, exterior improvements division', geography: 'Toronto, Ontario', frequency: 'quarterly', tableUrl: BCPI_URL, relevantMaterials: ['granular-a', 'granular-b', 'hma'] },
  { id: 'ca-bcpi-ontario-nonres-composite', productId: 18100289, coordinate: '11.7.1.0.0.0.0.0.0.0', title: 'BCPI — Ontario, non-residential buildings, division composite', geography: 'Ontario', frequency: 'quarterly', tableUrl: BCPI_URL, relevantMaterials: [] },
];

/** Fetches all configured StatCan series in one request. Returns successes and per-series failures. */
export async function fetchStatCanSeries(latestN = 40): Promise<{ series: IndexSeries[]; failures: string[] }> {
  const body = STATCAN_SERIES.map((s) => ({ productId: s.productId, coordinate: s.coordinate, latestN }));
  const data = await fetchJson(WDS, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  if (!Array.isArray(data)) throw new Error('Unexpected StatCan response shape');
  const retrievedAt = new Date().toISOString();
  const series: IndexSeries[] = [];
  const failures: string[] = [];
  STATCAN_SERIES.forEach((config, i) => {
    const item = data[i];
    const object = isRecord(item) && item.status === 'SUCCESS' && isRecord(item.object) ? item.object : null;
    const points = object && Array.isArray(object.vectorDataPoint)
      ? object.vectorDataPoint
          .filter(isRecord)
          .map((p) => ({ period: String(p.refPer), value: Number(p.value) }))
          .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.period) && Number.isFinite(p.value) && p.value > 0)
      : [];
    if (points.length === 0) {
      failures.push(config.id);
      return;
    }
    series.push({
      id: config.id,
      title: config.title,
      sourceName: `Statistics Canada, table ${String(config.productId).replace(/(\d{2})(\d{2})(\d{4})/, '$1-$2-$3-01')} (vector v${object?.vectorId})`,
      sourceUrl: config.tableUrl,
      geography: config.geography,
      frequency: config.frequency,
      basisNote: 'Price index — not a dollar price. See the source table for the index base period.',
      licence: STATCAN_LICENCE,
      relevantMaterials: config.relevantMaterials,
      points: points.sort((a, b) => a.period.localeCompare(b.period)),
      retrievedAt,
    });
  });
  return { series, failures };
}

const BOC_SERIES = ['USD', 'EUR', 'GBP', 'AUD', 'NZD', 'JPY', 'INR', 'SAR', 'ZAR', 'SGD', 'CHF', 'CNY', 'HKD', 'MXN', 'NOK', 'SEK', 'KRW', 'BRL'];

/** Latest Bank of Canada daily average rates, expressed as CAD per unit of foreign currency. */
export async function fetchBankOfCanadaFx(): Promise<ExchangeRates> {
  const url = `https://www.bankofcanada.ca/valet/observations/${BOC_SERIES.map((c) => `FX${c}CAD`).join(',')}/json?recent=5`;
  const data = await fetchJson(url);
  if (!isRecord(data) || !Array.isArray(data.observations)) throw new Error('Unexpected Bank of Canada response shape');
  const rates: Record<string, number> = {};
  let date = '';
  // Use the most recent observation available for each series.
  for (const row of [...data.observations].filter(isRecord).sort((a, b) => String(a.d).localeCompare(String(b.d)))) {
    for (const code of BOC_SERIES) {
      const cell = row[`FX${code}CAD`];
      const value = isRecord(cell) ? Number(cell.v) : Number.NaN;
      if (Number.isFinite(value) && value > 0) {
        rates[code] = value;
        if (String(row.d) > date) date = String(row.d);
      }
    }
  }
  if (Object.keys(rates).length === 0) throw new Error('No Bank of Canada rates parsed');
  return { base: 'CAD', date, sourceName: 'Bank of Canada daily exchange rates (Valet API)', sourceUrl: 'https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates/', retrievedAt: new Date().toISOString(), rates };
}
