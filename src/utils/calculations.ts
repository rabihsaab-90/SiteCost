import type {
  CalculatedLine,
  CommercialSettings,
  CostCategory,
  EngineeringWarning,
  EstimateTotals,
  FieldError,
  FormulaTrace,
  Metric,
  QuantityUnit,
  Scenario,
  ScenarioResult,
  TaxLine,
} from '../types.ts';
import { PRESETS } from '../data/presets.ts';
import { PIPE_OPTIONS } from '../data/engineeringConstants.ts';
import { getRateDefinition } from '../data/unitRates.ts';
import { formatNumber, roundMoney } from './formatting.ts';
import { LIMITS, isSafeNumber, parseNumber, validateInput, validateRange } from './validation.ts';
import { mmToM } from './unitConversion.ts';

/** A quantity produced by an engineering formula, before pricing. */
export interface QuantitySpec {
  id: string;
  description: string;
  category: CostCategory;
  unit: QuantityUnit;
  baseQuantity: number;
  wastePct: number;
  discrete: boolean;
  rateId: string;
  formula: FormulaTrace;
  assumptions: string[];
  notes?: string;
}

export interface QuantityTakeoff {
  quantities: QuantitySpec[];
  errors: FieldError[];
  warnings: EngineeringWarning[];
  /** Raw engineering figures used for metrics and schematics. */
  figures: Record<string, number>;
}

const n2 = (value: number, decimals = 2) => formatNumber(value, decimals);
const n4 = (value: number) => formatNumber(value, 4);

// ---------- Waste and line costs ----------

/**
 * Adjusted quantity = base × (1 + waste / 100).
 * Discrete purchased items (unit "ea") are rounded up to whole units.
 */
export function adjustedQuantity(base: number, wastePct: number, discrete: boolean): number {
  const adjusted = base * (1 + wastePct / 100);
  return discrete ? Math.ceil(adjusted - 1e-9) : adjusted;
}

export interface LineCost {
  baseCost: number;
  wasteCost: number;
  amount: number;
}

/** Line costs rounded to the currency's minor unit; waste cost reconciles exactly. */
export function lineCost(base: number, adjusted: number, rate: number, fixedCharge: number, decimals = 2): LineCost {
  const baseCost = roundMoney(base * rate + fixedCharge, decimals);
  const amount = roundMoney(adjusted * rate + fixedCharge, decimals);
  return { baseCost, amount, wasteCost: roundMoney(amount - baseCost, decimals) };
}

// ---------- Commercial markups ----------

export interface ParsedCommercial {
  ohpPct: number;
  contingencyPct: number;
  taxEnabled: boolean;
  taxes: { name: string; rate: number; compound: boolean }[];
  applyTaxToContingency: boolean;
}

/**
 * Sequential planning convention:
 * OH&P on adjusted direct cost → contingency on (direct + OH&P) → tax on the subtotal.
 */
export function computeTotals(lines: LineCost[], c: ParsedCommercial, decimals = 2): EstimateTotals {
  const sum = (values: number[]) => roundMoney(values.reduce((acc, v) => acc + v, 0), decimals);
  const baseDirect = sum(lines.map((l) => l.baseCost));
  const waste = sum(lines.map((l) => l.wasteCost));
  const adjustedDirect = roundMoney(baseDirect + waste, decimals);
  const ohp = roundMoney((adjustedDirect * c.ohpPct) / 100, decimals);
  const tender = roundMoney(adjustedDirect + ohp, decimals);
  const contingency = roundMoney((tender * c.contingencyPct) / 100, decimals);
  const subtotal = roundMoney(tender + contingency, decimals);
  const taxBase = c.applyTaxToContingency ? subtotal : tender;
  const taxes: TaxLine[] = [];
  let running = 0;
  if (c.taxEnabled) {
    for (const tax of c.taxes) {
      const base = tax.compound ? taxBase + running : taxBase;
      const amount = roundMoney((base * tax.rate) / 100, decimals);
      running = roundMoney(running + amount, decimals);
      taxes.push({ name: tax.name, rate: tax.rate, amount });
    }
  }
  const taxTotal = running;
  return { baseDirect, waste, adjustedDirect, ohp, tender, contingency, subtotal, taxes, taxTotal, total: roundMoney(subtotal + taxTotal, decimals) };
}

