import type { TaxComponent } from '../types.ts';

// ISO 3166-1 alpha-2 country codes mapped to their ISO 4217 default currency.
// Country names come from the browser's Intl.DisplayNames, so no names are hardcoded here.
// Selecting a country never implies that market pricing exists for it.
const COUNTRY_CURRENCY_LIST =
  'AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AR:ARS AS:USD AT:EUR AU:AUD AW:AWG AX:EUR AZ:AZN ' +
  'BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:EUR BH:BHD BI:BIF BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL ' +
  'BS:BSD BT:BTN BV:NOK BW:BWP BY:BYN BZ:BZD CA:CAD CC:AUD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CK:NZD CL:CLP ' +
  'CM:XAF CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CW:XCG CX:AUD CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP ' +
  'DZ:DZD EC:USD EE:EUR EG:EGP EH:MAD ER:ERN ES:EUR ET:ETB FI:EUR FJ:FJD FK:FKP FM:USD FO:DKK FR:EUR GA:XAF ' +
  'GB:GBP GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK GM:GMD GN:GNF GP:EUR GQ:XAF GR:EUR GS:GBP GT:GTQ ' +
  'GU:USD GW:XOF GY:GYD HK:HKD HM:AUD HN:HNL HR:EUR HT:HTG HU:HUF ID:IDR IE:EUR IL:ILS IM:GBP IN:INR IO:USD ' +
  'IQ:IQD IR:IRR IS:ISK IT:EUR JE:GBP JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF KN:XCD KP:KPW ' +
  'KR:KRW KW:KWD KY:KYD KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR LY:LYD ' +
  'MA:MAD MC:EUR MD:MDL ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT MO:MOP MP:USD MQ:EUR MR:MRU ' +
  'MS:XCD MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NC:XPF NE:XOF NF:AUD NG:NGN NI:NIO NL:EUR ' +
  'NO:NOK NP:NPR NR:AUD NU:NZD NZ:NZD OM:OMR PA:PAB PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PN:NZD ' +
  'PR:USD PS:ILS PT:EUR PW:USD PY:PYG QA:QAR RE:EUR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG ' +
  'SE:SEK SG:SGD SH:SHP SI:EUR SJ:NOK SK:EUR SL:SLE SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SX:XCG ' +
  'SY:SYP SZ:SZL TC:USD TD:XAF TF:EUR TG:XOF TH:THB TJ:TJS TK:NZD TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD ' +
  'TV:AUD TW:TWD TZ:TZS UA:UAH UG:UGX UM:USD US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VG:USD VI:USD VN:VND ' +
  'VU:VUV WF:XPF WS:WST XK:EUR YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:ZWG';

export const COUNTRY_CURRENCY: Record<string, string> = Object.fromEntries(
  COUNTRY_CURRENCY_LIST.split(' ').map((pair) => pair.split(':') as [string, string]),
);

export const COUNTRY_CODES = Object.keys(COUNTRY_CURRENCY);

export const ALL_CURRENCIES = [...new Set(Object.values(COUNTRY_CURRENCY))].sort();

export interface TaxProfile {
  id: string;
  name: string;
  jurisdiction: string;
  components: Omit<TaxComponent, 'id'>[];
  sourceUrl?: string;
  /** All bundled profiles are general consumption-tax rates, not construction-specific rulings. */
  note: string;
}

export interface RegionProfile {
  code: string;
  name: string;
  taxProfileId?: string;
  /** Pricing areas (cities, metropolitan areas or sub-regions). */
  areas?: string[];
}

export interface CountryProfile {
  code: string;
  measurement: 'metric' | 'imperial';
  terminology: Partial<Record<string, string>>;
  regions: RegionProfile[];
  taxProfiles: TaxProfile[];
  defaultTaxProfileId: string;
  coverageNote: string;
  lastReviewed: string;
}

const GENERAL_NOTE =
  'General consumption-tax rate. Construction supplies and services may be taxed differently — confirm applicability before relying on it.';

const CRA = 'https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate.html';

const caTax = (id: string, jurisdiction: string, components: Omit<TaxComponent, 'id'>[]): TaxProfile => ({
  id,
  name: components.map((c) => c.name).join(' + '),
  jurisdiction,
  components,
  sourceUrl: CRA,
  note: GENERAL_NOTE,
});

const single = (id: string, jurisdiction: string, name: string, rate: number, sourceUrl?: string): TaxProfile => ({
  id,
  name,
  jurisdiction,
  components: [{ name, rate: String(rate), compound: false }],
  sourceUrl,
  note: GENERAL_NOTE,
});

export const NO_TAX_PROFILE: TaxProfile = {
  id: 'manual',
  name: 'Manual tax configuration',
  jurisdiction: 'User-defined',
  components: [{ name: 'Tax', rate: '0', compound: false }],
  note: 'No verified tax profile is bundled for this market. Enter the applicable taxes manually.',
};

