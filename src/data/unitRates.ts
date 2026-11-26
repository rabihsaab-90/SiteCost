import type { CostCategory, QuantityUnit } from '../types.ts';

// Illustrative Ontario demonstration rates (CAD, excluding HST).
// These are NOT market-verified quotations. They exist so the app is usable
// on first load and are always labelled "Illustrative estimating assumption".
// This file is also read by the scheduled pricing pipeline (scripts/), so it
// must only contain type-only imports.

export interface RateDefinition {
  id: string;
  description: string;
  unit: QuantityUnit;
  value: number;
  category: CostCategory;
  /** What the rate includes, to avoid double-counting labour, haulage etc. */
  scope: string;
}

export const ILLUSTRATIVE_REGION = 'CA-ON';
export const ILLUSTRATIVE_CURRENCY = 'CAD';
export const ILLUSTRATIVE_LABEL = 'Illustrative estimating assumption — not market-verified.';

export const RATE_LIBRARY: RateDefinition[] = [
  {
    id: 'concrete',
    description: 'Concrete supply and placement',
    unit: 'm3',
    value: 325,
    category: 'concrete',
    scope: 'Ready-mix supply, delivery, placing, finishing and curing. Excludes pumping, formwork and reinforcement.',
  },
  {
    id: 'rebar',
    description: 'Reinforcing steel supply and installation',
    unit: 't',
    value: 2400,
    category: 'reinforcing',
    scope: 'Supply, fabrication, delivery and placing of reinforcing bars including tie wire and chairs.',
  },
  {
    id: 'formwork',
    description: 'Formwork supply and installation',
    unit: 'm2',
    value: 95,
    category: 'formwork',
    scope: 'Supply, erection, shoring and stripping of formwork, measured as contact area.',
  },
  {
    id: 'road-excavation',
    description: 'General roadway excavation',
    unit: 'm3',
    value: 45,
    category: 'excavation',
    scope: 'Excavation measured as in-place (bank) volume. Excludes off-site disposal fees and swell allowance.',
  },
  {
    id: 'granular-a',
    description: 'Granular A supply and placement',
    unit: 't',
    value: 42,
    category: 'granular',
    scope: 'Supply, delivery, placing and compaction, paid by compacted tonnage.',
  },
  {
    id: 'granular-b',
    description: 'Granular B supply and placement',
    unit: 't',
    value: 35,
    category: 'granular',
    scope: 'Supply, delivery, placing and compaction, paid by compacted tonnage.',
  },
  {
    id: 'hma',
    description: 'Hot-mix asphalt supply and placement',
    unit: 't',
    value: 160,
    category: 'asphalt',
    scope: 'Supply, haulage, paving and compaction including tack coat.',
  },
  {
    id: 'imported-fill',
    description: 'Imported fill supply and placement',
    unit: 'm3',
    value: 38,
    category: 'fill',
    scope: 'Supply, placing and compaction of approved fill, measured as compacted volume.',
  },
  {
    id: 'trench-excavation',
    description: 'Trench excavation',
    unit: 'm3',
    value: 65,
    category: 'excavation',
    scope: 'Excavation measured as in-place volume. Excludes trench protection, dewatering and disposal.',
  },
  {
    id: 'bedding',
    description: 'Bedding aggregate supply and placement',
    unit: 't',
    value: 48,
    category: 'granular',
    scope: 'Supply, delivery, placing and compaction of pipe bedding.',
  },
  {
    id: 'backfill',
    description: 'Trench backfill and compaction',
    unit: 'm3',
    value: 40,
    category: 'backfill',
    scope: 'Placing and compacting backfill, measured as compacted trench volume.',
  },
  {
    id: 'pipe-rcp-450',
    description: '450 mm reinforced concrete storm pipe',
    unit: 'm',
    value: 240,
    category: 'pipework',
    scope: 'Pipe supply, delivery, laying and jointing. Excludes excavation, bedding and backfill.',
  },
  {
    id: 'pipe-hdpe-450',
    description: '450 mm HDPE storm pipe',
    unit: 'm',
    value: 190,
    category: 'pipework',
    scope: 'Pipe supply, delivery, laying and jointing. Excludes excavation, bedding and backfill.',
  },
  {
    id: 'manhole',
    description: 'Standard precast storm manhole',
    unit: 'ea',
    value: 5500,
    category: 'manholes',
    scope: 'Precast sections, base, frame and cover, installed. Excludes manhole excavation.',
  },
];

export function getRateDefinition(id: string): RateDefinition | undefined {
  return RATE_LIBRARY.find((rate) => rate.id === id);
}

export const UNIT_RATE_NOTE =
  'Unit rates are preliminary estimating assumptions and may not reflect current local tender prices. Verify with suppliers, contractors, and applicable project specifications before professional use.';