export function parseCommercial(c: CommercialSettings, errors: FieldError[]): ParsedCommercial | null {
  const ohp = validateRange(c.ohpPct, { label: 'Overhead and profit', ...LIMITS.ohpPct });
  const cont = validateRange(c.contingencyPct, { label: 'Contingency', ...LIMITS.contingencyPct });
  if (!ohp.ok) errors.push({ fieldId: 'ohpPct', message: ohp.error });
  if (!cont.ok) errors.push({ fieldId: 'contingencyPct', message: cont.error });
  const taxes: ParsedCommercial['taxes'] = [];
  for (const component of c.tax.components) {
    const rate = validateRange(component.rate, { label: `${component.name || 'Tax'} rate`, ...LIMITS.taxPct });
    if (!rate.ok) {
      if (c.tax.enabled) errors.push({ fieldId: `tax:${component.id}`, message: rate.error });
      continue;
    }
    taxes.push({ name: component.name || 'Tax', rate: rate.value, compound: component.compound });
  }
  if (!ohp.ok || !cont.ok || (c.tax.enabled && taxes.length !== c.tax.components.length)) return null;
  return {
    ohpPct: ohp.value,
    contingencyPct: cont.value,
    taxEnabled: c.tax.enabled,
    taxes,
    applyTaxToContingency: c.tax.applyToContingency,
  };
}

// ---------- Preset formulas ----------

type Values = Record<string, number>;

