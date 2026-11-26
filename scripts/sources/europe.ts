// European Central Bank euro foreign exchange reference rates (ECB Data Portal API).
// Used as an independent cross-check of Bank of Canada EUR/CAD rates.
import { fetchJson, isRecord } from '../lib/http.ts';

export async function fetchEcbEurCad(): Promise<{ date: string; cadPerEur: number }> {
  const data = await fetchJson('https://data-api.ecb.europa.eu/service/data/EXR/D.CAD.EUR.SP00.A?lastNObservations=1&format=jsondata');
  if (!isRecord(data)) throw new Error('Unexpected ECB response');
  const { dataSets, structure } = data;
  if (!Array.isArray(dataSets) || !isRecord(dataSets[0]) || !isRecord(dataSets[0].series)) throw new Error('Unexpected ECB response');
  const firstSeries = Object.values(dataSets[0].series)[0];
  if (!isRecord(firstSeries) || !isRecord(firstSeries.observations)) throw new Error('No ECB observations');
  const observation = Object.values(firstSeries.observations)[0];
  const value = Array.isArray(observation) ? Number(observation[0]) : Number.NaN;
  let date = '';
  if (isRecord(structure) && isRecord(structure.dimensions) && Array.isArray(structure.dimensions.observation)) {
    const time = structure.dimensions.observation.find((d) => isRecord(d) && d.id === 'TIME_PERIOD');
    if (isRecord(time) && Array.isArray(time.values) && isRecord(time.values[0])) date = String(time.values[0].id);
  }
  if (!(value > 0)) throw new Error('Invalid ECB rate');
  return { date, cadPerEur: value };
}
