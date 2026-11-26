# SiteCost Optimizer methodology

The optimizer (`src/utils/optimization.ts`) is deterministic, rule-based and explainable. The same inputs, constraints and pricing snapshot always produce the same ranked results.

## Rules implemented (8)
| Level | Rule | Classification |
| --- | --- | --- |
| 1 | Exact duplicate custom line | Confirmed cost correction (user confirms) |
| 1 | Manual line overlapping a calculated item | Insufficient information (flag only) |
| 1 | Waste applied to discrete ("ea") items | Conditional efficiency |
| 1 | Line text suggesting double-counted OH&P | Insufficient information |
| 1 | Expired supplier quotation | Insufficient information |
| 2 | User-entered supplier offer, compared on total procurement cost including delivery | Specification-matched only when specification **and** scope are confirmed; rejected when the total is higher or the rate is locked |
| 3 | Waste allowance above SiteCost's reference value for that material | Conditional efficiency; rejected when the input is locked |
| 4–5 | Preset design alternative (slab, Granular B or RCP→HDPE), only when requested | Engineering review required; rejected when it breaks a lock or mandatory minimum |

SiteCost never invents suppliers, prices, delivery charges, maintenance costs or service lives. Package-rounding and delivery-trip calculations (`procurement.ts`) are implemented and tested, and are only meaningful with user-supplied data.

## Combined savings
Recommendations that modify the same parameter are mutually exclusive. The optimized scenario adds compatible opportunities tier by tier (corrections → procurement → conditional), skipping conflicts and recalculating the complete estimate (quantities, OH&P, contingency and tax) each time. Combined savings are therefore never a simple sum of individual savings. Engineering-review items are reported separately and excluded from totals.

## Sensitivity
Market rates (not supplier quotations) are varied by ± the user-selected uncertainty. A recommendation is flagged when its savings disappear in either case. These are deterministic sensitivities, not confidence intervals.

## Pareto filter
Among feasible candidates the objectives are project cost and verification burden (classification order). Unknown values are never compared. Results are the best identified within the evaluated set, not a guaranteed global optimum.

## Lifecycle cost
`LCC = initial + Σ PV(annual maintenance) + PV(replacements) − PV(residual value)`, with `PV = amount ÷ (1 + r)^year`, over a common analysis period. Example: $100,000 + $3,000/yr versus $115,000 + $1,000/yr at 4% over 25 years gives $146,866 versus $130,622.

## Budget target
`gap = estimate − target` and `remaining gap = optimized estimate − target`. When the remaining gap is positive SiteCost states that the budget cannot currently be achieved without changing requirements. It never cuts quantities, contingency, taxes or specifications to force a result.
