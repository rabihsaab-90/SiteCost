// SiteCost Optimizer — a deterministic, rule-based, explainable engine.
// It never reduces safety-critical parameters automatically and every reported
// combined saving comes from a complete recalculation of the scenario.
import type {
  CommercialSettings,
  OptimizationRecommendation,
  OptimizationSettings,
  OptimizationStatus,
  ProjectConstraints,
  Scenario,
  ScenarioPatch,
  SupplierOffer,
} from '../types.ts';
import { PRESETS } from '../data/presets.ts';
import { DEFAULT_WASTE_BY_CATEGORY } from '../data/engineeringConstants.ts';
import { getRateDefinition } from '../data/unitRates.ts';
import { calculateScenario } from './calculations.ts';
import { applyPatch, cloneScenario } from './scenario.ts';
import { formatNumber, roundMoney } from './formatting.ts';
import { isQuoteExpired } from './pricing.ts';
import { parseNumber, validateRange } from './validation.ts';
import { totalProcurementCost } from './procurement.ts';
import { paretoFront } from './lifecycleCost.ts';

export interface OptimizerInput {
  scenario: Scenario;
  constraints: ProjectConstraints;
  settings: OptimizationSettings;
  offers: SupplierOffer[];
  datasetVersion: string;
  currencyDecimals: number;
  today: string;
  commercial?: CommercialSettings;
}

export interface CombinedStep {
  label: string;
  total: number;
  includedIds: string[];
}

export interface BudgetAnalysis {
  target: number;
  originalGap: number;
  remainingGap: number;
  achievable: boolean;
  message: string;
}

export interface OptimizationRun {
  ok: boolean;
  message?: string;
  baselineTotal: number;
  recommendations: OptimizationRecommendation[];
  steps: CombinedStep[];
  optimizedScenario: Scenario | null;
  optimizedTotal: number;
  engineeringReviewSavings: number;
  budget: BudgetAnalysis | null;
  rejectedCount: number;
  notes: string[];
}

/** Lower = less verification burden. Used for ranking and as a Pareto objective. */
export const STATUS_ORDER: Record<OptimizationStatus, number> = {
  'confirmed-cost-correction': 0,
  'specification-matched-procurement': 1,
  'conditional-efficiency': 2,
  'engineering-review-required': 3,
  'insufficient-information': 4,
  rejected: 5,
};

export const STATUS_LABELS: Record<OptimizationStatus, string> = {
  'confirmed-cost-correction': 'Confirmed cost correction',
  'specification-matched-procurement': 'Specification-matched procurement opportunity',
  'conditional-efficiency': 'Conditional efficiency opportunity',
  'engineering-review-required': 'Engineering review required',
  'insufficient-information': 'Insufficient information',
  rejected: 'Rejected — constraint violation',
};

/** Statuses whose savings may be included in the optimized scenario (after user confirmation). */
const COMBINABLE: OptimizationStatus[] = ['confirmed-cost-correction', 'specification-matched-procurement', 'conditional-efficiency'];

// Maps each preset waste input to the cost category it governs.
const WASTE_INPUTS: Record<string, { inputId: string; category: keyof typeof DEFAULT_WASTE_BY_CATEGORY; lineIds: string[] }[]> = {
  podium: [
    { inputId: 'concreteWaste', category: 'concrete', lineIds: ['slab-concrete', 'column-concrete'] },
    { inputId: 'rebarWaste', category: 'reinforcing', lineIds: ['rebar'] },
    { inputId: 'formworkWaste', category: 'formwork', lineIds: ['soffit-formwork', 'edge-formwork', 'column-formwork'] },
  ],
  roadway: [
    { inputId: 'aggregateWaste', category: 'granular', lineIds: ['granular-a', 'granular-b'] },
    { inputId: 'asphaltWaste', category: 'asphalt', lineIds: ['hma-base', 'hma-surface'] },
  ],
  storm: [
    { inputId: 'beddingWaste', category: 'granular', lineIds: ['bedding'] },
    { inputId: 'pipeWaste', category: 'pipework', lineIds: ['pipe'] },
    { inputId: 'backfillWaste', category: 'backfill', lineIds: ['backfill'] },
  ],
};

