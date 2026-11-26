import type { CustomItem, PresetId, Project, RateEntry, Scenario } from '../types.ts';
import { PRESETS } from '../data/presets.ts';
import { createProject, createScenario, defaultOptimizationState } from './scenario.ts';
import { makeId } from './formatting.ts';

export const STORAGE_KEY = 'sitecost:project';
export const SCHEMA_VERSION = 1;

export type LoadStatus = 'ok' | 'empty' | 'corrupt' | 'outdated' | 'unavailable';
export type SaveStatus = 'saved' | 'unavailable' | 'full' | 'error';

/** Returns localStorage only when it is actually usable (it can be disabled or throw). */
export function getStorage(): Storage | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const probe = '__sitecost_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback);
const PRESET_IDS: PresetId[] = ['podium', 'roadway', 'storm', 'custom'];
const UNITS = ['m', 'm2', 'm3', 'kg', 't', 'ea'];

/** Rebuilds a scenario from untrusted saved data, falling back to defaults field by field. */
export function sanitizeScenario(raw: unknown): Scenario | null {
  if (!isRecord(raw) || !PRESET_IDS.includes(raw.presetId as PresetId)) return null;
  const presetId = raw.presetId as PresetId;
  const market = isRecord(raw.market) && typeof raw.market.country === 'string' && typeof raw.market.currency === 'string'
    ? { country: raw.market.country, region: str(raw.market.region, ''), city: str(raw.market.city, ''), currency: raw.market.currency }
    : undefined;
  const base = createScenario(presetId, market, str(raw.name, 'Baseline Design'));
  base.description = str(raw.description, '');
  if (isRecord(raw.inputs)) {
    for (const def of PRESETS[presetId].inputs) {
      const value = raw.inputs[def.id];
      if (typeof value === 'string') base.inputs[def.id] = value;
    }
  }
  if (isRecord(raw.options)) {
    const o = raw.options;
    if (o.pipeMaterial === 'rcp' || o.pipeMaterial === 'hdpe') base.options.pipeMaterial = o.pipeMaterial;
    if (o.trenchModel === 'rectangular' || o.trenchModel === 'sloped') base.options.trenchModel = o.trenchModel;
    if (typeof o.includeFill === 'boolean') base.options.includeFill = o.includeFill;
    if (typeof o.deductColumnHeads === 'boolean') base.options.deductColumnHeads = o.deductColumnHeads;
  }
  if (isRecord(raw.rates)) {
    for (const [id, entry] of Object.entries(raw.rates)) {
      if (!isRecord(entry) || typeof entry.value !== 'string') continue;
      const source = ['dataset', 'manual', 'quote', 'fx-converted', 'missing'].includes(entry.source as string) ? (entry.source as RateEntry['source']) : 'manual';
      base.rates[id] = { value: entry.value, source, locked: entry.locked === true, quote: isRecord(entry.quote) ? (entry.quote as unknown as RateEntry['quote']) : undefined, note: typeof entry.note === 'string' ? entry.note : undefined };
    }
  }
  if (Array.isArray(raw.customItems)) {
    const ids = new Set<string>();
    base.customItems = raw.customItems.filter(isRecord).map((item): CustomItem => {
      let id = str(item.id, '');
      if (!id || ids.has(id)) id = makeId('custom'); // duplicate or missing ids are regenerated
      ids.add(id);
      return {
        id,
        description: str(item.description, ''),
        unit: UNITS.includes(item.unit as string) ? (item.unit as CustomItem['unit']) : 'ea',
        quantity: str(item.quantity, '0'),
        rate: str(item.rate, '0'),
        waste: str(item.waste, '0'),
        notes: str(item.notes, ''),
      };
    });
  }
  if (isRecord(raw.commercial) && isRecord(raw.commercial.tax) && Array.isArray(raw.commercial.tax.components)) {
    const c = raw.commercial;
    const tax = c.tax as Record<string, unknown>;
    base.commercial = {
      ohpPct: str(c.ohpPct, base.commercial.ohpPct),
      contingencyPct: str(c.contingencyPct, base.commercial.contingencyPct),
      tax: {
        profileId: str(tax.profileId, base.commercial.tax.profileId),
        jurisdiction: str(tax.jurisdiction, base.commercial.tax.jurisdiction),
        enabled: tax.enabled !== false,
        confirmed: tax.confirmed === true,
        applyToContingency: tax.applyToContingency !== false,
        sourceUrl: typeof tax.sourceUrl === 'string' ? tax.sourceUrl : undefined,
        components: (tax.components as unknown[]).filter(isRecord).map((t, i) => ({ id: str(t.id, `tax-${i}`), name: str(t.name, 'Tax'), rate: str(t.rate, '0'), compound: t.compound === true })),
      },
    };
  }
  if (raw.pricingStrategy === 'low' || raw.pricingStrategy === 'high' || raw.pricingStrategy === 'typical') base.pricingStrategy = raw.pricingStrategy;
  return base;
}

