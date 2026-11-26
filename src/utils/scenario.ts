import type {
  CommercialSettings,
  MarketConfig,
  OptimizationState,
  PresetId,
  PricingSnapshot,
  Project,
  RateEntry,
  Scenario,
  ScenarioPatch,
} from '../types.ts';
import { PRESETS, DEFAULT_PRESET } from '../data/presets.ts';
import { PIPE_OPTIONS } from '../data/engineeringConstants.ts';
import { RATE_LIBRARY } from '../data/unitRates.ts';
import { taxProfileForRegion } from '../data/countries.ts';
import { makeId, todayIso } from './formatting.ts';

export const DEFAULT_MARKET: MarketConfig = { country: 'CA', region: 'ON', city: 'Ontario — General', currency: 'CAD' };

export function defaultInputs(presetId: PresetId): Record<string, string> {
  return Object.fromEntries(PRESETS[presetId].inputs.map((input) => [input.id, String(input.defaultValue)]));
}

export function defaultRates(): Record<string, RateEntry> {
  return Object.fromEntries(RATE_LIBRARY.map((rate) => [rate.id, { value: rate.value.toFixed(2), source: 'dataset', locked: false } satisfies RateEntry]));
}

export function defaultCommercial(country: string, region: string): CommercialSettings {
  const profile = taxProfileForRegion(country, region);
  return {
    ohpPct: '15',
    contingencyPct: '10',
    tax: {
      profileId: profile.id,
      jurisdiction: profile.jurisdiction,
      enabled: true,
      components: profile.components.map((c, i) => ({ ...c, id: `tax-${i}` })),
      confirmed: false,
      applyToContingency: true,
      sourceUrl: profile.sourceUrl,
    },
  };
}

export function createScenario(presetId: PresetId, market: MarketConfig = DEFAULT_MARKET, name = 'Baseline Design'): Scenario {
  return {
    name,
    description: '',
    presetId,
    market: { ...market },
    inputs: defaultInputs(presetId),
    options: { pipeMaterial: 'rcp', trenchModel: 'rectangular', includeFill: false, deductColumnHeads: false },
    rates: defaultRates(),
    customItems: [],
    commercial: defaultCommercial(market.country, market.region),
    pricingStrategy: 'typical',
  };
}

/** Deep copy so edits to one scenario can never mutate another. */
export function cloneScenario(scenario: Scenario): Scenario {
  return structuredClone(scenario);
}

/** Applies a patch to a copy of the scenario. The input scenario is not modified. */
export function applyPatch(scenario: Scenario, patch: ScenarioPatch): Scenario {
  const next = cloneScenario(scenario);
  if (patch.inputs) Object.assign(next.inputs, patch.inputs);
  if (patch.options) next.options = { ...next.options, ...patch.options };
  if (patch.rates) {
    for (const [rateId, value] of Object.entries(patch.rates)) {
      next.rates[rateId] = { ...(next.rates[rateId] ?? { locked: false }), value, source: 'manual', note: 'Changed by an accepted optimization recommendation.' };
    }
  }
  if (patch.quotes) {
    for (const [rateId, quote] of Object.entries(patch.quotes)) {
      next.rates[rateId] = { ...(next.rates[rateId] ?? { locked: false }), value: quote.unitPrice, source: 'quote', quote, note: 'Supplier offer accepted from SiteCost Optimizer.' };
    }
  }
  if (patch.removeCustomIds) next.customItems = next.customItems.filter((item) => !patch.removeCustomIds?.includes(item.id));
  if (patch.customRates || patch.customWaste) {
    next.customItems = next.customItems.map((item) => ({
      ...item,
      rate: patch.customRates?.[item.id] ?? item.rate,
      waste: patch.customWaste?.[item.id] ?? item.waste,
    }));
  }
  return next;
}

/** Switching pipe material updates the material-specific default outside diameter. */
export function withPipeMaterial(scenario: Scenario, material: 'rcp' | 'hdpe'): Scenario {
  const next = cloneScenario(scenario);
  next.options.pipeMaterial = material;
  next.inputs.pipeOD = String(PIPE_OPTIONS[material].outsideDiameterMm);
  return next;
}

export function defaultOptimizationState(): OptimizationState {
  return {
    settings: { mode: 'procurement', priority: 'initial-cost', budgetTarget: '', includeDesignAlternatives: false, uncertaintyPct: '10' },
    offers: [],
    lifecycle: {
      analysisYears: '25',
      discountRatePct: '4',
      a: { label: 'Alternative A', initialCost: '', annualMaintenance: '', replacementYear: '', replacementCost: '', residualValue: '' },
      b: { label: 'Alternative B', initialCost: '', annualMaintenance: '', replacementYear: '', replacementCost: '', residualValue: '' },
    },
    dismissed: [],
    savedForReview: [],
    history: [],
  };
}

export function snapshotFromScenario(scenario: Scenario, datasetVersion: string, fx: PricingSnapshot['fx'] = null): PricingSnapshot {
  return {
    datasetVersion,
    snapshotDate: todayIso(),
    country: scenario.market.country,
    rates: Object.fromEntries(
      Object.entries(scenario.rates).map(([id, entry]) => [
        id,
        { value: Number(entry.value), basis: entry.source === 'quote' ? 'user-quotation' : entry.source === 'fx-converted' ? 'fx-converted' : 'illustrative', label: entry.source },
      ]),
    ),
    fx,
  };
}

export function createProject(datasetVersion = 'bundled'): Project {
  const now = new Date().toISOString();
  const scenarioA = createScenario(DEFAULT_PRESET);
  return {
    id: makeId('project'),
    name: 'Main Street Reconstruction',
    location: 'Ontario, Canada',
    notes: '',
    standardReference: '',
    createdAt: now,
    modifiedAt: now,
    units: 'metric',
    scenarioA,
    scenarioB: null,
    ve: { enabled: false, mode: 'design', commercialLinked: true },
    drafts: {},
    pricing: snapshotFromScenario(scenarioA, datasetVersion),
    pricingLocked: false,
    constraints: { inputs: {}, lockPipeMaterial: false, lockedRates: [] },
    optimization: defaultOptimizationState(),
  };
}
