import type { CalculatedLine, EstimateTotals, Project, Scenario, ScenarioResult } from '../types.ts';
import type { OptimizationRun } from './optimization.ts';
import { PRESETS } from '../data/presets.ts';
import { DISCLAIMER } from '../data/engineeringConstants.ts';
import { countryName, regionName } from '../data/countries.ts';
import { diffLines } from './comparison.ts';
import { STATUS_LABELS } from './optimization.ts';
import { roundMoney, todayIso } from './formatting.ts';

export type Cell = string | number | null | undefined;

const FORMULA_TRIGGERS = /^[=+\-@\t\r]/;

/**
 * Escapes one CSV cell. Numbers stay machine-readable (no currency symbols or separators).
 * Text that a spreadsheet could interpret as a formula is prefixed with an apostrophe.
 */
export function escapeCsvCell(value: Cell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = value;
  if (FORMULA_TRIGGERS.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(rows: Cell[][]): string {
  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

/** Keeps letters (any script), digits, hyphens and underscores. */
export function sanitizeFilename(name: string): string {
  const cleaned = name.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
  return cleaned || 'Estimate';
}

export function exportFilename(kind: string, projectName: string, date = todayIso()): string {
  return `SiteCost_${sanitizeFilename(projectName)}_${kind}_${date}.csv`;
}

/** Triggers a browser download and always revokes the temporary object URL. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function metaRows(project: Project, scenario: Scenario): Cell[][] {
  const m = scenario.market;
  return [
    ['SiteCost — Civil Engineering Quantity Takeoff & Unit-Rate Cost Estimator'],
    ['Project name', project.name],
    ['Project location', project.location],
    ['Country', `${countryName(m.country)} (${m.country})`],
    ['Region', regionName(m.country, m.region)],
    ['City / pricing area', m.city],
    ['Estimate date', todayIso()],
    ['Scenario', scenario.name],
    ['Preset', PRESETS[scenario.presetId].title],
    ['Currency', m.currency],
    ['Quantities', `SI metric units (display preference: ${project.units})`],
    ['Pricing dataset version', project.pricing.datasetVersion],
    ['Pricing snapshot date', project.pricing.snapshotDate],
    ['Exchange-rate snapshot', project.pricing.fx ? `${project.pricing.fx.source} ${project.pricing.fx.date}` : 'Not used'],
    ['Tax jurisdiction', `${scenario.commercial.tax.jurisdiction}${scenario.commercial.tax.confirmed ? '' : ' (unverified for this project)'}`],
    ['Applicable standard reference', project.standardReference || 'Not specified'],
  ];
}

const LINE_HEADER: Cell[] = ['Item', 'Description', 'Base quantity', 'Waste %', 'Adjusted quantity', 'Unit', 'Unit rate', 'Extended cost', 'Formula', 'Assumptions', 'Pricing basis', 'Notes'];

function lineRow(line: CalculatedLine): Cell[] {
  return [
    line.itemNo,
    line.description,
    Number(line.baseQuantity.toFixed(6)),
    line.wastePct,
    Number(line.adjustedQuantity.toFixed(6)),
    line.unit,
    line.unitRate,
    line.amount,
    [line.formula.general, ...line.formula.substitution].join(' | '),
    line.assumptions.join(' | '),
    line.pricingBasis,
    line.notes,
  ];
}

function totalsRows(t: EstimateTotals): Cell[][] {
  return [
    ['Commercial summary'],
    ['Base direct construction cost', t.baseDirect],
    ['Waste allowance', t.waste],
    ['Adjusted direct construction cost', t.adjustedDirect],
    ['Contractor overhead and profit', t.ohp],
    ['Estimated tender amount (before contingency and tax)', t.tender],
    ['Contingency reserve', t.contingency],
    ['Subtotal before tax', t.subtotal],
    ...t.taxes.map((tax): Cell[] => [`${tax.name} (${tax.rate}%)`, tax.amount]),
    ['Total estimated project budget', t.total],
  ];
}

export function buildScheduleCsv(project: Project, scenario: Scenario, result: ScenarioResult): string {
  if (!result.totals) throw new Error('Cannot export an incomplete estimate.');
  return toCsv([
    ...metaRows(project, scenario),
    [],
    ['Schedule of Prices'],
    LINE_HEADER,
    ...result.lines.map(lineRow),
    [],
    ...totalsRows(result.totals),
    [],
    ['Disclaimer', DISCLAIMER],
  ]);
}

export function buildComparisonCsv(project: Project, a: Scenario, ra: ScenarioResult, b: Scenario, rb: ScenarioResult, commonCurrencyFactor: number | null): string {
  if (!ra.totals || !rb.totals) throw new Error('Cannot export an incomplete comparison.');
  const diffs = diffLines(ra.lines, rb.lines);
  const t = (r: EstimateTotals, key: keyof Omit<EstimateTotals, 'taxes'>) => r[key];
  const keys: [string, keyof Omit<EstimateTotals, 'taxes'>][] = [
    ['Adjusted direct construction cost', 'adjustedDirect'],
    ['Contractor overhead and profit', 'ohp'],
    ['Estimated tender amount', 'tender'],
    ['Contingency reserve', 'contingency'],
    ['Tax', 'taxTotal'],
    ['Total estimated project budget', 'total'],
  ];
  const rows: Cell[][] = [
    ...metaRows(project, a),
    ['Alternative scenario', b.name],
    ['Alternative market', `${b.market.country} ${b.market.region} (${b.market.currency})`],
    [],
    ['Line-item cost differences (alternative − baseline)'],
    ['Item', 'Baseline amount', 'Alternative amount', 'Difference', 'Changes'],
    ...diffs.map((d): Cell[] => [d.description, d.baseline, d.alternative, d.difference, d.changes.join('; ')]),
    [],
    ['Summary', `${a.name} (${a.market.currency})`, `${b.name} (${b.market.currency})`, 'Net savings (baseline − alternative)'],
    ...keys.map(([label, key]): Cell[] => [label, t(ra.totals!, key), t(rb.totals!, key), a.market.currency === b.market.currency ? roundMoney(t(ra.totals!, key) - t(rb.totals!, key)) : null]),
  ];
  if (a.market.currency !== b.market.currency) {
    rows.push([], ['Common-currency comparison', commonCurrencyFactor ? `Alternative converted to ${a.market.currency} at ${commonCurrencyFactor}` : 'Exchange rate unavailable']);
    if (commonCurrencyFactor) rows.push(['Total (common currency)', ra.totals.total, roundMoney(rb.totals.total * commonCurrencyFactor), roundMoney(ra.totals.total - rb.totals.total * commonCurrencyFactor)]);
  }
  rows.push([], ['Potential cost savings — engineering verification required.'], ['Disclaimer', DISCLAIMER]);
  return toCsv(rows);
}

export function buildOptimizationCsv(project: Project, scenario: Scenario, run: OptimizationRun): string {
  return toCsv([
    ...metaRows(project, scenario),
    [],
    ['Optimization summary'],
    ...run.steps.map((s): Cell[] => [s.label, s.total]),
    ['Engineering-sensitive opportunities (excluded from totals)', run.engineeringReviewSavings],
    ...(run.budget ? ([['Target budget', run.budget.target], ['Original budget gap', run.budget.originalGap], ['Remaining budget gap', run.budget.remainingGap], ['Budget assessment', run.budget.message]] as Cell[][]) : []),
    [],
    ['Recommendation', 'Classification', 'Baseline total', 'Alternative total', 'Estimated savings', 'Savings %', 'Sensitivity low', 'Sensitivity high', 'Missing verification', 'Constraints affected', 'Calculation'],
    ...run.recommendations.map((r): Cell[] => [
      r.title,
      STATUS_LABELS[r.status],
      r.baselineCost,
      r.alternativeCost,
      r.estimatedSavings,
      r.savingsPercentage === null ? 'n/a' : Number(r.savingsPercentage.toFixed(3)),
      r.sensitivityRange?.[0] ?? null,
      r.sensitivityRange?.[1] ?? null,
      r.missingVerification.join('; '),
      r.affectedConstraints.join('; '),
      r.calculation.join(' | '),
    ]),
    [],
    ['Notes', run.notes.join(' ')],
    ['Potential savings are not confirmed costs. Engineering-sensitive items require professional review.'],
    ['Disclaimer', DISCLAIMER],
  ]);
}
