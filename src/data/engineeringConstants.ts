import type { CostCategory } from '../types.ts';

// Editable preliminary estimating assumptions — not universal specifications.
// Actual values vary with mix design, supplier, moisture, compaction and design.
export const DEFAULT_CONSTANTS = {
  concreteDensity: 2.4, // t/m³, normal-weight concrete
  steelDensity: 7.85, // t/m³, reinforcing steel
  reinforcementRatio: 110, // kg/m³, preliminary only
  granularADensity: 2.2, // t/m³, compacted
  granularBDensity: 2.1, // t/m³, compacted
  asphaltDensity: 2.4, // t/m³, compacted hot-mix
  beddingDensity: 1.8, // t/m³, placed bedding aggregate
};

/** Material-specific default waste allowances (%). Used by the optimizer as reference values. */
export const DEFAULT_WASTE_BY_CATEGORY: Record<CostCategory, number> = {
  concrete: 5,
  reinforcing: 5,
  formwork: 0,
  excavation: 0,
  granular: 5,
  asphalt: 3,
  pipework: 0,
  manholes: 0,
  backfill: 0,
  fill: 0,
  custom: 0,
};

export const CATEGORY_LABELS: Record<CostCategory, string> = {
  concrete: 'Concrete',
  reinforcing: 'Reinforcing steel',
  formwork: 'Formwork',
  excavation: 'Excavation',
  granular: 'Granular materials',
  asphalt: 'Asphalt',
  pipework: 'Pipework',
  manholes: 'Manholes',
  backfill: 'Backfill',
  fill: 'Imported fill',
  custom: 'Custom items',
};

/** Assumed outside diameters for 450 mm nominal pipe. Manufacturer-specific — verify. */
export const PIPE_OPTIONS = {
  rcp: { label: 'Reinforced concrete pipe (RCP)', rateId: 'pipe-rcp-450', outsideDiameterMm: 550 },
  hdpe: { label: 'HDPE pipe', rateId: 'pipe-hdpe-450', outsideDiameterMm: 530 },
} as const;

export const DISCLAIMER =
  'SiteCost is an educational and preliminary construction estimating tool. Quantities, material properties, unit rates, commercial allowances, and design alternatives are simplified assumptions and may not reflect actual project conditions. This application does not provide professional engineering services, certified designs, regulatory compliance verification, or binding construction quotations. All estimates and proposed design changes must be independently reviewed by appropriately qualified professionals before use in actual construction, procurement, or engineering decisions.';
