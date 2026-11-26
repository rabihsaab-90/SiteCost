import type { MeasurementSystem, Metric, RateEntry } from '../types.ts';
import { formatMoney, formatNumber, formatPercent, quantityDecimals, unitLabel } from './formatting.ts';
import { displayUnit, rateToDisplay, toDisplay } from './unitConversion.ts';

export function metricText(m: Metric, currency: string, system: MeasurementSystem): { value: string; unit: string } {
  if (m.kind === 'percent') return { value: formatPercent(m.value, 2), unit: '' };
  if (m.kind === 'quantity' && m.unit) {
    const d = displayUnit(m.unit, system);
    return { value: formatNumber(toDisplay(m.value, m.unit, system), quantityDecimals(d.unit)), unit: unitLabel(d.unit) };
  }
  if (m.perUnit) {
    const d = displayUnit(m.perUnit, system);
    return { value: formatMoney(rateToDisplay(m.value, m.perUnit, system), currency), unit: `/${unitLabel(d.unit)} · ${m.taxNote}` };
  }
  return { value: formatMoney(m.value, currency), unit: '' };
}

export function provenance(entry: RateEntry | undefined, expired: boolean): { label: string; tone: 'neutral' | 'sage' | 'warning' | 'error' | 'terracotta' } {
  switch (entry?.source) {
    case 'manual':
      return { label: 'Manual rate', tone: 'sage' };
    case 'quote':
      return expired ? { label: 'Quote expired', tone: 'error' } : { label: 'Manual quote', tone: 'sage' };
    case 'fx-converted':
      return { label: 'FX-converted', tone: 'warning' };
    case 'missing':
      return { label: 'Rate required', tone: 'error' };
    default:
      return { label: 'Illustrative', tone: 'terracotta' };
  }
}

