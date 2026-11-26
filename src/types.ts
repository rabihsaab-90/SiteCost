// Shared TypeScript types for SiteCost.
// All engineering values are stored in canonical SI units (m, m², m³, kg, t).

export type PresetId = 'podium' | 'roadway' | 'storm' | 'custom';

/** Units a priced quantity line can be measured in. */
export type QuantityUnit = 'm' | 'm2' | 'm3' | 'kg' | 't' | 'ea';

/** Units an engineering input can be entered in (SI, canonical). */
export type InputUnit = QuantityUnit | 'mm' | '%' | 't/m3' | 'kg/m3' | 'H:V';

export type MeasurementSystem = 'metric' | 'imperial';

export type CostCategory =
  | 'concrete'
  | 'reinforcing'
  | 'formwork'
  | 'excavation'
  | 'granular'
  | 'asphalt'
  | 'pipework'
  | 'manholes'
  | 'backfill'
  | 'fill'
  | 'custom';

export type InputGroup = 'geometry' | 'materials' | 'waste' | 'deductions';

export interface EngineeringInput {
  id: string;
  label: string;
  unit: InputUnit;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  /** When true the value must be strictly greater than `min`. */
  minExclusive?: boolean;
  integer?: boolean;
  group: InputGroup;
  description?: string;
}

export interface ScenarioOptions {
  pipeMaterial: 'rcp' | 'hdpe';
  trenchModel: 'rectangular' | 'sloped';
  includeFill: boolean;
  deductColumnHeads: boolean;
}

export type PricingBasis =
  | 'material-only'
  | 'material-delivered'
  | 'labour-only'
  | 'equipment-only'
  | 'supply-and-install'
  | 'tender-unit-rate'
  | 'engineers-estimate'
  | 'index-adjusted'
  | 'illustrative'
  | 'user-quotation'
  | 'fx-converted';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'unverified';

export type RateSource = 'dataset' | 'manual' | 'quote' | 'fx-converted' | 'missing';

export interface SupplierQuote {
  supplier: string;
  specification: string;
  unitPrice: string;
  quoteDate: string;
  expiryDate: string;
  minimumOrder: string;
  deliveryCharge: string;
  installationCharge: string;
  taxTreatment: 'excluded' | 'included' | 'unknown';
  reference: string;
  notes: string;
}

export interface RateEntry {
  /** Raw text so users can clear the field while editing. */
  value: string;
  source: RateSource;
  locked: boolean;
  quote?: SupplierQuote;
  /** Explanation when a rate was converted or carried from another market. */
  note?: string;
}

export interface CustomItem {
  id: string;
  description: string;
  unit: QuantityUnit;
  quantity: string;
  rate: string;
  waste: string;
  notes: string;
}

export interface TaxComponent {
  id: string;
  name: string;
  rate: string;
  /** Compound taxes are charged on the subtotal plus earlier taxes. */
  compound: boolean;
}

export interface TaxSettings {
  profileId: string;
  jurisdiction: string;
  enabled: boolean;
  components: TaxComponent[];
  /** User has confirmed the tax treatment applies to this project. */
  confirmed: boolean;
  applyToContingency: boolean;
  sourceUrl?: string;
}

export interface CommercialSettings {
  ohpPct: string;
  contingencyPct: string;
  tax: TaxSettings;
}

export interface MarketConfig {
  country: string;
  region: string;
  city: string;
  currency: string;
}

export type PricingStrategy = 'low' | 'typical' | 'high';

export interface Scenario {
  name: string;
  description: string;
  presetId: PresetId;
  market: MarketConfig;
  inputs: Record<string, string>;
  options: ScenarioOptions;
  rates: Record<string, RateEntry>;
  customItems: CustomItem[];
  commercial: CommercialSettings;
  pricingStrategy: PricingStrategy;
}

export interface FormulaTrace {
  name: string;
  general: string;
  conversions: string[];
  substitution: string[];
}

export interface CalculatedLine {
  id: string;
  itemNo: string;
  description: string;
  category: CostCategory;
  unit: QuantityUnit;
  baseQuantity: number;
  wastePct: number;
  adjustedQuantity: number;
  discrete: boolean;
  rateId: string | null;
  unitRate: number;
  fixedCharge: number;
  baseCost: number;
  wasteCost: number;
  amount: number;
  formula: FormulaTrace;
  assumptions: string[];
  pricingBasis: string;
  notes: string;
  isCustom: boolean;
}