const PRESERVED: Record<string, string[]> = {
  podium: ['Concrete strength', 'Slab and column dimensions', 'Reinforcement quantities', 'Structural geometry', 'Durability and fire-performance specifications'],
  roadway: ['Pavement layer thicknesses', 'Material specifications', 'Compaction requirements', 'Roadway geometry', 'Drainage and serviceability'],
  storm: ['Pipe diameter, gradient and hydraulic capacity', 'Pipe structural performance', 'Bedding and backfill specifications', 'Trench protection and safety provisions'],
  custom: ['All entered quantities'],
};

function total(scenario: Scenario, input: OptimizerInput): number | null {
  const result = calculateScenario(scenario, { currencyDecimals: input.currencyDecimals, commercial: input.commercial });
  return result.totals ? result.totals.total : null;
}

/** Scales every non-quoted unit rate, keeping supplier quotations fixed (for sensitivity checks). */
function scaleMarketRates(scenario: Scenario, factor: number): Scenario {
  const next = cloneScenario(scenario);
  for (const entry of Object.values(next.rates)) {
    if (entry.source === 'quote') continue;
    const parsed = parseNumber(entry.value);
    if (parsed.ok) entry.value = String(parsed.value * factor);
  }
  next.customItems = next.customItems.map((item) => {
    const parsed = parseNumber(item.rate);
    return parsed.ok ? { ...item, rate: String(parsed.value * factor) } : item;
  });
  return next;
}

interface Draft {
  id: string;
  title: string;
  description: string;
  category: OptimizationRecommendation['category'];
  level: OptimizationRecommendation['level'];
  status: OptimizationStatus;
  affectedLineItemIds: string[];
  patch: ScenarioPatch;
  touches: string[];
  assumptions?: string[];
  missingVerification?: string[];
  disadvantages?: string[];
  affectedConstraints?: string[];
  sourceReferences?: string[];
  calculation?: string[];
  requiresEngineeringReview?: boolean;
}

