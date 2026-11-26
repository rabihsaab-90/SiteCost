# Progress

## Done (2026-11-25)
- Calculation engine: three presets plus custom estimates, waste, commercial totals, metrics, validation.
- UI: presets, inputs, schematics, Schedule of Prices with formula drawers and supplier quotes, bid summary, cost chart, market panel, commercial and tax settings, Value Engineering (design and market comparison), optimizer (rules, constraints, offers, lifecycle, history), print report, CSV exports, autosave.
- Pricing pipeline with live Statistics Canada, BLS, Bank of Canada and ECB integrations; deploy and weekly update workflows.
- 124 automated tests passing; lint, typecheck and production build clean.

## Known gaps
- No source-backed unit-price observations yet; all unit rates are illustrative.
- Index integrations exist only for Canada and the United States.
- Tax profiles are general rates and are unverified for construction.
- Released as v1.0.0 (2026-11-25): https://rabihsaab-90.github.io/SiteCost/ — GitHub Pages deploy and weekly pricing workflow both verified on GitHub.
