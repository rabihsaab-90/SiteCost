import { useMemo, useState } from 'react';
import { Globe2 } from 'lucide-react';
import type { MarketConfig, MeasurementSystem, Project, Scenario } from '../types.ts';
import type { MarketData } from '../hooks/useMarketData.ts';
import { ALL_CURRENCIES, COUNTRY_CODES, COUNTRY_CURRENCY, countryName, getCountryProfile, taxProfileForRegion } from '../data/countries.ts';
import { applyMarketChange, applyRegionChange, defaultRegionFor, type MarketChangeOptions } from '../utils/localization.ts';
import { currencyDecimals, formatDate, formatMoney } from '../utils/formatting.ts';
import { calculateScenario } from '../utils/calculations.ts';
import { Badge, Button, Card, Checkbox, Modal, Notice, SectionHeading, Segmented, SelectField, TextField } from './ui.tsx';
import { inputClass } from './styles.ts';

interface Props {
  project: Project;
  scenario: Scenario;
  onScenario: (recipe: (s: Scenario) => Scenario) => void;
  onProject: (recipe: (p: Project) => Project) => void;
  data: MarketData;
  marketLocked: boolean;
  onCreateRegional: (market: MarketConfig, options: MarketChangeOptions) => void;
  prefix: string;
}

const COVERAGE_LABEL = {
  verified: 'Verified market coverage',
  partial: 'Partial market coverage',
  'index-supported': 'Index-supported coverage',
  manual: 'Manual estimating',
} as const;