const ONTARIO_AREAS = [
  'Ontario — General',
  'Greater Toronto Area',
  'York Region',
  'Peel Region',
  'Durham Region',
  'Halton Region',
  'Simcoe County',
  'Hamilton and Niagara',
  'Waterloo Region',
  'Southwestern Ontario',
  'Eastern Ontario (incl. Ottawa)',
  'Northern Ontario',
];

const US_STATES =
  'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming';

export const COUNTRY_PROFILES: Record<string, CountryProfile> = {
  CA: {
    code: 'CA',
    measurement: 'metric',
    terminology: {},
    defaultTaxProfileId: 'CA-ON',
    lastReviewed: '2026-11-25',
    coverageNote:
      'Statistics Canada price indexes are retrieved automatically. Unit rates are Ontario illustrative assumptions until source-backed observations are curated.',
    regions: [
      { code: 'ON', name: 'Ontario', taxProfileId: 'CA-ON', areas: ONTARIO_AREAS },
      { code: 'QC', name: 'Quebec', taxProfileId: 'CA-QC' },
      { code: 'BC', name: 'British Columbia', taxProfileId: 'CA-BC' },
      { code: 'AB', name: 'Alberta', taxProfileId: 'CA-GST' },
      { code: 'MB', name: 'Manitoba', taxProfileId: 'CA-MB' },
      { code: 'SK', name: 'Saskatchewan', taxProfileId: 'CA-SK' },
      { code: 'NS', name: 'Nova Scotia', taxProfileId: 'CA-NS' },
      { code: 'NB', name: 'New Brunswick', taxProfileId: 'CA-HST15' },
      { code: 'NL', name: 'Newfoundland and Labrador', taxProfileId: 'CA-HST15' },
      { code: 'PE', name: 'Prince Edward Island', taxProfileId: 'CA-HST15' },
      { code: 'YT', name: 'Yukon', taxProfileId: 'CA-GST' },
      { code: 'NT', name: 'Northwest Territories', taxProfileId: 'CA-GST' },
      { code: 'NU', name: 'Nunavut', taxProfileId: 'CA-GST' },
    ],
    taxProfiles: [
      caTax('CA-ON', 'Ontario', [{ name: 'HST', rate: '13', compound: false }]),
      caTax('CA-HST15', 'Atlantic provinces (NB, NL, PE)', [{ name: 'HST', rate: '15', compound: false }]),
      caTax('CA-NS', 'Nova Scotia', [{ name: 'HST', rate: '14', compound: false }]),
      caTax('CA-GST', 'GST-only province or territory', [{ name: 'GST', rate: '5', compound: false }]),
      caTax('CA-QC', 'Quebec', [
        { name: 'GST', rate: '5', compound: false },
        { name: 'QST', rate: '9.975', compound: false },
      ]),
      caTax('CA-BC', 'British Columbia', [
        { name: 'GST', rate: '5', compound: false },
        { name: 'PST', rate: '7', compound: false },
      ]),
      caTax('CA-MB', 'Manitoba', [
        { name: 'GST', rate: '5', compound: false },
        { name: 'RST', rate: '7', compound: false },
      ]),
      caTax('CA-SK', 'Saskatchewan', [
        { name: 'GST', rate: '5', compound: false },
        { name: 'PST', rate: '6', compound: false },
      ]),
    ],
  },
  US: {
    code: 'US',
    measurement: 'imperial',
    terminology: {
      hma: 'Hot-mix asphalt (asphalt concrete)',
      rebar: 'Reinforcing steel (rebar)',
    },
    defaultTaxProfileId: 'manual',
    lastReviewed: '2026-11-25',
    coverageNote:
      'US Bureau of Labor Statistics producer price indexes are retrieved automatically. No US unit-rate observations are bundled — enter local rates.',
    regions: US_STATES.split('|').map((entry) => ({ code: entry.slice(0, 2), name: entry.slice(3) })),
    taxProfiles: [
      {
        ...NO_TAX_PROFILE,
        name: 'State and local sales tax',
        note: 'Sales tax on construction varies by state, locality and contract type. Enter the applicable rate manually.',
      },
    ],
  },
  GB: {
    code: 'GB',
    measurement: 'metric',
    terminology: { manhole: 'Inspection chamber / manhole', hma: 'Asphalt concrete' },
    defaultTaxProfileId: 'GB-VAT',
    lastReviewed: '2026-11-25',
    coverageNote: 'No automated UK pricing integration is active. Manual estimating.',
    regions: [
      { code: 'ENG', name: 'England' },
      { code: 'SCT', name: 'Scotland' },
      { code: 'WLS', name: 'Wales' },
      { code: 'NIR', name: 'Northern Ireland' },
    ],
    taxProfiles: [single('GB-VAT', 'United Kingdom', 'VAT', 20, 'https://www.gov.uk/guidance/rates-of-vat-on-different-goods-and-services')],
  },
  AU: {
    code: 'AU',
    measurement: 'metric',
    terminology: { hma: 'Asphalt' },
    defaultTaxProfileId: 'AU-GST',
    lastReviewed: '2026-11-25',
    coverageNote: 'No automated Australian pricing integration is active. Manual estimating.',
    regions: [
      { code: 'NSW', name: 'New South Wales' },
      { code: 'VIC', name: 'Victoria' },
      { code: 'QLD', name: 'Queensland' },
      { code: 'WA', name: 'Western Australia' },
      { code: 'SA', name: 'South Australia' },
      { code: 'TAS', name: 'Tasmania' },
      { code: 'ACT', name: 'Australian Capital Territory' },
      { code: 'NT', name: 'Northern Territory' },
    ],
    taxProfiles: [single('AU-GST', 'Australia', 'GST', 10, 'https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst')],
  },
  NZ: { code: 'NZ', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'NZ-GST', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating.', regions: [], taxProfiles: [single('NZ-GST', 'New Zealand', 'GST', 15)] },
  DE: { code: 'DE', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'DE-VAT', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating. Euro exchange rates are available from the ECB.', regions: [], taxProfiles: [single('DE-VAT', 'Germany', 'USt (VAT)', 19)] },
  FR: { code: 'FR', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'FR-VAT', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating.', regions: [], taxProfiles: [single('FR-VAT', 'France', 'TVA (VAT)', 20)] },
  NL: { code: 'NL', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'NL-VAT', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating.', regions: [], taxProfiles: [single('NL-VAT', 'Netherlands', 'BTW (VAT)', 21)] },
  IN: {
    code: 'IN',
    measurement: 'metric',
    terminology: {},
    defaultTaxProfileId: 'manual',
    lastReviewed: '2026-11-25',
    coverageNote: 'Manual estimating. GST on works contracts depends on contract type — configure manually.',
    regions: [],
    taxProfiles: [{ ...NO_TAX_PROFILE, name: 'GST (configure for contract type)' }],
  },
  AE: { code: 'AE', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'AE-VAT', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating.', regions: [], taxProfiles: [single('AE-VAT', 'United Arab Emirates', 'VAT', 5)] },
  SA: { code: 'SA', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'SA-VAT', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating.', regions: [], taxProfiles: [single('SA-VAT', 'Saudi Arabia', 'VAT', 15)] },
  JP: { code: 'JP', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'JP-CT', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating.', regions: [], taxProfiles: [single('JP-CT', 'Japan', 'Consumption tax', 10)] },
  ZA: { code: 'ZA', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'ZA-VAT', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating.', regions: [], taxProfiles: [single('ZA-VAT', 'South Africa', 'VAT', 15)] },
  SG: { code: 'SG', measurement: 'metric', terminology: {}, defaultTaxProfileId: 'SG-GST', lastReviewed: '2026-11-25', coverageNote: 'Manual estimating.', regions: [], taxProfiles: [single('SG-GST', 'Singapore', 'GST', 9)] },
};

/** Returns a profile for any ISO country, falling back to a generic manual-pricing profile. */
export function getCountryProfile(code: string): CountryProfile {
  return (
    COUNTRY_PROFILES[code] ?? {
      code,
      measurement: 'metric',
      terminology: {},
      regions: [],
      taxProfiles: [NO_TAX_PROFILE],
      defaultTaxProfileId: 'manual',
      coverageNote: 'No pricing integration exists for this market. Manual estimating only.',
      lastReviewed: '2026-11-25',
    }
  );
}

export function findTaxProfile(country: string, profileId: string): TaxProfile {
  const profile = getCountryProfile(country);
  return profile.taxProfiles.find((t) => t.id === profileId) ?? (profileId === 'manual' ? NO_TAX_PROFILE : profile.taxProfiles[0] ?? NO_TAX_PROFILE);
}

export function taxProfileForRegion(country: string, regionCode: string): TaxProfile {
  const profile = getCountryProfile(country);
  const region = profile.regions.find((r) => r.code === regionCode);
  return findTaxProfile(country, region?.taxProfileId ?? profile.defaultTaxProfileId);
}

export function countryName(code: string, locale = 'en'): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function regionName(country: string, regionCode: string): string {
  return getCountryProfile(country).regions.find((r) => r.code === regionCode)?.name ?? regionCode;
}

/** Regional material terminology is a presentation layer over canonical rate ids. */
export function localTerm(country: string, rateId: string, fallback: string): string {
  return getCountryProfile(country).terminology[rateId] ?? fallback;
}