export interface FieldError {
  fieldId: string;
  message: string;
}

export interface EngineeringWarning {
  id: string;
  message: string;
  severity: 'info' | 'warning';
}

export interface TaxLine {
  name: string;
  rate: number;
  amount: number;
}

export interface EstimateTotals {
  baseDirect: number;
  waste: number;
  adjustedDirect: number;
  ohp: number;
  tender: number;
  contingency: number;
  subtotal: number;
  taxes: TaxLine[];
  taxTotal: number;
  total: number;
}

export interface Metric {
  label: string;
  value: number;
  kind: 'quantity' | 'money' | 'percent';
  /** SI unit for quantity metrics. */
  unit?: QuantityUnit;
  /** SI unit for money-per-unit metrics, e.g. cost per m². */
  perUnit?: QuantityUnit;
  taxNote?: 'excl. tax' | 'incl. tax';
}

export interface ScenarioResult {
  lines: CalculatedLine[];
  errors: FieldError[];
  warnings: EngineeringWarning[];
  totals: EstimateTotals | null;
  metrics: Metric[];
  valid: boolean;
}

// ---------- Market pricing ----------

export interface PriceObservation {
  id: string;
  materialId: string;
  description: string;
  specification?: string;
  sourceName: string;
  sourceUrl: string;
  sourceReference?: string;
  supplierOrProjectId: string;
  region: string;
  currency: string;
  unit: string;
  unitPrice: number;
  pricingBasis: PricingBasis;
  observationDate: string;
  retrievedAt: string;
  taxIncluded: boolean | null;
  deliveryIncluded: boolean | null;
  installationIncluded: boolean | null;
  licence?: string;
  notes?: string;
}

export interface MarketRate {
  materialId: string;
  description: string;
  region: string;
  currency: string;
  unit: string;
  pricingBasis: PricingBasis;
  low: number | null;
  typical: number;
  high: number | null;
  observationCount: number;
  independentSourceCount: number;
  confidence: ConfidenceLevel;
  latestObservationDate: string | null;
  lastCheckedAt: string;
  sources: PriceObservation[];
  methodology: string;
  isIndexAdjusted: boolean;
  isIllustrative: boolean;
  scope: string;
}

export interface IndexPoint {
  period: string;
  value: number;
}

export interface IndexSeries {
  id: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  geography: string;
  frequency: 'monthly' | 'quarterly';
  basisNote: string;
  licence: string;
  relevantMaterials: string[];
  points: IndexPoint[];
  retrievedAt: string;
}

export interface CountryDataset {
  country: string;
  version: string;
  generatedAt: string;
  currency: string;
  rates: MarketRate[];
  indexes: IndexSeries[];
  notes: string[];
}

export type SourceStatus =
  | 'active'
  | 'historical-only'
  | 'temporarily-unavailable'
  | 'requires-manual-review'
  | 'unsupported'
  | 'disabled';

export interface SourceRegistryEntry {
  id: string;
  organization: string;
  country: string;
  coverage: string;
  url: string;
  accessMethod: string;
  categories: string[];
  dataType: 'price-index' | 'exchange-rate' | 'unit-price';
  frequency: string;
  licence: string;
  status: SourceStatus;
  lastAttempted: string | null;
  lastSuccessful: string | null;
  message?: string;
}

export type CoverageClass = 'verified' | 'partial' | 'index-supported' | 'manual';

export interface ManifestCountry {
  file: string;
  coverage: CoverageClass;
  verifiedObservationCount: number;
  illustrativeRateCount: number;
  indexSeriesCount: number;
  latestObservationDate: string | null;
  latestIndexPeriod: string | null;
}

export interface MarketManifest {
  schemaVersion: number;
  datasetVersion: string;
  generatedAt: string;
  lastAttemptedAt: string;
  lastSuccessfulAt: string;
  countries: Record<string, ManifestCountry>;
  sources: SourceRegistryEntry[];
}

export interface ExchangeRates {
  /** Units of CAD per one unit of the listed currency (Bank of Canada convention). */
  base: 'CAD';
  date: string;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: string;
  rates: Record<string, number>;
}

export interface PricingSnapshot {
  datasetVersion: string;
  snapshotDate: string;
  country: string;
  rates: Record<string, { value: number; basis: PricingBasis; label: string }>;
  fx: { date: string; source: string; rates: Record<string, number> } | null;
}

