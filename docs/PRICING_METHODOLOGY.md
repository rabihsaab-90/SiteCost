# Pricing methodology

## Principles
- Accuracy, comparability, traceability and legitimacy of data come before coverage.
- Illustrative values are never upgraded to "verified" because a workflow ran.
- Index values describe price *movement*; they are never shown as dollar prices.

## Data tiers and what exists today
| Tier | Description | Status |
| --- | --- | --- |
| 1 | Direct supplier price lists | None integrated — no openly licensed, machine-readable Ontario supplier price lists were identified. |
| 2 | Public tender unit rates | The pipeline supports curated observations in `data-sources/observations/<CC>.json`; none have been curated yet. |
| 3 | Government price indexes | **Active:** Statistics Canada IPPI (monthly) and BCPI (quarterly, Toronto/Ontario); US BLS PPI (monthly). |
| 4 | Index-adjusted historical prices | Implemented and tested (`indexAdjust`); applied only to genuine historical observations — none yet. |
| 5 | Illustrative fallback | The 14 built-in Ontario rates, labelled "Illustrative estimating assumption — not market-verified." |

## Observation rules (`src/utils/pricing.ts`)
Each observation records source, URL, supplier/project id, region, currency, unit, price, pricing basis, observation and retrieval dates, and tax/delivery/installation inclusion. `validateObservation` rejects non-positive or non-finite prices, non-ISO currencies, unsupported units, invalid or future dates, non-https URLs, and any illustrative or private-quotation data.

Only observations with identical material, region, currency, unit, pricing basis and specification are pooled (`comparabilityKey`). Duplicates are removed. Observations from one supplier or project are collapsed to their median before percentiles, so several bidders on one contract cannot dominate a range.

## Market ranges
With at least 5 comparable observations from at least 3 independent sources: low = 25th percentile, typical = median, high = 75th percentile, using linear interpolation between closest ranks (Hyndman–Fan type 7, the same as Excel `PERCENTILE.INC`). Otherwise a *limited-data benchmark* (median) is shown with no range. Ranges are never manufactured by multiplying a single price.

Confidence (high / medium / low / unverified) considers independent source count, observation age and dispersion. Freshness is reported separately: recent ≤ 30 days, moderately recent 31–90, historical 91–365, stale > 365. Index staleness is judged against each series' publication frequency.

## Index adjustment
`adjusted = historical price × latest index ÷ historical index`. It is rejected for mismatched series, missing values or a zero denominator, and is labelled "Index-adjusted estimate — not a directly observed current price."

## Estimate locking
Each project stores a pricing snapshot (dataset version, date, applied rates, exchange rates). When a newer dataset is deployed the app shows *New market pricing available*. The review lists previous and updated rates, the dollar and percentage difference and the impact on the total. Manual rates, supplier quotations and locked rates are flagged and never applied unless explicitly selected. *Lock pricing* blocks all rate changes. Exports include the dataset version and snapshot date.

## Fallback order in the browser
1. Latest validated dataset deployed with the app (`public/data`).
2. The last copy cached in `localStorage`.
3. Built-in illustrative rates.

Observation dates are never reset when data is reused.

## Pipeline (`scripts/update-prices.ts`)
Countries update independently. A failed series keeps its previous data, a country that fails validation keeps its previous file, and files are rewritten only when content (ignoring timestamps) changes, so no empty commits are created. Requests use a 30-second timeout, three bounded retries with back-off and an identifying User-Agent; every response is validated as untrusted input.
