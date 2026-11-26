<p align="center">
  <img src="public/logo.svg" alt="SiteCost" width="240" />
</p>

<h1 align="center">SiteCost — Civil Engineering Quantity Takeoff &amp; Unit-Rate Cost Estimator</h1>

<p align="center"><em>From engineering dimensions to confident cost estimates.</em></p>

SiteCost is an open-source, client-side web application that turns civil engineering dimensions into transparent quantity takeoffs, unit-rate cost estimates, value engineering comparisons and printable reports. Every calculation runs in your browser — no accounts, servers, API keys or tracking.

**Live demo:** https://rabihsaab-90.github.io/SiteCost/ · **Repository:** https://github.com/rabihsaab-90/SiteCost

![SiteCost desktop workspace showing the municipal roadway preset](docs/screenshots/desktop-roadway.jpg)

## Features

- **Three engineering presets plus custom estimates** — structural concrete podium, municipal roadway reconstruction, subdivision storm servicing, and a fully manual Custom Estimate. Custom line items can be added to any preset.
- **Transparent calculations** — every calculated line has a *Show calculation* drawer with the general formula, unit conversions, substitution of your inputs, waste adjustment, billable quantity and extended cost, produced by the same engine that prices the estimate.
- **Editable everything** — dimensions, densities, reinforcement ratios, waste allowances, unit rates, OH&P, contingency and multi-component taxes.
- **Live bid summary and cost breakdown** — direct cost, waste, OH&P, tender amount, contingency, tax and total budget, with tax-labelled cost-per-unit metrics.
- **Responsive SVG schematics** — pavement layers, slab and columns, and the storm trench cross-section update with your inputs.
- **Value Engineering — Design vs. Cost** — independent Scenario A/B (deep copies), one-click examples (slab 250→225 mm, Granular B 300→250 mm, RCP→HDPE), line-item differences, savings vs cost increase, swap, restore and promote-with-confirmation. A *market comparison* mode compares identical quantities across countries with an exchange-rate snapshot.
- **SiteCost Optimizer** — a deterministic, explainable rule engine (procurement, balanced, lifecycle and budget-target modes) with mandatory constraints, locked parameters, supplier-offer comparison, waste review, engineering-review-only design alternatives, conflict detection, full-recalculation combined savings, sensitivity checks, Pareto filtering, lifecycle cost analysis, budget gap analysis and undoable history.
- **Market pricing intelligence** — a weekly GitHub Actions pipeline retrieves official price indexes (Statistics Canada, US BLS) and exchange rates (Bank of Canada, ECB cross-check) into static JSON. Estimates are locked to a pricing snapshot and never change silently.
- **Global localization** — any ISO 3166 country, ISO 4217 currencies with correct minor units, metric or US customary display (calculations stay in SI), jurisdiction-aware but always-editable tax profiles.
- **Exports** — Excel-safe CSV (UTF-8 BOM, escaping, formula-injection protection) for the schedule, comparison and optimization report, plus a print/PDF report for Letter or A4.
- **Local persistence** — automatic, versioned `localStorage` saving with safe recovery from corrupt, outdated or unavailable storage.

| Value engineering | Formula drawer | Print report |
| --- | --- | --- |
| ![Value engineering comparison](docs/screenshots/value-engineering.jpg) | ![Formula drawer](docs/screenshots/formula-drawer.jpg) | ![Print report](docs/screenshots/print-report.jpg) |

Screenshots are genuine captures of the running application.

## Engineering calculation methodology

All inputs are converted to canonical SI units before calculation (mm ÷ 1000 = m, kg ÷ 1000 = t). Full precision is kept internally; only the display is rounded.

**Structural podium**

```
V_slab      = (slab area − openings) × slab thickness
V_columns   = count × width × depth × clear height
Rebar       = V_slab × ratio_slab / 1000 + V_columns × ratio_columns / 1000   (t)
A_soffit    = slab area − openings (− column heads, optional)
A_edge      = perimeter × slab thickness
A_columns   = count × 2 × (width + depth) × clear height
```

**Municipal roadway**

```
A_road = length × width;   V_excavation = A_road × depth
M_layer = A_road × thickness × compacted density   (Granular A, Granular B, HMA base, HMA surface)
D_remaining = excavation depth − total pavement thickness   (warned; optional fill line)
```