function podiumTakeoff(v: Values, s: Scenario): QuantityTakeoff {
  const errors: FieldError[] = [];
  const warnings: EngineeringWarning[] = [];
  const t = mmToM(v.slabThickness);
  const w = mmToM(v.columnWidth);
  const d = mmToM(v.columnDepth);
  const n = v.columnCount;
  const h = v.columnHeight;
  const netArea = v.slabArea - v.openingsArea;
  if (v.openingsArea >= v.slabArea) errors.push({ fieldId: 'openingsArea', message: 'Openings cannot equal or exceed the slab area.' });

  const vSlab = netArea * t;
  const vColumns = n * w * d * h;
  const vConcrete = vSlab + vColumns;
  const rebarSlab = (vSlab * v.slabRebarRatio) / 1000;
  const rebarColumns = (vColumns * v.columnRebarRatio) / 1000;
  const rebarTotal = rebarSlab + rebarColumns;
  const headDeduction = s.options.deductColumnHeads ? n * w * d : 0;
  const aSoffit = netArea - headDeduction;
  const aEdge = v.slabPerimeter * t;
  const aColumns = n * 2 * (w + d) * h;
  if (aSoffit <= 0 && v.openingsArea < v.slabArea) errors.push({ fieldId: 'columnCount', message: 'Column head deductions exceed the slab soffit area.' });

  const minPerimeter = 2 * Math.sqrt(Math.PI * v.slabArea);
  if (v.slabPerimeter < minPerimeter - 1e-6) {
    warnings.push({ id: 'perimeter', severity: 'warning', message: `A perimeter of ${n2(v.slabPerimeter)} m is smaller than geometrically possible for ${n2(v.slabArea)} m² (minimum ${n2(minPerimeter)} m). Check the slab dimensions.` });
  }
  const steelVolume = rebarTotal / v.steelDensity;
  const steelFraction = vConcrete > 0 ? (steelVolume / vConcrete) * 100 : 0;
  if (steelFraction > 6) warnings.push({ id: 'rebar-fraction', severity: 'warning', message: `Reinforcement occupies ${n2(steelFraction, 1)}% of the concrete volume, which is unusually high for a preliminary estimate.` });
  if (v.openingsArea > 0) warnings.push({ id: 'openings', severity: 'info', message: 'Opening edge formwork is not added automatically. Add it as a custom item if required.' });

  const conv = [`Slab thickness: ${n2(v.slabThickness, 0)} mm ÷ 1000 = ${n4(t)} m`];
  const colConv = [`Width: ${n2(v.columnWidth, 0)} mm ÷ 1000 = ${n4(w)} m`, `Depth: ${n2(v.columnDepth, 0)} mm ÷ 1000 = ${n4(d)} m`];
  const areaText = v.openingsArea > 0 ? `(${n2(v.slabArea)} − ${n2(v.openingsArea)}) m²` : `${n2(v.slabArea)} m²`;

  const quantities: QuantitySpec[] = [
    {
      id: 'slab-concrete', description: 'Slab concrete', category: 'concrete', unit: 'm3', baseQuantity: vSlab, wastePct: v.concreteWaste, discrete: false, rateId: 'concrete',
      formula: { name: 'Slab concrete volume', general: 'V_slab = (slab area − openings) × slab thickness', conversions: conv, substitution: [`${areaText} × ${n4(t)} m = ${n4(vSlab)} m³`] },
      assumptions: ['Gross slab volume; drops, thickenings and beams are not modelled.'],
    },
    {
      id: 'column-concrete', description: 'Column concrete', category: 'concrete', unit: 'm3', baseQuantity: vColumns, wastePct: v.concreteWaste, discrete: false, rateId: 'concrete',
      formula: { name: 'Column concrete volume', general: 'V_columns = count × width × depth × clear height', conversions: colConv, substitution: [`${n} × ${n4(w)} m × ${n4(d)} m × ${n2(h)} m = ${n4(vColumns)} m³`] },
      assumptions: ['Column height is the clear height below the slab, so the overlap is not double-counted.'],
    },
    {
      id: 'rebar', description: 'Reinforcing steel', category: 'reinforcing', unit: 't', baseQuantity: rebarTotal, wastePct: v.rebarWaste, discrete: false, rateId: 'rebar',
      formula: {
        name: 'Reinforcing steel mass',
        general: 'Rebar = V_slab × ratio_slab / 1000 + V_columns × ratio_columns / 1000',
        conversions: ['kg ÷ 1000 = t'],
        substitution: [
          `Slab: ${n4(vSlab)} m³ × ${n2(v.slabRebarRatio)} kg/m³ ÷ 1000 = ${n4(rebarSlab)} t`,
          `Columns: ${n4(vColumns)} m³ × ${n2(v.columnRebarRatio)} kg/m³ ÷ 1000 = ${n4(rebarColumns)} t`,
          `Total: ${n4(rebarSlab)} t + ${n4(rebarColumns)} t = ${n4(rebarTotal)} t`,
        ],
      },
      assumptions: ['Reinforcement ratios are preliminary estimating assumptions, not structural design requirements.'],
    },
    {
      id: 'soffit-formwork', description: 'Slab soffit formwork', category: 'formwork', unit: 'm2', baseQuantity: aSoffit, wastePct: v.formworkWaste, discrete: false, rateId: 'formwork',
      formula: {
        name: 'Slab soffit formwork area',
        general: s.options.deductColumnHeads ? 'A_soffit = slab area − openings − column heads' : 'A_soffit = slab area − openings',
        conversions: [],
        substitution: [s.options.deductColumnHeads ? `${areaText} − ${n} × ${n4(w)} m × ${n4(d)} m = ${n4(aSoffit)} m²` : `${areaText} = ${n4(aSoffit)} m²`],
      },
      assumptions: ['Simplified gross contact area.'],
    },
    {
      id: 'edge-formwork', description: 'Slab edge formwork', category: 'formwork', unit: 'm2', baseQuantity: aEdge, wastePct: v.formworkWaste, discrete: false, rateId: 'formwork',
      formula: { name: 'Slab edge formwork area', general: 'A_edge = slab perimeter × slab thickness', conversions: conv, substitution: [`${n2(v.slabPerimeter)} m × ${n4(t)} m = ${n4(aEdge)} m²`] },
      assumptions: ['Perimeter edge forms only.'],
    },
    {
      id: 'column-formwork', description: 'Column formwork', category: 'formwork', unit: 'm2', baseQuantity: aColumns, wastePct: v.formworkWaste, discrete: false, rateId: 'formwork',
      formula: { name: 'Column formwork area', general: 'A_columns = count × 2 × (width + depth) × clear height', conversions: colConv, substitution: [`${n} × 2 × (${n4(w)} m + ${n4(d)} m) × ${n2(h)} m = ${n4(aColumns)} m²`] },
      assumptions: ['Four-sided rectangular column forms.'],
    },
  ];
  return {
    quantities,
    errors,
    warnings,
    figures: { vSlab, vColumns, vConcrete, rebarTotal, aSoffit, aEdge, aColumns, netArea, steelFraction, concreteMass: vConcrete * v.concreteDensity },
  };
}

