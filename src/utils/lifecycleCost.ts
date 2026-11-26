// Lifecycle cost and multi-objective helpers.
// Cash flows and the discount rate must use the same basis (both real or both nominal).

/** Present value = future amount / (1 + r)^year. */
export function presentValue(amount: number, ratePct: number, year: number): number {
  if (ratePct <= -100) throw new Error('Discount rate must be greater than −100%.');
  return amount / (1 + ratePct / 100) ** year;
}

export interface LifecycleAlternative {
  initialCost: number;
  annualMaintenance: number;
  /** Replacement events within the analysis period. */
  replacements: { year: number; cost: number }[];
  /** Residual value at the end of the analysis period. */
  residualValue: number;
}

export interface LifecycleResult {
  initialCost: number;
  pvMaintenance: number;
  pvReplacements: number;
  pvResidual: number;
  lifecycleCost: number;
}

/**
 * Lifecycle cost = initial + PV(maintenance) + PV(replacements) − PV(residual value).
 * Maintenance is an end-of-year annual cost for years 1…N.
 */
export function lifecycleCost(alt: LifecycleAlternative, years: number, discountRatePct: number): LifecycleResult {
  if (!Number.isInteger(years) || years < 1 || years > 200) throw new Error('Analysis period must be a whole number of years between 1 and 200.');
  if (!Number.isFinite(discountRatePct) || discountRatePct < 0 || discountRatePct > 50) throw new Error('Discount rate must be between 0% and 50%.');
  let pvMaintenance = 0;
  for (let year = 1; year <= years; year += 1) pvMaintenance += presentValue(alt.annualMaintenance, discountRatePct, year);
  const pvReplacements = alt.replacements
    .filter((r) => r.year >= 1 && r.year <= years)
    .reduce((sum, r) => sum + presentValue(r.cost, discountRatePct, r.year), 0);
  const pvResidual = presentValue(alt.residualValue, discountRatePct, years);
  return { initialCost: alt.initialCost, pvMaintenance, pvReplacements, pvResidual, lifecycleCost: alt.initialCost + pvMaintenance + pvReplacements - pvResidual };
}

/**
 * Pareto filter for minimisation objectives. A candidate is dominated when another is at
 * least as good on every objective and strictly better on one. Unknown values (null) are
 * not compared — those candidates are kept and flagged, never treated as measured.
 */
export function paretoFront<T extends { id: string; objectives: (number | null)[] }>(candidates: T[]): { item: T; dominated: boolean; incomparable: boolean }[] {
  return candidates.map((candidate) => {
    const incomparable = candidate.objectives.some((value) => value === null);
    if (incomparable) return { item: candidate, dominated: false, incomparable: true };
    const dominated = candidates.some((other) => {
      if (other.id === candidate.id || other.objectives.some((value) => value === null)) return false;
      let strictlyBetter = false;
      for (let i = 0; i < candidate.objectives.length; i += 1) {
        const a = other.objectives[i] as number;
        const b = candidate.objectives[i] as number;
        if (a > b) return false;
        if (a < b) strictlyBetter = true;
      }
      return strictlyBetter;
    });
    return { item: candidate, dominated, incomparable: false };
  });
}
