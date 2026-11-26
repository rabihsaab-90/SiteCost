import type { EngineeringInput, PresetId, QuantityUnit, ScenarioPatch } from '../types.ts';
import { DEFAULT_CONSTANTS } from './engineeringConstants.ts';

export interface PresetDefinition {
  id: PresetId;
  title: string;
  shortTitle: string;
  description: string;
  categories: string[];
  inputs: EngineeringInput[];
  rateIds: string[];
  limitations: string[];
  veExample: { label: string; description: string; warning: string; patch: ScenarioPatch } | null;
  suggestedItems: { description: string; unit: QuantityUnit }[];
}

const pct = (id: string, label: string, value: number, description?: string): EngineeringInput => ({
  id,
  label,
  unit: '%',
  defaultValue: value,
  min: 0,
  max: 100,
  step: 0.5,
  group: 'waste',
  description,
});

export const PRESETS: Record<PresetId, PresetDefinition> = {
  roadway: {
    id: 'roadway',
    title: 'Municipal Roadway Reconstruction',
    shortTitle: 'Roadway',
    description: 'Excavation, granular pavement layers and hot-mix asphalt for a simplified road reconstruction.',
    categories: ['Excavation', 'Granular A/B', 'Asphalt'],
    rateIds: ['road-excavation', 'granular-b', 'granular-a', 'hma', 'imported-fill'],
    inputs: [
      { id: 'roadLength', label: 'Road length', unit: 'm', defaultValue: 250, min: 0, minExclusive: true, max: 100000, step: 1, group: 'geometry' },
      { id: 'roadWidth', label: 'Road width', unit: 'm', defaultValue: 7.5, min: 0, minExclusive: true, max: 200, step: 0.1, group: 'geometry' },
      { id: 'excavationDepth', label: 'Excavation depth', unit: 'mm', defaultValue: 650, min: 0, minExclusive: true, max: 5000, step: 10, group: 'geometry', description: 'Depth below existing grade, measured as in-place (bank) volume.' },
      { id: 'granularBThickness', label: 'Granular B sub-base thickness', unit: 'mm', defaultValue: 300, min: 0, max: 2000, step: 10, group: 'geometry' },
      { id: 'granularAThickness', label: 'Granular A base thickness', unit: 'mm', defaultValue: 150, min: 0, max: 2000, step: 10, group: 'geometry' },
      { id: 'asphaltBaseThickness', label: 'Asphalt base course thickness', unit: 'mm', defaultValue: 60, min: 0, max: 500, step: 5, group: 'geometry' },
      { id: 'asphaltSurfaceThickness', label: 'Asphalt surface course thickness', unit: 'mm', defaultValue: 40, min: 0, max: 500, step: 5, group: 'geometry' },
      { id: 'granularADensity', label: 'Granular A density (compacted)', unit: 't/m3', defaultValue: DEFAULT_CONSTANTS.granularADensity, min: 0, minExclusive: true, max: 5, step: 0.05, group: 'materials', description: 'Compacted in-place density. No further compaction factor is applied.' },
      { id: 'granularBDensity', label: 'Granular B density (compacted)', unit: 't/m3', defaultValue: DEFAULT_CONSTANTS.granularBDensity, min: 0, minExclusive: true, max: 5, step: 0.05, group: 'materials', description: 'Compacted in-place density. No further compaction factor is applied.' },
      { id: 'asphaltDensity', label: 'Hot-mix asphalt density (compacted)', unit: 't/m3', defaultValue: DEFAULT_CONSTANTS.asphaltDensity, min: 0, minExclusive: true, max: 5, step: 0.05, group: 'materials' },
      pct('aggregateWaste', 'Aggregate waste', 5),
      pct('asphaltWaste', 'Asphalt waste', 3),
    ],
    limitations: [
      'Excludes pavement structural design, traffic loading analysis, drainage design, geotechnical investigation, frost protection and detailed grading.',
      'The default pavement structure is illustrative and is not a universal Ontario municipal specification.',
      'Excavation is measured in place; swell, haulage and disposal are not included unless added as custom items.',
    ],
    veExample: {
      label: 'Granular B 300 mm → 250 mm',
      description: 'Hypothetical reduction of the Granular B sub-base from 300 mm to 250 mm.',
      warning: 'Pavement layer reductions require appropriate pavement design and geotechnical verification.',
      patch: { inputs: { granularBThickness: '250' } },
    },
    suggestedItems: [
      { description: 'Excavated material disposal', unit: 'm3' },
      { description: 'Fine grading of subgrade', unit: 'm2' },
      { description: 'Mobilization', unit: 'ea' },
    ],
  },
  podium: {
    id: 'podium',
    title: 'Structural Concrete Building Podium',
    shortTitle: 'Podium',
    description: 'Concrete, reinforcing steel and formwork for a simplified reinforced concrete podium slab and columns.',
    categories: ['Concrete', 'Reinforcing steel', 'Formwork'],
    rateIds: ['concrete', 'rebar', 'formwork'],
    inputs: [
      { id: 'slabArea', label: 'Slab area', unit: 'm2', defaultValue: 500, min: 0, minExclusive: true, max: 1000000, step: 1, group: 'geometry' },
      { id: 'slabThickness', label: 'Slab thickness', unit: 'mm', defaultValue: 250, min: 0, minExclusive: true, max: 3000, step: 5, group: 'geometry' },
      { id: 'slabPerimeter', label: 'Slab perimeter', unit: 'm', defaultValue: 90, min: 0, minExclusive: true, max: 100000, step: 1, group: 'geometry' },
      { id: 'columnCount', label: 'Number of columns', unit: 'ea', defaultValue: 16, min: 0, max: 10000, step: 1, integer: true, group: 'geometry' },
      { id: 'columnWidth', label: 'Column width', unit: 'mm', defaultValue: 400, min: 0, minExclusive: true, max: 5000, step: 10, group: 'geometry' },
      { id: 'columnDepth', label: 'Column depth', unit: 'mm', defaultValue: 400, min: 0, minExclusive: true, max: 5000, step: 10, group: 'geometry' },
      { id: 'columnHeight', label: 'Column clear height', unit: 'm', defaultValue: 3.5, min: 0, minExclusive: true, max: 50, step: 0.1, group: 'geometry', description: 'Clear height below the slab, so the slab/column overlap is not counted twice.' },
      { id: 'openingsArea', label: 'Slab openings area', unit: 'm2', defaultValue: 0, min: 0, max: 1000000, step: 1, group: 'deductions', description: 'Deducted from slab concrete and soffit formwork. Opening edge forms are not added.' },
      { id: 'slabRebarRatio', label: 'Slab reinforcement ratio', unit: 'kg/m3', defaultValue: DEFAULT_CONSTANTS.reinforcementRatio, min: 0, max: 600, step: 5, group: 'materials', description: 'Preliminary estimating assumption, not a structural design requirement.' },
      { id: 'columnRebarRatio', label: 'Column reinforcement ratio', unit: 'kg/m3', defaultValue: DEFAULT_CONSTANTS.reinforcementRatio, min: 0, max: 600, step: 5, group: 'materials' },
      { id: 'concreteDensity', label: 'Concrete density', unit: 't/m3', defaultValue: DEFAULT_CONSTANTS.concreteDensity, min: 0, minExclusive: true, max: 5, step: 0.05, group: 'materials', description: 'Used for concrete mass and delivery planning.' },
      { id: 'steelDensity', label: 'Reinforcing steel density', unit: 't/m3', defaultValue: DEFAULT_CONSTANTS.steelDensity, min: 0, minExclusive: true, max: 10, step: 0.05, group: 'materials', description: 'Used for the reinforcement volume fraction check.' },
      pct('concreteWaste', 'Concrete waste', 5),
      pct('rebarWaste', 'Reinforcement waste', 5),
      pct('formworkWaste', 'Formwork waste allowance', 0),
    ],
    limitations: [
      'Does not perform structural design, reinforcement detailing, load analysis, punching shear checks, deflection checks, foundation design or Ontario Building Code compliance verification.',
      'Reinforcement ratios are preliminary estimating assumptions, not structural design requirements.',
      'Formwork is a simplified gross contact-area estimate.',
    ],
    veExample: {
      label: 'Slab 250 mm → 225 mm',
      description: 'Hypothetical cost-sensitivity example reducing slab thickness from 250 mm to 225 mm.',
      warning: 'A reduced slab thickness is a hypothetical cost sensitivity example, not an approved structural optimization. Higher-strength concrete requires its own unit rate and assumptions.',
      patch: { inputs: { slabThickness: '225' } },
    },
    suggestedItems: [
      { description: 'Concrete pumping', unit: 'm3' },
      { description: 'Higher-strength concrete premium', unit: 'm3' },
      { description: 'Slab finishing and curing', unit: 'm2' },
    ],
  },
  storm: {
    id: 'storm',
    title: 'Subdivision Underground Storm Servicing',
    shortTitle: 'Storm sewer',
    description: 'Trench excavation, bedding, storm sewer pipe, precast manholes and trench backfill.',
    categories: ['Trench excavation', 'Bedding', 'Pipe', 'Manholes', 'Backfill'],
    rateIds: ['trench-excavation', 'bedding', 'pipe-rcp-450', 'pipe-hdpe-450', 'manhole', 'backfill'],
    inputs: [
      { id: 'sewerLength', label: 'Storm sewer alignment length', unit: 'm', defaultValue: 200, min: 0, minExclusive: true, max: 100000, step: 1, group: 'geometry' },
      { id: 'trenchWidth', label: 'Trench bottom width', unit: 'm', defaultValue: 1.2, min: 0, minExclusive: true, max: 20, step: 0.05, group: 'geometry' },
      { id: 'trenchDepth', label: 'Average trench depth', unit: 'm', defaultValue: 2.5, min: 0, minExclusive: true, max: 20, step: 0.1, group: 'geometry' },
      { id: 'sideSlope', label: 'Side slope (sloped model only)', unit: 'H:V', defaultValue: 1, min: 0, max: 5, step: 0.25, group: 'geometry', description: 'Horizontal distance per unit vertical. A quantity assumption, not a trench safety recommendation.' },
      { id: 'beddingThickness', label: 'Bedding thickness', unit: 'mm', defaultValue: 150, min: 0, max: 2000, step: 10, group: 'geometry' },
      { id: 'nominalDiameter', label: 'Nominal pipe diameter', unit: 'mm', defaultValue: 450, min: 0, minExclusive: true, max: 4000, step: 25, group: 'geometry' },
      { id: 'pipeOD', label: 'Assumed pipe outside diameter', unit: 'mm', defaultValue: 550, min: 0, minExclusive: true, max: 5000, step: 5, group: 'geometry', description: 'Used for displacement. Manufacturer-specific — verify product data.' },
      { id: 'manholeCount', label: 'Number of manholes', unit: 'ea', defaultValue: 5, min: 0, max: 1000, step: 1, integer: true, group: 'geometry' },
      { id: 'pipeDeduction', label: 'Pipe length deduction at manholes', unit: 'm', defaultValue: 0, min: 0, max: 100000, step: 0.1, group: 'deductions', description: 'Use when the alignment length is measured through manhole centres.' },
      { id: 'beddingDensity', label: 'Bedding aggregate density', unit: 't/m3', defaultValue: DEFAULT_CONSTANTS.beddingDensity, min: 0, minExclusive: true, max: 5, step: 0.05, group: 'materials' },
      pct('beddingWaste', 'Bedding waste', 5),
      pct('pipeWaste', 'Pipe waste allowance', 0),
      pct('backfillWaste', 'Backfill waste allowance', 0),
    ],
    limitations: [
      'Does not perform hydraulic design, Manning’s equation calculations, pipe capacity verification, pipe structural design, trench safety analysis, groundwater analysis or regulatory compliance verification.',
      'RCP and HDPE are not automatically interchangeable.',
      'Manhole excavation and displacement are omitted unless added as custom items.',
      'A rectangular trench is a quantity assumption, not a recommendation for unsupported vertical excavation.',
    ],
    veExample: {
      label: 'RCP → HDPE pipe',
      description: 'Substitute 450 mm HDPE pipe for reinforced concrete pipe, with its own rate and assumed outside diameter.',
      warning: 'Material substitutions require hydraulic, structural, installation, durability and municipal specification review.',
      patch: { options: { pipeMaterial: 'hdpe' }, inputs: { pipeOD: '530' } },
    },
    suggestedItems: [
      { description: 'Dewatering', unit: 'ea' },
      { description: 'Excavated material disposal', unit: 'm3' },
      { description: 'Imported fill', unit: 'm3' },
      { description: 'Trench protection (trench box)', unit: 'm' },
      { description: 'Pipe surround aggregate', unit: 't' },
      { description: 'Utility crossings', unit: 'ea' },
      { description: 'Surface restoration', unit: 'm2' },
      { description: 'Testing and inspection (CCTV)', unit: 'm' },
    ],
  },
  custom: {
    id: 'custom',
    title: 'Custom Estimate',
    shortTitle: 'Custom',
    description: 'Build an estimate from manually entered line items, quantities and rates.',
    categories: ['Any manual line item'],
    rateIds: [],
    inputs: [],
    limitations: ['All quantities and rates are entered manually and are not checked against engineering formulas.'],
    veExample: null,
    suggestedItems: [
      { description: 'Site clearing', unit: 'm2' },
      { description: 'Mobilization and demobilization', unit: 'ea' },
    ],
  },
};

export const PRESET_ORDER: PresetId[] = ['podium', 'roadway', 'storm', 'custom'];
export const DEFAULT_PRESET: PresetId = 'roadway';