function roadwayTakeoff(v: Values, s: Scenario): QuantityTakeoff {
  const errors: FieldError[] = [];
  const warnings: EngineeringWarning[] = [];
  const area = v.roadLength * v.roadWidth;
  const depth = mmToM(v.excavationDepth);
  const tB = mmToM(v.granularBThickness);
  const tA = mmToM(v.granularAThickness);
  const tBase = mmToM(v.asphaltBaseThickness);
  const tSurf = mmToM(v.asphaltSurfaceThickness);
  const vExc = area * depth;
  const vB = area * tB;
  const mB = vB * v.granularBDensity;
  const vA = area * tA;
  const mA = vA * v.granularADensity;
  const mBase = area * tBase * v.asphaltDensity;
  const mSurf = area * tSurf * v.asphaltDensity;
  const tPave = tB + tA + tBase + tSurf;
  const remaining = depth - tPave;

  if (remaining < -1e-9) {
    warnings.push({ id: 'pavement-exceeds', severity: 'warning', message: `The pavement structure (${n2(tPave * 1000, 0)} mm) exceeds the excavation depth (${n2(v.excavationDepth, 0)} mm) by ${n2(-remaining * 1000, 0)} mm. Check the excavation depth or the design grades.` });
  } else if (remaining > 1e-9) {
    warnings.push({
      id: 'remaining-depth',
      severity: s.options.includeFill ? 'info' : 'warning',
      message: s.options.includeFill
        ? `Remaining depth of ${n2(remaining * 1000, 0)} mm is priced as imported fill.`
        : `Excavation exceeds the pavement structure by ${n2(remaining * 1000, 0)} mm. This depth may require additional fill, grading or design adjustment and is not priced. Enable the optional fill item to include it.`,
    });
  }
  const conv = (label: string, mm: number, m: number) => `${label}: ${n2(mm, 0)} mm ÷ 1000 = ${n4(m)} m`;
  const areaLine = `A_road = ${n2(v.roadLength)} m × ${n2(v.roadWidth)} m = ${n2(area)} m²`;
  const densityNote = 'Density represents compacted material, so no additional compaction factor is applied.';
  const quantities: QuantitySpec[] = [
    {
      id: 'road-excavation', description: 'Roadway excavation', category: 'excavation', unit: 'm3', baseQuantity: vExc, wastePct: 0, discrete: false, rateId: 'road-excavation',
      formula: { name: 'Roadway excavation volume', general: 'V_excavation = road length × road width × excavation depth', conversions: [conv('Depth', v.excavationDepth, depth)], substitution: [areaLine, `${n2(area)} m² × ${n4(depth)} m = ${n2(vExc)} m³`] },
      assumptions: ['In-place (bank) volume. No swell factor; disposal is not included.', 'Waste is not applied to excavation.'],
    },
    {
      id: 'granular-b', description: 'Granular B sub-base', category: 'granular', unit: 't', baseQuantity: mB, wastePct: v.aggregateWaste, discrete: false, rateId: 'granular-b',
      formula: { name: 'Granular B mass', general: 'M = A_road × thickness × density', conversions: [conv('Thickness', v.granularBThickness, tB)], substitution: [areaLine, `V = ${n2(area)} m² × ${n4(tB)} m = ${n2(vB)} m³`, `M = ${n2(vB)} m³ × ${n2(v.granularBDensity)} t/m³ = ${n2(mB)} t`] },
      assumptions: [densityNote],
    },
    {
      id: 'granular-a', description: 'Granular A base', category: 'granular', unit: 't', baseQuantity: mA, wastePct: v.aggregateWaste, discrete: false, rateId: 'granular-a',
      formula: { name: 'Granular A mass', general: 'M = A_road × thickness × density', conversions: [conv('Thickness', v.granularAThickness, tA)], substitution: [areaLine, `V = ${n2(area)} m² × ${n4(tA)} m = ${n2(vA)} m³`, `M = ${n2(vA)} m³ × ${n2(v.granularADensity)} t/m³ = ${n2(mA)} t`] },
      assumptions: [densityNote],
    },
    {
      id: 'hma-base', description: 'Hot-mix asphalt base course', category: 'asphalt', unit: 't', baseQuantity: mBase, wastePct: v.asphaltWaste, discrete: false, rateId: 'hma',
      formula: { name: 'Asphalt base course mass', general: 'M = A_road × base thickness × asphalt density', conversions: [conv('Thickness', v.asphaltBaseThickness, tBase)], substitution: [`${n2(area)} m² × ${n4(tBase)} m × ${n2(v.asphaltDensity)} t/m³ = ${n2(mBase)} t`] },
      assumptions: ['Compacted asphalt density.'],
    },
    {
      id: 'hma-surface', description: 'Hot-mix asphalt surface course', category: 'asphalt', unit: 't', baseQuantity: mSurf, wastePct: v.asphaltWaste, discrete: false, rateId: 'hma',
      formula: { name: 'Asphalt surface course mass', general: 'M = A_road × surface thickness × asphalt density', conversions: [conv('Thickness', v.asphaltSurfaceThickness, tSurf)], substitution: [`${n2(area)} m² × ${n4(tSurf)} m × ${n2(v.asphaltDensity)} t/m³ = ${n2(mSurf)} t`] },
      assumptions: ['Compacted asphalt density.'],
    },
  ];
  if (s.options.includeFill && remaining > 1e-9) {
    const vFill = area * remaining;
    quantities.push({
      id: 'imported-fill', description: 'Additional fill below pavement', category: 'fill', unit: 'm3', baseQuantity: vFill, wastePct: 0, discrete: false, rateId: 'imported-fill',
      formula: {
        name: 'Additional fill volume',
        general: 'V_fill = A_road × (excavation depth − total pavement thickness)',
        conversions: [`Pavement: ${n4(tB)} + ${n4(tA)} + ${n4(tBase)} + ${n4(tSurf)} = ${n4(tPave)} m`],
        substitution: [`${n2(area)} m² × (${n4(depth)} − ${n4(tPave)}) m = ${n2(vFill)} m³`],
      },
      assumptions: ['Compacted fill volume. Fill material specification must be confirmed.'],
    });
  }
  return { quantities, errors, warnings, figures: { area, vExc, mA, mB, mAsphalt: mBase + mSurf, tPave, remaining } };
}