/** Runs all rules and returns ranked, fully recalculated recommendations. */
export function runOptimizer(input: OptimizerInput): OptimizationRun {
  const { scenario, settings, constraints } = input;
  const baseline = calculateScenario(scenario, { currencyDecimals: input.currencyDecimals, commercial: input.commercial });
  const empty: OptimizationRun = { ok: false, baselineTotal: 0, recommendations: [], steps: [], optimizedScenario: null, optimizedTotal: 0, engineeringReviewSavings: 0, budget: null, rejectedCount: 0, notes: [] };
  if (!baseline.totals) return { ...empty, message: 'The estimate has invalid inputs. Fix the highlighted fields before running the optimizer.' };
  const baselineTotal = baseline.totals.total;
  const drafts: Draft[] = [];
  const notes: string[] = [];
  const lockedRate = (rateId: string) => constraints.lockedRates.includes(rateId) || scenario.rates[rateId]?.locked === true;
  const money = (v: number) => formatNumber(v, input.currencyDecimals, input.currencyDecimals);

  // Level 1 — administrative and estimating efficiency
  const seen = new Map<string, string>();
  for (const item of scenario.customItems) {
    const key = [item.description.trim().toLowerCase(), item.unit, item.quantity.trim(), item.rate.trim(), item.waste.trim()].join('|');
    const original = seen.get(key);
    if (original) {
      drafts.push({
        id: `dup-${item.id}`, title: `Duplicate line item: ${item.description || 'Custom item'}`, level: 1, category: 'cost-correction', status: 'confirmed-cost-correction',
        description: 'This custom item is identical to another line (description, unit, quantity, rate and waste). Removing it corrects a likely double count.',
        affectedLineItemIds: [item.id, original], patch: { removeCustomIds: [item.id] }, touches: [`custom:${item.id}`],
        missingVerification: ['Confirm the repetition is not intentional (for example, two separate structures).'],
      });
    } else seen.set(key, item.id);
  }
  const engineered = baseline.lines.filter((line) => !line.isCustom);
  for (const item of scenario.customItems) {
    const desc = item.description.trim().toLowerCase();
    const match = engineered.find((line) => line.unit === item.unit && desc.length > 3 && (line.description.toLowerCase().includes(desc) || desc.includes(line.description.toLowerCase())));
    if (match) {
      drafts.push({
        id: `overlap-${item.id}`, title: `Possible overlap with calculated item "${match.description}"`, level: 1, category: 'cost-correction', status: 'insufficient-information',
        description: 'A manual line appears to duplicate an automatically calculated quantity. It is flagged for review, not removed.',
        affectedLineItemIds: [item.id, match.id], patch: { removeCustomIds: [item.id] }, touches: [`custom:${item.id}`],
        missingVerification: ['Confirm whether the manual item covers different work from the calculated item.'],
      });
    }
    if (item.unit === 'ea' && parseNumber(item.waste).ok && Number(item.waste) > 0) {
      drafts.push({
        id: `discrete-waste-${item.id}`, title: `Waste applied to a discrete item: ${item.description}`, level: 1, category: 'waste', status: 'conditional-efficiency',
        description: 'Material waste is normally not applied to discrete purchased items. Removing the allowance prices the counted quantity.',
        affectedLineItemIds: [item.id], patch: { customWaste: { [item.id]: '0' } }, touches: [`custom:${item.id}`],
        missingVerification: ['Confirm no spare units are required.'],
      });
    }
    if (/overhead|profit|mark-?up|oh&p/i.test(`${item.description} ${item.notes}`) && Number((input.commercial ?? scenario.commercial).ohpPct) > 0) {
      drafts.push({
        id: `markup-${item.id}`, title: `Possible double-counted markup: ${item.description}`, level: 1, category: 'cost-correction', status: 'insufficient-information',
        description: 'This item appears to carry overhead or profit while the commercial OH&P percentage is also applied.',
        affectedLineItemIds: [item.id], patch: { removeCustomIds: [item.id] }, touches: [`custom:${item.id}`],
        missingVerification: ['Confirm whether this item duplicates the commercial OH&P allowance.'],
      });
    }
  }
  for (const [rateId, entry] of Object.entries(scenario.rates)) {
    if (entry.source === 'quote' && entry.quote && isQuoteExpired(entry.quote.expiryDate, input.today) && baseline.lines.some((l) => l.rateId === rateId)) {
      drafts.push({
        id: `expired-${rateId}`, title: `Expired supplier quotation: ${getRateDefinition(rateId)?.description ?? rateId}`, level: 1, category: 'procurement', status: 'insufficient-information',
        description: `The quotation from ${entry.quote.supplier || 'the supplier'} expired on ${entry.quote.expiryDate}. The price may no longer be available.`,
        affectedLineItemIds: baseline.lines.filter((l) => l.rateId === rateId).map((l) => l.id), patch: {}, touches: [`rate:${rateId}`],
        missingVerification: ['Obtain a current quotation.'],
      });
    }
  }

  // Level 2 — equivalent procurement (user-entered supplier offers only; nothing is invented)
  for (const offer of input.offers) {
    const lines = baseline.lines.filter((l) => l.rateId === offer.rateId);
    if (lines.length === 0) continue;
    const def = getRateDefinition(offer.rateId);
    const price = validateRange(offer.unitPrice, { label: 'Offer unit price', min: 0 });
    const delivery = offer.deliveryCharge.trim() === '' ? ({ ok: true, value: 0 } as const) : validateRange(offer.deliveryCharge, { label: 'Delivery charge', min: 0 });
    if (!price.ok || !delivery.ok) {
      notes.push(`Supplier offer "${offer.supplier || 'unnamed'}" was skipped because its price or delivery charge is invalid.`);
      continue;
    }
    const quantity = lines.reduce((sum, l) => sum + l.adjustedQuantity, 0);
    const currentCost = lines.reduce((sum, l) => sum + l.amount, 0);
    const offerCost = roundMoney(totalProcurementCost({ quantity, unitPrice: price.value, deliveryCharge: delivery.value }), input.currencyDecimals);
    const expired = isQuoteExpired(offer.quoteExpiry, input.today);
    let status: OptimizationStatus;
    const missing: string[] = [];
    const affected: string[] = [];
    if (lockedRate(offer.rateId)) {
      status = 'rejected';
      affected.push('Unit rate is locked by the user.');
    } else if (offerCost >= currentCost) {
      status = 'rejected';
      affected.push(price.value < Number(scenario.rates[offer.rateId]?.value) ? 'Higher total procurement cost despite a lower advertised unit price.' : 'Not cheaper than the current price.');
    } else if (expired) {
      status = 'insufficient-information';
      missing.push('The offer has expired.');
    } else if (offer.specificationMatched && offer.scopeMatched) {
      status = 'specification-matched-procurement';
      missing.push('Confirm current availability and quotation validity with the supplier.');
    } else {
      status = 'insufficient-information';
      if (!offer.specificationMatched) missing.push('Product specification equivalence is not documented.');
      if (!offer.scopeMatched) missing.push('Commercial scope (delivery, installation) is not confirmed as equivalent.');
    }
    drafts.push({
      id: `offer-${offer.id}`, title: `Supplier offer — ${offer.supplier || 'unnamed supplier'} for ${def?.description ?? offer.rateId}`, level: 2, category: 'procurement', status,
      description: `Compares the total procurement cost of the offer with the current priced amount for the same quantity.`,
      affectedLineItemIds: lines.map((l) => l.id),
      patch: { quotes: { [offer.rateId]: { supplier: offer.supplier, specification: offer.specificationMatched ? 'Matched to project specification (user-confirmed)' : '', unitPrice: String(price.value), quoteDate: input.today, expiryDate: offer.quoteExpiry, minimumOrder: '', deliveryCharge: String(delivery.value), installationCharge: '', taxTreatment: 'excluded', reference: '', notes: offer.notes } } },
      touches: [`rate:${offer.rateId}`],
      missingVerification: missing, affectedConstraints: affected,
      sourceReferences: [`User-entered supplier offer (${offer.supplier || 'unnamed'})`],
      calculation: [
        `Quantity (incl. waste): ${formatNumber(quantity, 3)} ${def?.unit ?? ''}`,
        `Current: ${money(currentCost)}`,
        `Offer: ${formatNumber(quantity, 3)} × ${money(price.value)} + ${money(delivery.value)} delivery = ${money(offerCost)}`,
      ],
    });
  }
  if (input.offers.length === 0) notes.push('No supplier offers were entered, so no procurement comparisons were made. SiteCost does not invent supplier prices.');

  // Level 3 — construction efficiency (waste allowances above documented defaults)
  if (settings.mode !== 'procurement') {
    for (const waste of WASTE_INPUTS[scenario.presetId] ?? []) {
      const current = Number(scenario.inputs[waste.inputId]);
      const reference = DEFAULT_WASTE_BY_CATEGORY[waste.category];
      if (!Number.isFinite(current) || current <= reference) continue;
      const locked = constraints.inputs[waste.inputId]?.locked;
      const def = PRESETS[scenario.presetId].inputs.find((i) => i.id === waste.inputId);
      drafts.push({
        id: `waste-${waste.inputId}`, title: `Review ${def?.label.toLowerCase() ?? waste.inputId}: ${current}% → ${reference}%`, level: 3, category: 'waste',
        status: locked ? 'rejected' : 'conditional-efficiency',
        description: `The allowance exceeds SiteCost's ${reference}% reference value for this material. Lower waste is only achievable with suitable ordering, handling and site conditions.`,
        affectedLineItemIds: waste.lineIds, patch: { inputs: { [waste.inputId]: String(reference) } }, touches: [`input:${waste.inputId}`],
        affectedConstraints: locked ? ['Waste allowance is locked by the user.'] : [],
        missingVerification: ['Confirm construction feasibility and contractor ordering practice.'],
        disadvantages: ['Lower allowances increase the risk of short deliveries.'],
        assumptions: [`Reference waste of ${reference}% is an editable SiteCost default, not a guaranteed benchmark.`],
      });
    }
  }

  // Levels 4–5 — engineering-sensitive alternatives (only when requested; never auto-approved)
  const example = PRESETS[scenario.presetId].veExample;
  if (example && settings.includeDesignAlternatives && settings.mode !== 'procurement') {
    const violations: string[] = [];
    for (const [inputId, value] of Object.entries(example.patch.inputs ?? {})) {
      const constraint = constraints.inputs[inputId];
      const label = PRESETS[scenario.presetId].inputs.find((i) => i.id === inputId)?.label ?? inputId;
      if (constraint?.locked) violations.push(`${label} is locked.`);
      const min = parseNumber(constraint?.min);
      if (min.ok && Number(value) < min.value) violations.push(`${label} of ${value} is below the mandatory minimum of ${min.value}.`);
    }
    if (example.patch.options?.pipeMaterial && constraints.lockPipeMaterial) violations.push('Pipe material is locked as a mandatory specification.');
    drafts.push({
      id: `design-${scenario.presetId}`, title: example.label, level: example.patch.options ? 4 : 5, category: 'design',
      status: violations.length > 0 ? 'rejected' : 'engineering-review-required',
      description: example.description,
      affectedLineItemIds: baseline.lines.filter((l) => !l.isCustom).map((l) => l.id),
      patch: example.patch, touches: Object.keys(example.patch.inputs ?? {}).map((k) => `input:${k}`).concat(example.patch.options ? ['option:pipeMaterial'] : []),
      affectedConstraints: violations, requiresEngineeringReview: true,
      missingVerification: [example.warning],
      disadvantages: ['Performance equivalence has not been established.'],
    });
  }

  // Evaluate every candidate by full recalculation.
  const decimals = input.currencyDecimals;
  const uncertainty = validateRange(settings.uncertaintyPct, { label: 'Uncertainty', min: 0, max: 90 });
  const u = uncertainty.ok ? uncertainty.value / 100 : 0;
  const lowBase = u > 0 ? scaleMarketRates(scenario, 1 - u) : null;
  const highBase = u > 0 ? scaleMarketRates(scenario, 1 + u) : null;
  const lowBaseTotal = lowBase ? total(lowBase, input) : null;
  const highBaseTotal = highBase ? total(highBase, input) : null;

  const recommendations: OptimizationRecommendation[] = drafts.map((draft) => {
    const alternative = applyPatch(scenario, draft.patch);
    const altTotal = total(alternative, input) ?? baselineTotal;
    const savings = roundMoney(baselineTotal - altTotal, decimals);
    let range: [number, number] | null = null;
    if (lowBase && highBase && lowBaseTotal !== null && highBaseTotal !== null) {
      const lowAlt = total(applyPatch(lowBase, draft.patch), input);
      const highAlt = total(applyPatch(highBase, draft.patch), input);
      if (lowAlt !== null && highAlt !== null) range = [roundMoney(lowBaseTotal - lowAlt, decimals), roundMoney(highBaseTotal - highAlt, decimals)];
    }
    return {
      id: draft.id,
      title: draft.title,
      description: draft.description,
      category: draft.category,
      level: draft.level,
      affectedLineItemIds: draft.affectedLineItemIds,
      baselineCost: baselineTotal,
      alternativeCost: altTotal,
      estimatedSavings: savings,
      savingsPercentage: baselineTotal === 0 ? null : (savings / baselineTotal) * 100,
      status: draft.status,
      preservedConstraints: draft.category === 'design' ? [] : PRESERVED[scenario.presetId],
      affectedConstraints: draft.affectedConstraints ?? [],
      missingVerification: draft.missingVerification ?? [],
      disadvantages: draft.disadvantages ?? [],
      assumptions: draft.assumptions ?? [],
      sourceReferences: draft.sourceReferences ?? [],
      calculation: [...(draft.calculation ?? []), `Project total: ${money(baselineTotal)} → ${money(altTotal)} (full recalculation including OH&P, contingency and tax)`],
      dependencies: [],
      conflictingRecommendationIds: [],
      pricingSnapshotVersion: input.datasetVersion,
      region: `${scenario.market.country}-${scenario.market.region}`,
      currency: scenario.market.currency,
      requiresUserConfirmation: draft.status !== 'rejected',
      requiresEngineeringReview: draft.requiresEngineeringReview ?? false,
      patch: draft.patch,
      touches: draft.touches,
      robustUnderSensitivity: range ? range[0] > 0 && range[1] > 0 : null,
      sensitivityRange: range,
      paretoEfficient: false,
    };
  });

  // Conflicts: recommendations that modify the same parameter are mutually exclusive.
  for (const rec of recommendations) {
    rec.conflictingRecommendationIds = recommendations.filter((other) => other.id !== rec.id && other.touches.some((t) => rec.touches.includes(t))).map((o) => o.id);
  }

  // Pareto filter on (project cost, verification burden) among feasible candidates.
  const feasible = recommendations.filter((r) => r.status !== 'rejected');
  for (const entry of paretoFront(feasible.map((r) => ({ id: r.id, objectives: [r.alternativeCost, STATUS_ORDER[r.status]] })))) {
    const rec = recommendations.find((r) => r.id === entry.item.id);
    if (rec) rec.paretoEfficient = !entry.dominated;
  }

  recommendations.sort((a, b) => compareRecommendations(a, b, settings.priority));

  // Combined scenario: add compatible opportunities in tiers, skipping conflicts, recalculating each time.
  const steps: CombinedStep[] = [{ label: 'Original estimate', total: baselineTotal, includedIds: [] }];
  let working = cloneScenario(scenario);
  const included: string[] = [];
  const tiers: [string, OptimizationStatus][] = [
    ['After confirmed cost corrections', 'confirmed-cost-correction'],
    ['After specification-matched procurement', 'specification-matched-procurement'],
    ['After conditional efficiency opportunities', 'conditional-efficiency'],
  ];
  for (const [label, status] of tiers) {
    for (const rec of recommendations) {
      if (rec.status !== status || rec.estimatedSavings <= 0) continue;
      if (rec.conflictingRecommendationIds.some((id) => included.includes(id))) continue;
      const candidate = applyPatch(working, rec.patch);
      const candidateTotal = total(candidate, input);
      if (candidateTotal === null) continue;
      working = candidate;
      included.push(rec.id);
    }
    steps.push({ label, total: total(working, input) ?? baselineTotal, includedIds: [...included] });
  }
  const optimizedTotal = steps[steps.length - 1].total;
  const engineeringReviewSavings = recommendations.filter((r) => r.status === 'engineering-review-required' && r.estimatedSavings > 0).reduce((sum, r) => sum + r.estimatedSavings, 0);

  let budget: BudgetAnalysis | null = null;
  const target = parseNumber(settings.budgetTarget);
  if (settings.mode === 'budget') {
    if (target.ok && target.value > 0) {
      const originalGap = roundMoney(baselineTotal - target.value, decimals);
      const remainingGap = roundMoney(optimizedTotal - target.value, decimals);
      const achievable = remainingGap <= 0;
      budget = {
        target: target.value,
        originalGap,
        remainingGap,
        achievable,
        message: originalGap <= 0
          ? 'The current estimate is already within the target budget.'
          : achievable
            ? 'The target may be achievable with the identified opportunities, subject to their confirmation.'
            : 'The specified budget cannot currently be achieved without changing project requirements or introducing unsupported assumptions.',
      };
    } else notes.push('Enter a positive target budget to run a budget gap analysis.');
  }
  if (settings.mode === 'lifecycle') notes.push('Recommendations are ranked on initial cost. Use Lifecycle analysis below with traceable maintenance and replacement assumptions to compare long-term costs.');
  notes.push('Results are the best feasible alternatives identified within the evaluated candidate set, not a guaranteed global optimum.');

  return {
    ok: true,
    baselineTotal,
    recommendations,
    steps,
    optimizedScenario: included.length > 0 ? working : null,
    optimizedTotal,
    engineeringReviewSavings: roundMoney(engineeringReviewSavings, decimals),
    budget,
    rejectedCount: recommendations.filter((r) => r.status === 'rejected').length,
    notes,
  };
}

