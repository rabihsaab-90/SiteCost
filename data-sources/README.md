# Curated price observations

`observations/<COUNTRY>.json` holds an array of `PriceObservation` objects (see `src/types.ts`) transcribed from legitimately accessible, reusable public sources such as awarded municipal bid tabulations.

Each entry needs a real https source URL, observation date, supplier or project id, region (for example `CA-ON`), currency, unit, pricing basis, and tax/delivery/installation inclusion flags. The pipeline validates and de-duplicates entries and only publishes ranges with at least 5 observations from at least 3 independent sources.

Never add confidential quotations, personal data, illustrative values, or prices inferred from contract totals.
