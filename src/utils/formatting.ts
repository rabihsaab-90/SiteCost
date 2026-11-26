import type { InputUnit, QuantityUnit } from '../types.ts';

const currencyDigitsCache = new Map<string, number>();

/** Number of minor-unit decimals for an ISO 4217 currency (JPY → 0, CAD → 2, KWD → 3). */
export function currencyDecimals(currency: string): number {
  const cached = currencyDigitsCache.get(currency);
  if (cached !== undefined) return cached;
  let digits: number;
  try {
    digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    digits = 2;
  }
  currencyDigitsCache.set(currency, digits);
  return digits;
}

/**
 * Monetary rounding policy: round half away from zero to the currency's minor unit.
 * A small epsilon corrects binary floating-point artefacts (e.g. 1.005 → 1.01).
 */
export function roundMoney(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  const scaled = Math.abs(value) * factor;
  const rounded = Math.round(scaled + 1e-9 * Math.max(1, scaled)) / factor;
  return Math.sign(value) * rounded;
}

export function formatMoney(value: number, currency: string, locale = 'en-CA'): string {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'symbol' }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

export function formatNumber(value: number, maxDecimals = 2, minDecimals = 0, locale = 'en-CA'): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(locale, { maximumFractionDigits: maxDecimals, minimumFractionDigits: minDecimals }).format(value);
}

export function formatPercent(value: number, decimals = 1): string {
  return `${formatNumber(value, decimals, decimals)}%`;
}

const UNIT_LABELS: Record<string, string> = {
  m: 'm',
  m2: 'm²',
  m3: 'm³',
  mm: 'mm',
  kg: 'kg',
  t: 't',
  ea: 'ea',
  '%': '%',
  't/m3': 't/m³',
  'kg/m3': 'kg/m³',
  'H:V': 'H:V',
  ft: 'ft',
  ft2: 'ft²',
  yd3: 'yd³',
  in: 'in',
  lb: 'lb',
  ton: 'US ton',
  'lb/ft3': 'lb/ft³',
  'lb/yd3': 'lb/yd³',
};

export function unitLabel(unit: QuantityUnit | InputUnit | string): string {
  return UNIT_LABELS[unit] ?? unit;
}

/** Quantity display precision by unit. */
export function quantityDecimals(unit: string): number {
  if (unit === 'ea') return 0;
  if (unit === 't' || unit === 'ton') return 3;
  return 2;
}

export function todayIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
}

/** Short, stable id generator for line items and history entries. */
export function makeId(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}