/** Deterministic ordering by the user's priority, then status, savings and id. */
export function compareRecommendations(a: OptimizationRecommendation, b: OptimizationRecommendation, priority: OptimizationSettings['priority']): number {
  const rejected = Number(a.status === 'rejected') - Number(b.status === 'rejected');
  if (rejected !== 0) return rejected;
  if (priority === 'lowest-risk') {
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;
  }
  if (priority === 'lowest-waste') {
    const byWaste = Number(b.category === 'waste') - Number(a.category === 'waste');
    if (byWaste !== 0) return byWaste;
  }
  if (priority === 'lifecycle-cost') {
    const byLifecycle = (b.lifecycleSavings ?? -Infinity) - (a.lifecycleSavings ?? -Infinity);
    if (Number.isFinite(byLifecycle) && byLifecycle !== 0) return byLifecycle;
  }
  const bySavings = b.estimatedSavings - a.estimatedSavings;
  if (bySavings !== 0) return bySavings;
  return a.id.localeCompare(b.id);
}

/** Applies a user-selected set of recommendations, skipping conflicts and engineering-sensitive items. */
export function applySelected(scenario: Scenario, recommendations: OptimizationRecommendation[], selectedIds: string[]): { scenario: Scenario; applied: string[]; skipped: string[] } {
  let working = cloneScenario(scenario);
  const applied: string[] = [];
  const skipped: string[] = [];
  for (const rec of recommendations) {
    if (!selectedIds.includes(rec.id)) continue;
    if (!COMBINABLE.includes(rec.status) || rec.conflictingRecommendationIds.some((id) => applied.includes(id))) {
      skipped.push(rec.id);
      continue;
    }
    working = applyPatch(working, rec.patch);
    applied.push(rec.id);
  }
  return { scenario: working, applied, skipped };
}

export function isCombinable(status: OptimizationStatus): boolean {
  return COMBINABLE.includes(status);
}
