# Adding a country

1. **Profile** — add an entry to `COUNTRY_PROFILES` in `src/data/countries.ts`: regions (and optional pricing areas), default measurement system, terminology overrides (only for genuinely equivalent materials), tax profiles with source URLs, and a coverage note.
2. **Source adapter** — create `scripts/sources/<country>.ts` returning `{ series: IndexSeries[]; failures: string[] }` from an official, openly licensed API. Use `fetchJson` (timeouts and bounded retries) and validate every value.
3. **Register** — add a `CountryJob` and source-registry entries in `scripts/update-prices.ts`. Each job runs independently, so a failure cannot block other countries.
4. **Observations (optional)** — add reviewed observations to `data-sources/observations/<CC>.json`, in the country's own currency, with region codes such as `GB-ENG`. Never convert another country's prices and present them as local.
5. **Validate** — run `npm run prices:update`, `npm run prices:validate` and `npm run test`.

The calculation engine needs no changes: quantities are independent of geography.