function stormTakeoff(v: Values, s: Scenario): QuantityTakeoff {
  const errors: FieldError[] = [];
  const warnings: EngineeringWarning[] = [];
  const L = v.sewerLength;
  const W = v.trenchWidth;
  const H = v.trenchDepth;
  const tb = mmToM(v.beddingThickness);
  const od = mmToM(v.pipeOD);
  const pipeLength = L - v.pipeDeduction;
  const sloped = s.options.trenchModel === 'sloped';
  const wTop = sloped ? W + 2 * v.sideSlope * H : W;
  const aTrench = ((W + wTop) / 2) * H;
  const vTrench = aTrench * L;
  const vBedding = L * W * tb;
  const mBedding = vBedding * v.beddingDensity;
  const vPipe = Math.PI * (od / 2) ** 2 * Math.max(pipeLength, 0);
  const vBackfill = vTrench - vBedding - vPipe;
  const pipe = PIPE_OPTIONS[s.options.pipeMaterial];

  if (v.pipeDeduction > L) errors.push({ fieldId: 'pipeDeduction', message: 'The pipe length deduction cannot exceed the alignment length.' });
  if (od >= W) errors.push({ fieldId: 'pipeOD', message: 'The pipe outside diameter must fit within the trench bottom width.' });
  if (tb + od > H) errors.push({ fieldId: 'trenchDepth', message: 'Bedding thickness plus pipe outside diameter exceeds the trench depth.' });
  if (v.nominalDiameter >= v.pipeOD) errors.push({ fieldId: 'nominalDiameter', message: 'The nominal (internal) diameter must be smaller than the outside diameter.' });
  if (errors.length === 0 && vBackfill <= 0) errors.push({ fieldId: 'trenchDepth', message: 'The trench geometry leaves no backfill volume. Check the trench and pipe dimensions.' });
  if (v.nominalDiameter !== 450) warnings.push({ id: 'pipe-rate', severity: 'warning', message: `The rate library only contains 450 mm pipe rates. Update the pipe unit rate for a ${n2(v.nominalDiameter, 0)} mm pipe.` });
  warnings.push({ id: 'manhole-omission', severity: 'info', message: 'Manhole excavation and displacement are not included. Add custom items if required.' });
  if (pipeLength === 0) warnings.push({ id: 'zero-pipe', severity: 'warning', message: 'The installed pipe length is zero.' });

  const trenchFormula: FormulaTrace = sloped
    ? {
        name: 'Trench excavation volume (sloped sides)',
        general: 'W_top = W_bottom + 2 × slope × depth; V = (W_bottom + W_top) / 2 × depth × length',
        conversions: [],
        substitution: [
          `W_top = ${n2(W)} + 2 × ${n2(v.sideSlope)} × ${n2(H)} = ${n4(wTop)} m`,
          `A = (${n2(W)} + ${n4(wTop)}) / 2 × ${n2(H)} = ${n4(aTrench)} m²`,
          `V = ${n4(aTrench)} m² × ${n2(L)} m = ${n2(vTrench)} m³`,
        ],
      }
    : {
        name: 'Trench excavation volume (rectangular)',
        general: 'V_trench = trench length × trench width × trench depth',
        conversions: [],
        substitution: [`${n2(L)} m × ${n2(W)} m × ${n2(H)} m = ${n2(vTrench)} m³`],
      };

  const quantities: QuantitySpec[] = [
    {
      id: 'trench-excavation', description: 'Trench excavation', category: 'excavation', unit: 'm3', baseQuantity: vTrench, wastePct: 0, discrete: false, rateId: 'trench-excavation',
      formula: trenchFormula,
      assumptions: [sloped ? 'Sloped-side model is a quantity assumption only.' : 'Rectangular trench is a quantity assumption, not a recommendation for unsupported vertical excavation.', 'Waste is not applied to excavation.'],
    },
    {
      id: 'bedding', description: 'Bedding aggregate', category: 'granular', unit: 't', baseQuantity: mBedding, wastePct: v.beddingWaste, discrete: false, rateId: 'bedding',
      formula: {
        name: 'Bedding aggregate mass',
        general: 'M = trench length × trench width × bedding thickness × density',
        conversions: [`Thickness: ${n2(v.beddingThickness, 0)} mm ÷ 1000 = ${n4(tb)} m`],
        substitution: [`V = ${n2(L)} m × ${n2(W)} m × ${n4(tb)} m = ${n2(vBedding)} m³`, `M = ${n2(vBedding)} m³ × ${n2(v.beddingDensity)} t/m³ = ${n2(mBedding)} t`],
      },
      assumptions: ['Bedding is placed across the trench bottom width.'],
    },
    {
      id: 'pipe', description: `${n2(v.nominalDiameter, 0)} mm ${s.options.pipeMaterial === 'rcp' ? 'reinforced concrete' : 'HDPE'} storm pipe`, category: 'pipework', unit: 'm', baseQuantity: Math.max(pipeLength, 0), wastePct: v.pipeWaste, discrete: false, rateId: pipe.rateId,
      formula: { name: 'Installed pipe length', general: 'Q_pipe = alignment length − manhole deductions', conversions: [], substitution: [`${n2(L)} m − ${n2(v.pipeDeduction)} m = ${n2(pipeLength)} m`] },
      assumptions: [`${pipe.label}. RCP and HDPE are not automatically interchangeable.`],
    },
    {
      id: 'manholes', description: 'Precast storm manholes', category: 'manholes', unit: 'ea', baseQuantity: v.manholeCount, wastePct: 0, discrete: true, rateId: 'manhole',
      formula: { name: 'Manhole count', general: 'Q_manholes = number of manholes', conversions: [], substitution: [`${n2(v.manholeCount, 0)} ea`] },
      assumptions: ['Discrete items; no waste applied.'],
    },
    {
      id: 'backfill', description: 'Trench backfill and compaction', category: 'backfill', unit: 'm3', baseQuantity: Math.max(vBackfill, 0), wastePct: v.backfillWaste, discrete: false, rateId: 'backfill',
      formula: {
        name: 'Simplified trench backfill',
        general: 'V_backfill = V_trench − V_bedding − π × (OD / 2)² × pipe length',
        conversions: [`Outside diameter: ${n2(v.pipeOD, 0)} mm ÷ 1000 = ${n4(od)} m`],
        substitution: [`V_pipe = π × (${n4(od)} / 2)² × ${n2(pipeLength)} m = ${n4(vPipe)} m³`, `${n2(vTrench)} − ${n2(vBedding)} − ${n4(vPipe)} = ${n4(vBackfill)} m³`],
      },
      assumptions: ['Uses the pipe outside diameter, not the nominal diameter.', 'Manhole displacement is not deducted.'],
    },
  ];
  return { quantities, errors, warnings, figures: { vTrench, vBedding, mBedding, vPipe, vBackfill, pipeLength, wTop, L } };
}

