import type { InputUnit, MeasurementSystem, QuantityUnit } from '../types.ts';

// Exact or standard conversion factors (SI value × factor = US customary value).
export const FT_PER_M = 1 / 0.3048; // international foot, exact definition
export const IN_PER_MM = 1 / 25.4;
export const FT2_PER_M2 = FT_PER_M ** 2;
export const YD3_PER_M3 = 1 / 0.764554857984; // exact cubic yard
export const LB_PER_KG = 1 / 0.45359237; // exact pound
export const SHORT_TON_PER_T = 1000 / 907.18474; // US short ton = 2000 lb
export const LONG_TON_PER_T = 1000 / 1016.0469088; // imperial long ton = 2240 lb (reference only)
export const LB_FT3_PER_T_M3 = (1000 * LB_PER_KG) / FT_PER_M ** 3;
export const LB_YD3_PER_KG_M3 = LB_PER_KG / YD3_PER_M3;
export const PSI_PER_MPA = 145.03773773;

interface DisplayUnit {
  unit: string;
  factor: number;
}

const IMPERIAL: Partial<Record<InputUnit | QuantityUnit, DisplayUnit>> = {
  m: { unit: 'ft', factor: FT_PER_M },
  mm: { unit: 'in', factor: IN_PER_MM },
  m2: { unit: 'ft2', factor: FT2_PER_M2 },
  m3: { unit: 'yd3', factor: YD3_PER_M3 },
  kg: { unit: 'lb', factor: LB_PER_KG },
  t: { unit: 'ton', factor: SHORT_TON_PER_T },
  't/m3': { unit: 'lb/ft3', factor: LB_FT3_PER_T_M3 },
  'kg/m3': { unit: 'lb/yd3', factor: LB_YD3_PER_KG_M3 },
};

/** Display unit and factor for a canonical SI unit. Metric display is the identity. */
export function displayUnit(unit: InputUnit | QuantityUnit, system: MeasurementSystem): DisplayUnit {
  if (system === 'imperial') return IMPERIAL[unit] ?? { unit, factor: 1 };
  return { unit, factor: 1 };
}

export function toDisplay(valueSi: number, unit: InputUnit | QuantityUnit, system: MeasurementSystem): number {
  return valueSi * displayUnit(unit, system).factor;
}

export function fromDisplay(valueDisplay: number, unit: InputUnit | QuantityUnit, system: MeasurementSystem): number {
  return valueDisplay / displayUnit(unit, system).factor;
}

/** A rate per SI unit expressed per display unit (e.g. $/m³ → $/yd³). Cost is preserved. */
export function rateToDisplay(ratePerSi: number, unit: QuantityUnit, system: MeasurementSystem): number {
  return ratePerSi / displayUnit(unit, system).factor;
}

export function rateFromDisplay(ratePerDisplay: number, unit: QuantityUnit, system: MeasurementSystem): number {
  return ratePerDisplay * displayUnit(unit, system).factor;
}

export const mmToM = (mm: number): number => mm / 1000;
export const kgToT = (kg: number): number => kg / 1000;