// ---------- Optimizer ----------

export type OptimizationMode = 'procurement' | 'balanced' | 'lifecycle' | 'budget';

export type OptimizationPriority =
  | 'initial-cost'
  | 'lifecycle-cost'
  | 'lowest-waste'
  | 'lowest-risk';

export type OptimizationStatus =
  | 'confirmed-cost-correction'
  | 'specification-matched-procurement'
  | 'conditional-efficiency'
  | 'engineering-review-required'
  | 'insufficient-information'
  | 'rejected';

/** A set of changes applied to a copy of the scenario. */
export interface ScenarioPatch {
  inputs?: Record<string, string>;
  rates?: Record<string, string>;
  options?: Partial<ScenarioOptions>;
  removeCustomIds?: string[];
  customRates?: Record<string, string>;
  customWaste?: Record<string, string>;
  quotes?: Record<string, SupplierQuote>;
}

export interface OptimizationRecommendation {
  id: string;
  title: string;
  description: string;
  category: 'cost-correction' | 'procurement' | 'waste' | 'logistics' | 'design';
  level: 1 | 2 | 3 | 4 | 5;
  affectedLineItemIds: string[];
  baselineCost: number;
  alternativeCost: number;
  estimatedSavings: number;
  savingsPercentage: number | null;
  lifecycleSavings?: number;
  status: OptimizationStatus;
  preservedConstraints: string[];
  affectedConstraints: string[];
  missingVerification: string[];
  disadvantages: string[];
  assumptions: string[];
  sourceReferences: string[];
  calculation: string[];
  dependencies: string[];
  conflictingRecommendationIds: string[];
  pricingSnapshotVersion: string;
  region: string;
  currency: string;
  requiresUserConfirmation: boolean;
  requiresEngineeringReview: boolean;
  patch: ScenarioPatch;
  /** Keys this recommendation modifies, used to detect conflicts. */
  touches: string[];
  robustUnderSensitivity: boolean | null;
  sensitivityRange: [number, number] | null;
  paretoEfficient: boolean;
}

export interface InputConstraint {
  locked: boolean;
  /** Optional mandatory minimum in SI units. */
  min: string;
}

export interface ProjectConstraints {
  inputs: Record<string, InputConstraint>;
  lockPipeMaterial: boolean;
  lockedRates: string[];
}

export interface SupplierOffer {
  id: string;
  rateId: string;
  supplier: string;
  unitPrice: string;
  deliveryCharge: string;
  specificationMatched: boolean;
  scopeMatched: boolean;
  quoteExpiry: string;
  notes: string;
}

export interface LifecycleOption {
  label: string;
  initialCost: string;
  annualMaintenance: string;
  replacementYear: string;
  replacementCost: string;
  residualValue: string;
}

export interface LifecycleInputs {
  analysisYears: string;
  discountRatePct: string;
  a: LifecycleOption;
  b: LifecycleOption;
}

export interface OptimizationSettings {
  mode: OptimizationMode;
  priority: OptimizationPriority;
  budgetTarget: string;
  includeDesignAlternatives: boolean;
  uncertaintyPct: string;
}

export interface OptimizationHistoryEntry {
  id: string;
  date: string;
  mode: OptimizationMode;
  datasetVersion: string;
  acceptedTitles: string[];
  outstandingReviews: string[];
  totalBefore: number;
  totalAfter: number;
  scenarioBefore: Scenario;
}

export interface OptimizationState {
  settings: OptimizationSettings;
  offers: SupplierOffer[];
  lifecycle: LifecycleInputs;
  dismissed: string[];
  savedForReview: string[];
  history: OptimizationHistoryEntry[];
}

export interface ValueEngineeringState {
  enabled: boolean;
  mode: 'design' | 'market';
  commercialLinked: boolean;
}

export interface Project {
  id: string;
  name: string;
  location: string;
  notes: string;
  standardReference: string;
  createdAt: string;
  modifiedAt: string;
  units: MeasurementSystem;
  scenarioA: Scenario;
  scenarioB: Scenario | null;
  ve: ValueEngineeringState;
  drafts: Partial<Record<PresetId, Scenario>>;
  pricing: PricingSnapshot;
  pricingLocked: boolean;
  constraints: ProjectConstraints;
  optimization: OptimizationState;
}