const TAKEOFFS = { podium: podiumTakeoff, roadway: roadwayTakeoff, storm: stormTakeoff } as const;

/** Parses inputs and runs the preset's engineering takeoff. */
export function runTakeoff(scenario: Scenario): QuantityTakeoff {
  if (scenario.presetId === 'custom') return { quantities: [], errors: [], warnings: [], figures: {} };
  const preset = PRESETS[scenario.presetId];
  const values: Values = {};
  const errors: FieldError[] = [];
  for (const def of preset.inputs) {
    const result = validateInput(def, scenario.inputs[def.id]);
    if (result.ok) values[def.id] = result.value;
    else errors.push({ fieldId: def.id, message: result.error });
  }
  if (errors.length > 0) return { quantities: [], errors, warnings: [], figures: {} };
  const takeoff = TAKEOFFS[scenario.presetId](values, scenario);
  for (const q of takeoff.quantities) {
    if (!isSafeNumber(q.baseQuantity)) takeoff.errors.push({ fieldId: q.id, message: `${q.description} is outside safe numerical limits.` });
  }
  return takeoff;
}

function pricingBasisLabel(scenario: Scenario, rateId: string): string {
  const entry = scenario.rates[rateId];
  switch (entry?.source) {
    case 'manual':
      return 'Manual rate';
    case 'quote':
      return `Supplier quotation${entry.quote?.supplier ? ` — ${entry.quote.supplier}` : ''}`;
    case 'fx-converted':
      return 'FX-converted reference — not local market pricing';
    case 'missing':
      return 'Rate required';
    default:
      return 'Illustrative estimating assumption — not market-verified';
  }
}

