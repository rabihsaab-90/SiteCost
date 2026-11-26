import type { EngineeringInput } from '../types.ts';

export type ParseResult = { ok: true; value: number } | { ok: false; error: string };

/** Largest magnitude accepted for any numeric input, keeping products well within double precision. */
export const SAFE_LIMIT = 1e12;

/**
 * Parses a raw text field into a finite number.
 * Empty or non-numeric text is an error — invalid input is never silently turned into zero.
 */
export function parseNumber(raw: string | undefined): ParseResult {
  const text = (raw ?? '').trim().replace(/,/g, '');
  if (text === '') return { ok: false, error: 'This value is required.' };
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text)) return { ok: false, error: 'Enter a number.' };
  const value = Number(text);
  if (!Number.isFinite(value)) return { ok: false, error: 'Enter a finite number.' };
  if (Math.abs(value) > SAFE_LIMIT) return { ok: false, error: 'This value is too large.' };
  return { ok: true, value };
}

/** Validates a raw value against an input definition's documented limits. */
export function validateInput(def: EngineeringInput, raw: string | undefined): ParseResult {
  const parsed = parseNumber(raw);
  if (!parsed.ok) return parsed;
  const { value } = parsed;
  if (value < 0 && def.min >= 0) return { ok: false, error: `${def.label} cannot be negative.` };
  if (def.minExclusive && value <= def.min) return { ok: false, error: `${def.label} must be greater than ${def.min}.` };
  if (value < def.min) return { ok: false, error: `${def.label} must be at least ${def.min}.` };
  if (value > def.max) return { ok: false, error: `${def.label} must not exceed ${def.max}.` };
  if (def.integer && !Number.isInteger(value)) return { ok: false, error: `${def.label} must be a whole number.` };
  return { ok: true, value };
}

export interface RangeRule {
  label: string;
  min?: number;
  max?: number;
  integer?: boolean;
  minExclusive?: boolean;
}

/** Generic range validation for rates, percentages and custom quantities. */
export function validateRange(raw: string | undefined, rule: RangeRule): ParseResult {
  const parsed = parseNumber(raw);
  if (!parsed.ok) return parsed;
  const { value } = parsed;
  if (rule.min !== undefined) {
    if (rule.minExclusive ? value <= rule.min : value < rule.min) {
      return { ok: false, error: rule.min === 0 && !rule.minExclusive ? `${rule.label} cannot be negative.` : `${rule.label} must be greater than ${rule.min}.` };
    }
  }
  if (rule.max !== undefined && value > rule.max) return { ok: false, error: `${rule.label} must not exceed ${rule.max}.` };
  if (rule.integer && !Number.isInteger(value)) return { ok: false, error: `${rule.label} must be a whole number.` };
  return { ok: true, value };
}

// Documented limits for commercial and pricing fields.
export const LIMITS = {
  wastePct: { min: 0, max: 100 },
  taxPct: { min: 0, max: 100 },
  ohpPct: { min: 0, max: 100 },
  contingencyPct: { min: 0, max: 100 },
  unitRate: { min: 0, max: 1e9 },
  quantity: { min: 0, max: 1e10 },
};

/** Ensures a computed engineering value is finite and within safe limits. */
export function isSafeNumber(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= SAFE_LIMIT * 1e3;
}