export function MarketPanel({ project, scenario, onScenario, onProject, data, marketLocked, onCreateRegional, prefix }: Props) {
  const [filter, setFilter] = useState('');
  const [pending, setPending] = useState<MarketConfig | null>(null);
  const [options, setOptions] = useState<MarketChangeOptions>({ rateHandling: 'convert', preserveManual: true, retainTax: false });
  const [switchUnits, setSwitchUnits] = useState(false);
  const m = scenario.market;
  const profile = getCountryProfile(m.country);
  const region = profile.regions.find((r) => r.code === m.region);
  const countries = useMemo(() => COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name)), []);
  const shown = countries.filter((c) => !filter || c.name.toLowerCase().includes(filter.toLowerCase()) || c.code === filter.toUpperCase() || c.code === m.country);
  const coverage = data.manifest?.countries[m.country]?.coverage ?? 'manual';
  const manifestEntry = data.manifest?.countries[m.country];

  const startCountryChange = (country: string) => {
    if (country === m.country) return;
    const { region: r, city } = defaultRegionFor(country);
    setPending({ country, region: r, city, currency: COUNTRY_CURRENCY[country] ?? 'USD' });
    setSwitchUnits(getCountryProfile(country).measurement !== project.units);
  };
  const preview = pending ? applyMarketChange(scenario, pending, options, data.fx, data.datasets[pending.country]) : null;
  const apply = () => {
    if (!pending) return;
    onScenario((s) => applyMarketChange(s, pending, options, data.fx, data.datasets[pending.country]));
    if (switchUnits) onProject((p) => ({ ...p, units: getCountryProfile(pending.country).measurement }));
    setPending(null);
  };

  return (
    <Card className="px-4 py-4" aria-labelledby={`${prefix}-market`}>
      <SectionHeading id={`${prefix}-market`}>Project location and market</SectionHeading>
      <div className="space-y-3">
        <TextField id={`${prefix}-location`} label="Project location" value={project.location} onChange={(v) => onProject((p) => ({ ...p, location: v }))} />
        {marketLocked && <Notice tone="info">Design comparison: both scenarios use the baseline market so savings reflect design changes only.</Notice>}
        <fieldset disabled={marketLocked} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor={`${prefix}-country-filter`} className="block text-[13px] font-medium">
              Country
            </label>
            <input id={`${prefix}-country-filter`} className={inputClass()} placeholder="Search countries…" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <label htmlFor={`${prefix}-country`} className="sr-only">
              Select country
            </label>
            <select id={`${prefix}-country`} className={inputClass()} value={m.country} onChange={(e) => startCountryChange(e.target.value)}>
              {shown.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
          {profile.regions.length > 0 ? (
            <SelectField id={`${prefix}-region`} label="Province, state or region" value={m.region} onChange={(v) => onScenario((s) => applyRegionChange(s, v, profile.regions.find((r) => r.code === v)?.areas?.[0] ?? ''))}>
              {profile.regions.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </SelectField>
          ) : (
            <TextField id={`${prefix}-region-text`} label="Region (optional)" value={m.region} onChange={(v) => onScenario((s) => ({ ...s, market: { ...s.market, region: v } }))} />
          )}
          {region?.areas ? (
            <SelectField id={`${prefix}-area`} label="City or pricing area" value={m.city} onChange={(v) => onScenario((s) => ({ ...s, market: { ...s.market, city: v } }))}>
              {region.areas.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </SelectField>
          ) : (
            <TextField id={`${prefix}-city`} label="City (optional)" value={m.city} onChange={(v) => onScenario((s) => ({ ...s, market: { ...s.market, city: v } }))} />
          )}
          <SelectField
            id={`${prefix}-currency`}
            label="Currency"
            value={m.currency}
            hint="Changing the currency converts rates using the stored exchange-rate snapshot."
            onChange={(v) => setPending({ ...m, currency: v })}
          >
            {ALL_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </SelectField>
        </fieldset>
        <div className="space-y-1">
          <span className="block text-[13px] font-medium">Measurement display</span>
          <Segmented<MeasurementSystem> label="Measurement system" value={project.units} onChange={(v) => onProject((p) => ({ ...p, units: v }))} options={[{ value: 'metric', label: 'SI metric' }, { value: 'imperial', label: 'US customary' }]} />
          <p className="text-xs text-muted">Display only — calculations always run in SI units and totals do not change.</p>
        </div>
        <TextField id={`${prefix}-standard`} label="Applicable standard or specification (reference only)" value={project.standardReference} placeholder="e.g. OPSS, municipal standards" onChange={(v) => onProject((p) => ({ ...p, standardReference: v }))} />
        <div className="rounded-lg bg-limestone p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Globe2 className="size-4 text-sage" aria-hidden />
            <Badge tone={coverage === 'manual' ? 'warning' : 'sage'}>{COVERAGE_LABEL[coverage]}</Badge>
          </div>
          <p className="mt-2 text-muted">{profile.coverageNote}</p>
          {manifestEntry && <p className="mt-1 text-muted">Latest index period: {formatDate(manifestEntry.latestIndexPeriod)} · Direct price observations: {manifestEntry.verifiedObservationCount}</p>}
        </div>
        <label htmlFor={`${prefix}-notes`} className="block text-[13px] font-medium">
          Estimate notes
        </label>
        <textarea id={`${prefix}-notes`} rows={2} className={`${inputClass()} py-2`} value={project.notes} onChange={(e) => onProject((p) => ({ ...p, notes: e.target.value }))} />
      </div>

      <Modal open={pending !== null} onClose={() => setPending(null)} title="Review market change" wide>
        {pending && preview && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-2">
              <dt className="text-muted">Market</dt>
              <dd>
                {countryName(m.country)} → <strong>{countryName(pending.country)}</strong>
              </dd>
              <dt className="text-muted">Currency</dt>
              <dd>
                {m.currency} → <strong>{pending.currency}</strong>
              </dd>
              <dt className="text-muted">Pricing coverage</dt>
              <dd>{COVERAGE_LABEL[data.manifest?.countries[pending.country]?.coverage ?? 'manual']}</dd>
              <dt className="text-muted">Default tax assumption</dt>
              <dd>{taxProfileForRegion(pending.country, pending.region).name} (unverified)</dd>
              <dt className="text-muted">Typical measurement system</dt>
              <dd>{getCountryProfile(pending.country).measurement === 'metric' ? 'SI metric' : 'US customary'}</dd>
            </dl>
            {pending.currency !== m.currency && (
              <SelectField id={`${prefix}-rate-handling`} label="How should existing unit rates be handled?" value={options.rateHandling} onChange={(v) => setOptions({ ...options, rateHandling: v as MarketChangeOptions['rateHandling'] })}>
                <option value="convert">Convert with the exchange-rate snapshot and label as not local pricing</option>
                <option value="manual">Clear rates so local rates must be entered</option>
              </SelectField>
            )}
            <Checkbox label="Preserve manually entered rates and supplier quotations (same currency only)" checked={options.preserveManual} onChange={(v) => setOptions({ ...options, preserveManual: v })} />
            <Checkbox label="Retain the existing tax assumptions" checked={options.retainTax} onChange={(v) => setOptions({ ...options, retainTax: v })} />
            <Checkbox label={`Switch display to ${getCountryProfile(pending.country).measurement === 'metric' ? 'SI metric' : 'US customary'} units`} checked={switchUnits} onChange={setSwitchUnits} />
            <Notice tone="info">
              {pending.currency !== m.currency
                ? data.fx
                  ? `Exchange rates: ${data.fx.sourceName}, ${formatDate(data.fx.date)}. Converted prices do not reflect local labour, supplier margins or material availability.`
                  : 'No exchange-rate snapshot is available; rates will need manual entry.'
                : 'Currency unchanged. Engineering quantities are not affected.'}
            </Notice>
            <p className="text-xs text-muted">Rates requiring local entry after this change: {Object.values(preview.rates).filter((r) => r.source === 'missing').length}. FX-converted rates: {Object.values(preview.rates).filter((r) => r.source === 'fx-converted').length}.</p>
            <PreviewTotals before={scenario} after={preview} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button onClick={() => setPending(null)}>Cancel</Button>
              <Button
                onClick={() => {
                  onCreateRegional(pending, options);
                  setPending(null);
                }}
              >
                Create separate regional estimate
              </Button>
              <Button variant="primary" onClick={apply}>
                Apply market change
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

function PreviewTotals({ before, after }: { before: Scenario; after: Scenario }) {
  const total = (s: Scenario) => calculateScenario(s, { currencyDecimals: currencyDecimals(s.market.currency) }).totals?.total ?? null;
  const a = total(before);
  const b = total(after);
  return (
    <p className="text-xs">
      Estimated project cost impact: {a === null ? 'incomplete' : formatMoney(a, before.market.currency)} → <strong>{b === null ? 'incomplete until local rates are entered' : formatMoney(b, after.market.currency)}</strong>
    </p>
  );
}