**Storm servicing**

```
V_trench   = L × W × H                    or   (W + W_top)/2 × H × L,  W_top = W + 2 × slope × H
V_bedding  = L × W × bedding thickness;   M_bedding = V_bedding × density
V_pipe     = π × (OD / 2)² × installed pipe length     (outside diameter, not nominal)
V_backfill = V_trench − V_bedding − V_pipe            (must remain positive)
```

**Waste, commercial markups and rounding**

```
Adjusted quantity = base × (1 + waste %)   — discrete items rounded up; waste never applied to excavation
Line cost         = round(adjusted quantity × unit rate) — rounded half away from zero to the currency's minor unit
OH&P              = adjusted direct cost × OH&P %
Contingency       = (adjusted direct cost + OH&P) × contingency %
Tax               = subtotal × tax % (per component; compound components optional; contingency inclusion optional)
Total             = subtotal + tax
```

This is a transparent planning convention, not a mandatory tendering standard. The tender amount before contingency is shown separately from the contingency-inclusive planning budget.

### Example takeoff (default roadway)

| Item | Quantity | Rate (CAD) | Amount |
| --- | ---: | ---: | ---: |
| Roadway excavation (1,875 m² × 0.65 m) | 1,218.75 m³ | 45.00 | 54,843.75 |
| Granular B (562.5 m³ × 2.10 t/m³ × 1.05) | 1,240.313 t | 35.00 | 43,410.94 |
| Granular A (281.25 m³ × 2.20 t/m³ × 1.05) | 649.688 t | 42.00 | 27,286.88 |
| HMA base course (270 t × 1.03) | 278.100 t | 160.00 | 44,496.00 |
| HMA surface course (180 t × 1.03) | 185.400 t | 160.00 | 29,664.00 |
| **Adjusted direct cost** | | | **199,701.57** |
| OH&P 15% → contingency 10% → HST 13% | | | **285,463.41** |

### Value engineering demonstration

Storm servicing, RCP → HDPE (illustrative rates): pipe cost falls by $10,000, but the smaller assumed HDPE outside diameter (530 mm vs 550 mm) slightly increases backfill (+$135.71), so adjusted direct cost falls by $9,864.29 and the total budget by $14,100.51 (7.1%). SiteCost labels this *Potential cost savings — engineering verification required*; the substitution needs hydraulic, structural, durability and municipal specification review.

## Pricing methodology

- Built-in unit rates are **illustrative Ontario estimating assumptions — not market-verified**. They are labelled on every line, in exports and in the print report.
- Official **price indexes** (Statistics Canada IPPI and BCPI; US BLS PPI) are retrieved weekly and shown as price-movement context. Index values are never presented as dollar prices and are not applied to illustrative rates.
- Market ranges (low = P25, typical = median, high = P75) are only published when at least **5 comparable observations from 3 independent sources** exist. No such range exists yet; the pipeline is ready for curated, source-backed observations in `data-sources/observations/`.

Details: [docs/PRICING_METHODOLOGY.md](docs/PRICING_METHODOLOGY.md) · [docs/GLOBAL_MARKET_COVERAGE.md](docs/GLOBAL_MARKET_COVERAGE.md) · [docs/OPTIMIZATION_METHODOLOGY.md](docs/OPTIMIZATION_METHODOLOGY.md) · [docs/ADDING_A_COUNTRY.md](docs/ADDING_A_COUNTRY.md)

## Technology stack