export interface CalcContext {
  currencyDecimals: number;
  /** Commercial settings to use instead of the scenario's own (linked Value Engineering). */
  commercial?: CommercialSettings;
}

/** Full estimate: engineering takeoff + pricing + commercial totals + metrics. */
export function calculateScenario(scenario: Scenario, ctx: CalcContext): ScenarioResult {
  const decimals = ctx.currencyDecimals;
  const takeoff = runTakeoff(scenario);
  const errors = [...takeoff.errors];
  const lines: CalculatedLine[] = [];

  takeoff.quantities.forEach((q, index) => {
    const entry = scenario.rates[q.rateId];
    const rate = entry && entry.source !== 'missing' ? validateRange(entry.value, { label: 'Unit rate', ...LIMITS.unitRate }) : ({ ok: false, error: 'A unit rate is required.' } as const);
    if (!rate.ok) errors.push({ fieldId: `rate:${q.rateId}`, message: rate.error });
    let fixedCharge = 0;
    if (entry?.source === 'quote' && entry.quote) {
      for (const [label, raw] of [['Delivery charge', entry.quote.deliveryCharge], ['Installation charge', entry.quote.installationCharge]] as const) {
        if (raw.trim() === '') continue;
        const parsed = validateRange(raw, { label, min: 0 });
        if (parsed.ok) fixedCharge += parsed.value;
        else errors.push({ fieldId: `rate:${q.rateId}`, message: parsed.error });
      }
    }
    // A quote's fixed charges apply once per rate, so attach them to the first line using it.
    const firstUse = takeoff.quantities.findIndex((other) => other.rateId === q.rateId) === index;
    if (!firstUse) fixedCharge = 0;
    const unitRate = rate.ok ? rate.value : 0;
    const adjusted = adjustedQuantity(q.baseQuantity, q.wastePct, q.discrete);
    const cost = lineCost(q.baseQuantity, adjusted, unitRate, fixedCharge, decimals);
    lines.push({
      id: q.id,
      itemNo: `1.${index + 1}`,
      description: q.description,
      category: q.category,
      unit: q.unit,
      baseQuantity: q.baseQuantity,
      wastePct: q.wastePct,
      adjustedQuantity: adjusted,
      discrete: q.discrete,
      rateId: q.rateId,
      unitRate,
      fixedCharge,
      ...cost,
      formula: q.formula,
      assumptions: [...q.assumptions, getRateDefinition(q.rateId)?.scope ?? ''].filter(Boolean),
      pricingBasis: pricingBasisLabel(scenario, q.rateId),
      notes: fixedCharge > 0 ? `Includes ${formatNumber(fixedCharge, 2)} in quoted fixed charges.` : (q.notes ?? ''),
      isCustom: false,
    });
  });

  scenario.customItems.forEach((item, index) => {
    const qty = validateRange(item.quantity, { label: 'Quantity', ...LIMITS.quantity, integer: item.unit === 'ea' });
    const rate = validateRange(item.rate, { label: 'Unit rate', ...LIMITS.unitRate });
    const waste = validateRange(item.waste, { label: 'Waste', ...LIMITS.wastePct });
    if (!item.description.trim()) errors.push({ fieldId: `custom:${item.id}:description`, message: 'A description is required.' });
    if (!qty.ok) errors.push({ fieldId: `custom:${item.id}:quantity`, message: qty.error });
    if (!rate.ok) errors.push({ fieldId: `custom:${item.id}:rate`, message: rate.error });
    if (!waste.ok) errors.push({ fieldId: `custom:${item.id}:waste`, message: waste.error });
    const base = qty.ok ? qty.value : 0;
    const wastePct = waste.ok ? waste.value : 0;
    const unitRate = rate.ok ? rate.value : 0;
    const discrete = item.unit === 'ea';
    const adjusted = adjustedQuantity(base, wastePct, discrete);
    lines.push({
      id: item.id,
      itemNo: `2.${index + 1}`,
      description: item.description || 'Custom item',
      category: 'custom',
      unit: item.unit,
      baseQuantity: base,
      wastePct,
      adjustedQuantity: adjusted,
      discrete,
      rateId: null,
      unitRate,
      fixedCharge: 0,
      ...lineCost(base, adjusted, unitRate, 0, decimals),
      formula: { name: 'Manually entered quantity', general: 'Quantity entered by the user', conversions: [], substitution: [] },
      assumptions: ['Manually entered quantity and rate; not derived from an engineering formula.'],
      pricingBasis: 'Manual rate',
      notes: item.notes,
      isCustom: true,
    });
  });

  const commercial = parseCommercial(ctx.commercial ?? scenario.commercial, errors);
  const valid = errors.length === 0 && commercial !== null;
  const totals = valid ? computeTotals(lines, commercial, decimals) : null;
  const metrics = totals ? buildMetrics(scenario, takeoff.figures, totals) : [];
  const warnings = [...takeoff.warnings];
  if (lines.length === 0) warnings.push({ id: 'empty', severity: 'info', message: 'No line items yet. Add a custom item to begin.' });
  return { lines, errors, warnings, totals, metrics, valid };
}

