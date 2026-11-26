# Global market coverage (as of 2026-11-25)

Application compatibility is not the same as market data availability.

| Measure | Actual value |
| --- | --- |
| Countries available for manual estimating | 249 — 248 ISO 3166-1 codes (all except Antarctica, which has no currency) plus XK, in `src/data/countries.ts` |
| Countries with verified direct unit pricing | 0 |
| Countries with functioning automated integrations | 2 — Canada (Statistics Canada), United States (BLS) |
| Countries with index-supported pricing | 2 — CA, US |
| Regions with verified price observations | 0 |
| Material categories with verified prices | 0 of 14 |
| Categories with sufficient market-range data | 0 |
| Functioning exchange-rate integrations | 2 — Bank of Canada (18 currencies vs CAD), ECB (EUR/CAD cross-check) |
| Supported currencies | Every ISO 4217 code mapped to a country; minor units come from `Intl` |
| Tax profiles bundled | General rates for Canadian provinces, GB, AU, NZ, DE, FR, NL, AE, SA, JP, ZA and SG — **none verified for construction applicability** |
| Markets requiring manual pricing | All markets except the illustrative Ontario fallback |

Researched as candidates but not integrated in this build: UK ONS construction output price indices, ABS producer price indexes, Stats NZ, Destatis, INSEE and Indian CPWD schedules of rates. No placeholder or simulated integrations exist. See `ADDING_A_COUNTRY.md` for how to add one.
