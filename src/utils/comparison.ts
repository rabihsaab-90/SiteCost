import type { CalculatedLine, CommercialSettings, EstimateTotals } from '../types.ts';
import { roundMoney } from './formatting.ts';

export type SavingsStatus = 'savings' | 'increase' | 'equal';

export interface SavingsResult {
  baseline: number;
  alternative: number;
  net: number;
  /** null when the baseline is zero (percentage not applicable). */
  pct: number | null;
  status: SavingsStatus;
}

/** Net savings = baseline − alternative; percentage relative to the baseline. */
export function computeSavings(baseline: number, alternative: number, decimals = 2): SavingsResult {
  const net = roundMoney(baseline - alternative, decimals);
  const pct = baseline === 0 ? null : ((baseline - alternative) / baseline) * 100;
  const status: SavingsStatus = net > 0 ? 'savings' : net < 0 ? 'increase' : 'equal';
  return { baseline, alternative, net, pct, status };
}

export function savingsLabel(result: SavingsResult): string {
  if (result.status === 'equal') return 'No cost difference';
  if (result.status === 'increase') return 'Cost increase';
  return 'Potential cost savings — engineering verification required';
}

export interface LineDifference {
  id: string;
  description: string;
  baseline: number | null;
  alternative: number | null;
  difference: number;
  changes: string[];
}

/** Compares line items by stable id. Difference = alternative − baseline. */
export function diffLines(a: CalculatedLine[], b: CalculatedLine[], decimals = 2): LineDifference[] {
  const rows: LineDifference[] = [];
  const bById = new Map(b.map((line) => [line.id, line]));
  for (const lineA of a) {
    const lineB = bById.get(lineA.id);
    if (!lineB) {
      rows.push({ id: lineA.id, description: lineA.description, baseline: lineA.amount, alternative: null, difference: -lineA.amount, changes: ['Removed item'] });
      continue;
    }
    const changes: string[] = [];
    if (lineA.description !== lineB.description || lineA.rateId !== lineB.rateId) changes.push('Material change');
    if (Math.abs(lineA.adjustedQuantity - lineB.adjustedQuantity) > 1e-9) changes.push('Quantity change');
    if (Math.abs(lineA.unitRate - lineB.unitRate) > 1e-9) changes.push('Unit-rate change');
    if (lineA.wastePct !== lineB.wastePct) changes.push('Waste change');
    rows.push({
      id: lineA.id,
      description: lineA.description === lineB.description ? lineA.description : `${lineA.description} → ${lineB.description}`,
      baseline: lineA.amount,
      alternative: lineB.amount,
      difference: roundMoney(lineB.amount - lineA.amount, decimals),
      changes,
    });
  }
  const aIds = new Set(a.map((line) => line.id));
  for (const lineB of b) {
    if (!aIds.has(lineB.id)) rows.push({ id: lineB.id, description: lineB.description, baseline: null, alternative: lineB.amount, difference: lineB.amount, changes: ['Added item'] });
  }
  return rows;
}

export function commercialDifferences(a: CommercialSettings, b: CommercialSettings): string[] {
  const diffs: string[] = [];
  if (a.ohpPct !== b.ohpPct) diffs.push(`Overhead and profit: ${a.ohpPct}% vs ${b.ohpPct}%`);
  if (a.contingencyPct !== b.contingencyPct) diffs.push(`Contingency: ${a.contingencyPct}% vs ${b.contingencyPct}%`);
  const taxA = a.tax.enabled ? a.tax.components.map((c) => `${c.name} ${c.rate}%`).join(' + ') : 'none';
  const taxB = b.tax.enabled ? b.tax.components.map((c) => `${c.name} ${c.rate}%`).join(' + ') : 'none';
  if (taxA !== taxB) diffs.push(`Tax: ${taxA} vs ${taxB}`);
  return diffs;
}

export interface ComparisonSummary {
  direct: SavingsResult;
  tender: SavingsResult;
  total: SavingsResult;
}

export function compareTotals(a: EstimateTotals, b: EstimateTotals, decimals = 2): ComparisonSummary {
  return {
    direct: computeSavings(a.adjustedDirect, b.adjustedDirect, decimals),
    tender: computeSavings(a.tender, b.tender, decimals),
    total: computeSavings(a.total, b.total, decimals),
  };
}