React 19, TypeScript (strict), Vite, Tailwind CSS 4, Lucide icons, Vitest + React Testing Library, locally bundled Inter and JetBrains Mono (with system fallbacks). Charts and schematics are lightweight hand-written SVG/HTML — no charting dependency. The data pipeline is TypeScript run directly by Node.js (≥ 22.18) with native type stripping; it reuses the app's own pricing functions.

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # type-check and production build to dist/
npm run preview      # serve the production build
npm run test         # unit and component tests (Vitest)
npm run lint         # ESLint
npm run typecheck    # TypeScript project check
npm run prices:update    # optional: refresh public pricing data (needs internet)
npm run prices:validate  # validate the published pricing files
```

Ordinary users never need to run the pricing pipeline; the latest validated data is committed under `public/data/`.

## Repository structure

```
.github/workflows/   deploy.yml (checks + GitHub Pages) · update-prices.yml (weekly data refresh)
data-sources/        curated price observations (reviewed JSON, empty until sourced)
docs/                methodology documents and screenshots
public/              logo, favicon, data/ (manifest, country datasets, exchange rates)
scripts/             update-prices.ts · validate-prices.ts · sources/ (canada, united_states, europe) · lib/
src/
  components/        UI (Header, PresetSelector, ProjectInputs, QuantityTable, BidSummary, MarketPanel,
                     MarketPricing, CommercialSettings, Schematic, ValueEngineering, Optimizer, PrintReport, ui)
  data/              presets, unit rates, engineering constants, countries and tax profiles
  hooks/             useProject (state + autosave), useMarketData (static data + fallbacks)
  utils/             calculations, validation, comparison, pricing, optimization, procurement,
                     lifecycleCost, localization, unitConversion, exportCsv, storage, formatting
  tests/             Vitest suites
```

## Testing

`npm run test` runs 124 tests in 8 files covering all 16 specified calculation checks, the 7 optimizer verification cases, validation edge cases, unit conversion, currency minor units, pricing statistics, index adjustment, geographic fallback, estimate locking, CSV escaping and injection protection, storage recovery, and app-level behaviour (incomplete estimates block export, preset drafts, scenario independence, imperial display). Expected values are hand-calculated, not derived from the implementation.

## Deployment

**GitHub Pages:** push to `main`, then in *Settings → Pages* set *Source* to *GitHub Actions*. `deploy.yml` runs lint, type-check, tests and data validation, then builds with `BASE_PATH=/<repository-name>/` so assets resolve under the repository subdirectory.

**Vercel:** import the repository; `vercel.json` sets the Vite build (`npm run build`, output `dist`). No environment variables are required.

**Weekly pricing data:** `update-prices.yml` runs Mondays at 08:00 Toronto time (both EST/EDT UTC slots are scheduled and a guard skips the wrong one) or manually. It validates data and tests before committing, commits only when data meaningfully changed, and then calls the deploy workflow directly (commits made with `GITHUB_TOKEN` do not trigger push workflows). Enable *Read and write permissions* for workflows in *Settings → Actions*.

## Engineering assumptions and limitations

SiteCost does not perform structural, pavement, hydraulic, geotechnical or trench-safety design, and does not verify building-code or municipal-specification compliance. Densities, reinforcement ratios, waste allowances, pipe outside diameters and unit rates are editable preliminary assumptions. Formwork is a simplified gross contact area; excavation is measured in place without swell; manhole excavation and displacement are omitted unless added manually. RCP and HDPE are not treated as interchangeable. Tax profiles are general consumption-tax rates that must be confirmed for each project.

## Local storage

Projects save automatically to `localStorage` (schema version 1) with a *Saved locally* indicator. Reset restores the current preset's defaults; Clear data deletes all saved data (both confirm first). Corrupt, outdated or unavailable storage is handled without crashing. Supplier quotations and offers stay in your browser and are never published.

## Future development

Curated, source-backed Ontario tender observations; additional country index integrations (ONS, ABS, Stats NZ, Destatis); per-category tax exemptions; translation of interface text; optional Web Worker for very large optimizer runs.

## Disclaimer

SiteCost is an educational and preliminary construction estimating tool. Quantities, material properties, unit rates, commercial allowances, and design alternatives are simplified assumptions and may not reflect actual project conditions. This application does not provide professional engineering services, certified designs, regulatory compliance verification, or binding construction quotations. All estimates and proposed design changes must be independently reviewed by appropriately qualified professionals before use in actual construction, procurement, or engineering decisions. SiteCost is not endorsed by Professional Engineers Ontario, any municipality, the Ontario Ministry of Transportation, any regulator, contractor or manufacturer.

## Licence

[MIT](LICENSE) for SiteCost's own code. Bundled fonts (Inter, JetBrains Mono) are licensed under the SIL Open Font License via `@fontsource`. Statistics Canada data are used under the Statistics Canada Open Licence; BLS data are in the US public domain; Bank of Canada and ECB exchange rates are used with attribution under their terms of use.