/** Rebuilds a project from untrusted saved data. Returns null when it cannot be recovered. */
export function sanitizeProject(raw: unknown): Project | null {
  if (!isRecord(raw)) return null;
  const scenarioA = sanitizeScenario(raw.scenarioA);
  if (!scenarioA) return null;
  const project = createProject();
  project.id = str(raw.id, project.id);
  project.name = str(raw.name, project.name);
  project.location = str(raw.location, project.location);
  project.notes = str(raw.notes, '');
  project.standardReference = str(raw.standardReference, '');
  project.createdAt = str(raw.createdAt, project.createdAt);
  project.modifiedAt = str(raw.modifiedAt, project.modifiedAt);
  project.units = raw.units === 'imperial' ? 'imperial' : 'metric';
  project.scenarioA = scenarioA;
  project.scenarioB = sanitizeScenario(raw.scenarioB);
  if (isRecord(raw.ve)) {
    project.ve = { enabled: raw.ve.enabled === true && project.scenarioB !== null, mode: raw.ve.mode === 'market' ? 'market' : 'design', commercialLinked: raw.ve.commercialLinked !== false };
  }
  if (isRecord(raw.drafts)) {
    for (const id of PRESET_IDS) {
      const draft = sanitizeScenario(raw.drafts[id]);
      if (draft) project.drafts[id] = draft;
    }
  }
  if (isRecord(raw.pricing) && typeof raw.pricing.datasetVersion === 'string' && isRecord(raw.pricing.rates)) {
    project.pricing = raw.pricing as unknown as Project['pricing'];
  }
  project.pricingLocked = raw.pricingLocked === true;
  if (isRecord(raw.constraints)) {
    const c = raw.constraints;
    project.constraints = {
      inputs: isRecord(c.inputs) ? (Object.fromEntries(Object.entries(c.inputs).filter(([, v]) => isRecord(v)).map(([k, v]) => [k, { locked: (v as Record<string, unknown>).locked === true, min: str((v as Record<string, unknown>).min, '') }])) as Project['constraints']['inputs']) : {},
      lockPipeMaterial: c.lockPipeMaterial === true,
      lockedRates: Array.isArray(c.lockedRates) ? c.lockedRates.filter((r): r is string => typeof r === 'string') : [],
    };
  }
  if (isRecord(raw.optimization)) {
    const o = raw.optimization;
    const defaults = defaultOptimizationState();
    project.optimization = {
      settings: isRecord(o.settings) ? { ...defaults.settings, ...(o.settings as object) } : defaults.settings,
      offers: Array.isArray(o.offers) ? (o.offers.filter(isRecord) as unknown as Project['optimization']['offers']) : [],
      lifecycle: isRecord(o.lifecycle) && isRecord(o.lifecycle.a) && isRecord(o.lifecycle.b) ? (o.lifecycle as unknown as Project['optimization']['lifecycle']) : defaults.lifecycle,
      dismissed: Array.isArray(o.dismissed) ? o.dismissed.filter((d): d is string => typeof d === 'string') : [],
      savedForReview: Array.isArray(o.savedForReview) ? o.savedForReview.filter((d): d is string => typeof d === 'string') : [],
      history: Array.isArray(o.history)
        ? o.history.filter(isRecord).flatMap((h) => {
            const before = sanitizeScenario(h.scenarioBefore);
            return before ? [{ ...(h as unknown as Project['optimization']['history'][number]), scenarioBefore: before }] : [];
          })
        : [],
    };
  }
  return project;
}

export function loadProject(): { project: Project | null; status: LoadStatus } {
  const storage = getStorage();
  if (!storage) return { project: null, status: 'unavailable' };
  let text: string | null;
  try {
    text = storage.getItem(STORAGE_KEY);
  } catch {
    return { project: null, status: 'unavailable' };
  }
  if (!text) return { project: null, status: 'empty' };
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed) || typeof parsed.schemaVersion !== 'number') return { project: null, status: 'corrupt' };
    if (parsed.schemaVersion !== SCHEMA_VERSION) return { project: null, status: 'outdated' };
    const project = sanitizeProject(parsed.project);
    return project ? { project, status: 'ok' } : { project: null, status: 'corrupt' };
  } catch {
    return { project: null, status: 'corrupt' };
  }
}

export function saveProject(project: Project): SaveStatus {
  const storage = getStorage();
  if (!storage) return 'unavailable';
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, project }));
    return 'saved';
  } catch (error) {
    return error instanceof DOMException && (error.name === 'QuotaExceededError' || error.code === 22) ? 'full' : 'error';
  }
}

export function clearProject(): void {
  try {
    getStorage()?.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable — nothing to clear.
  }
}

const DATASET_PREFIX = 'sitecost:dataset:';

export function cacheDataset(country: string, data: unknown): void {
  try {
    getStorage()?.setItem(DATASET_PREFIX + country, JSON.stringify(data));
  } catch {
    // A full or disabled cache is not fatal; the bundled dataset remains available.
  }
}

export function readCachedDataset(country: string): unknown {
  try {
    const text = getStorage()?.getItem(DATASET_PREFIX + country);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}