function perUnit(label: string, totals: EstimateTotals, denominator: number, per: QuantityUnit): Metric[] {
  if (!(denominator > 0)) return [];
  return [
    { label, value: totals.subtotal / denominator, kind: 'money', perUnit: per, taxNote: 'excl. tax' },
    { label, value: totals.total / denominator, kind: 'money', perUnit: per, taxNote: 'incl. tax' },
  ];
}

function buildMetrics(scenario: Scenario, f: Record<string, number>, totals: EstimateTotals): Metric[] {
  const v = (id: string) => parseNumber(scenario.inputs[id]).ok ? Number(scenario.inputs[id]) : 0;
  switch (scenario.presetId) {
    case 'podium':
      return [
        ...perUnit('Cost per m² of slab', totals, f.netArea, 'm2'),
        { label: 'Total concrete volume', value: f.vConcrete, kind: 'quantity', unit: 'm3' },
        { label: 'Total reinforcing steel', value: f.rebarTotal, kind: 'quantity', unit: 't' },
        { label: 'Concrete mass (delivery planning)', value: f.concreteMass, kind: 'quantity', unit: 't' },
        { label: 'Reinforcement volume fraction', value: f.steelFraction, kind: 'percent' },
      ];
    case 'roadway':
      return [
        ...perUnit('Cost per m² of roadway', totals, f.area, 'm2'),
        ...perUnit('Cost per linear metre of roadway', totals, v('roadLength'), 'm'),
        { label: 'Total excavation volume', value: f.vExc, kind: 'quantity', unit: 'm3' },
        { label: 'Total aggregate tonnage', value: f.mA + f.mB, kind: 'quantity', unit: 't' },
        { label: 'Total asphalt tonnage', value: f.mAsphalt, kind: 'quantity', unit: 't' },
      ];
    case 'storm':
      return [
        ...perUnit('Cost per linear metre of storm sewer', totals, f.L, 'm'),
        { label: 'Total excavation volume', value: f.vTrench, kind: 'quantity', unit: 'm3' },
        { label: 'Total bedding aggregate', value: f.mBedding, kind: 'quantity', unit: 't' },
      ];
    default:
      return [];
  }
}

/** Sums adjusted direct costs by category for the cost breakdown chart. */
export function categoryTotals(lines: CalculatedLine[]): { category: CostCategory; amount: number }[] {
  const map = new Map<CostCategory, number>();
  for (const line of lines) map.set(line.category, (map.get(line.category) ?? 0) + line.amount);
  return [...map.entries()].map(([category, amount]) => ({ category, amount: roundMoney(amount) })).filter((c) => c.amount !== 0);
}
