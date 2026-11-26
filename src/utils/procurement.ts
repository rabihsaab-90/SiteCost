// Procurement and logistics arithmetic used by SiteCost Optimizer.
// Every input here must come from the user or a traceable source — nothing is assumed.

export interface ProcurementCostInput {
  quantity: number;
  unitPrice: number;
  deliveryCharge?: number;
  handlingCharge?: number;
  surcharges?: number;
  nonRecoverableTaxes?: number;
  otherCharges?: number;
}

/** Total procurement cost = material + delivery + handling + surcharges + non-recoverable taxes + other documented costs. */
export function totalProcurementCost(input: ProcurementCostInput): number {
  const parts = [input.deliveryCharge, input.handlingCharge, input.surcharges, input.nonRecoverableTaxes, input.otherCharges];
  if (!(input.quantity >= 0) || !(input.unitPrice >= 0)) throw new Error('Quantity and unit price must be non-negative.');
  return input.quantity * input.unitPrice + parts.reduce<number>((sum, part) => sum + (part ?? 0), 0);
}

export interface PackagedPurchase {
  requiredQuantity: number;
  packageCount: number;
  purchasedQuantity: number;
  excess: number;
}

/**
 * Required purchase = engineering quantity × (1 + waste); packages = ceiling(required / package size).
 * Never orders less than the required quantity.
 */
export function packagedPurchase(engineeringQuantity: number, wastePct: number, packageSize: number, minimumOrder = 0): PackagedPurchase {
  if (!(packageSize > 0)) throw new Error('Package size must be positive.');
  const requiredQuantity = engineeringQuantity * (1 + wastePct / 100);
  const ordered = Math.max(requiredQuantity, minimumOrder);
  const packageCount = Math.ceil(ordered / packageSize - 1e-9);
  const purchasedQuantity = packageCount * packageSize;
  return { requiredQuantity, packageCount, purchasedQuantity, excess: purchasedQuantity - requiredQuantity };
}

/** Delivery trips = ceiling(quantity / legal vehicle capacity). */
export function deliveryTrips(quantity: number, vehicleCapacity: number): number {
  if (!(vehicleCapacity > 0)) throw new Error('Vehicle capacity must be positive.');
  return Math.ceil(quantity / vehicleCapacity - 1e-9);
}

export function tripTransportCost(quantity: number, vehicleCapacity: number, costPerTrip: number): number {
  return deliveryTrips(quantity, vehicleCapacity) * costPerTrip;
}

export function distanceTransportCost(chargeableDistance: number, ratePerDistance: number, fixedCharges = 0, surcharges = 0): number {
  return chargeableDistance * ratePerDistance + fixedCharges + surcharges;
}

export interface SupplierComparisonOption {
  id: string;
  supplier: string;
  quantity: number;
  unitPrice: number;
  deliveryCharge: number;
  specificationMatched: boolean;
  scopeMatched: boolean;
}

/** Ranks suppliers by comparable total procurement cost (stable for ties), not by advertised unit price. */
export function rankSuppliers(options: SupplierComparisonOption[]): (SupplierComparisonOption & { total: number })[] {
  return options
    .map((option, index) => ({ ...option, index, total: totalProcurementCost({ quantity: option.quantity, unitPrice: option.unitPrice, deliveryCharge: option.deliveryCharge }) }))
    .sort((a, b) => a.total - b.total || a.index - b.index)
    .map((option) => {
      const { index, ...rest } = option;
      void index;
      return rest;
    });
}
