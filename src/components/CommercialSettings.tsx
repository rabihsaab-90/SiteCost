import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import type { CommercialSettings as Commercial, FieldError, Scenario } from '../types.ts';
import { findTaxProfile, getCountryProfile } from '../data/countries.ts';
import { Button, Card, Checkbox, NumberField, SectionHeading, SelectField, Notice } from './ui.tsx';
import { inputClass } from './styles.ts';

interface Props {
  scenario: Scenario;
  commercial: Commercial;
  onChange: (recipe: (c: Commercial) => Commercial) => void;
  errors: FieldError[];
  linkedNote?: string;
  prefix: string;
  /** When linked, OH&P and contingency come from the baseline and are read-only here. */
  markupsLocked?: boolean;
  taxLocked?: boolean;
}

export function CommercialSettings({ scenario, commercial, onChange, errors, linkedNote, prefix, markupsLocked, taxLocked }: Props) {
  const err = (id: string) => errors.find((e) => e.fieldId === id)?.message;
  const profile = getCountryProfile(scenario.market.country);
  const tax = commercial.tax;
  const setTax = (patch: Partial<Commercial['tax']>) => onChange((c) => ({ ...c, tax: { ...c.tax, ...patch } }));
  const chooseProfile = (id: string) => {
    const p = findTaxProfile(scenario.market.country, id);
    setTax({ profileId: p.id, jurisdiction: p.jurisdiction, components: p.components.map((c, i) => ({ ...c, id: `tax-${i}` })), confirmed: false, sourceUrl: p.sourceUrl });
  };
  const note = findTaxProfile(scenario.market.country, tax.profileId).note;

  return (
    <Card className="p-4" aria-labelledby={`${prefix}-commercial`}>
      <SectionHeading id={`${prefix}-commercial`}>Commercial settings</SectionHeading>
      {linkedNote && <p className="mb-3 text-xs text-muted">{linkedNote}</p>}
      <div className="grid grid-cols-2 gap-3">
        <NumberField id={`${prefix}-ohp`} label="Overhead and profit" value={commercial.ohpPct} unit="%" system="metric" disabled={markupsLocked} onChange={(v) => onChange((c) => ({ ...c, ohpPct: v }))} error={err('ohpPct')} />
        <NumberField id={`${prefix}-contingency`} label="Contingency" value={commercial.contingencyPct} unit="%" system="metric" disabled={markupsLocked} onChange={(v) => onChange((c) => ({ ...c, contingencyPct: v }))} error={err('contingencyPct')} />
      </div>
      <p className="mt-2 text-xs text-muted">If you enter fully marked-up contractor rates, set overhead and profit to 0% to avoid double-counting.</p>

      <fieldset className="mt-4 space-y-3 border-t border-line pt-4" disabled={taxLocked}>
        <legend className="sr-only">Tax</legend>
        <Checkbox label="Include tax in the estimate" checked={tax.enabled} onChange={(v) => setTax({ enabled: v })} />
        {tax.enabled && (
          <>
            <SelectField id={`${prefix}-tax-profile`} label="Tax profile" value={tax.profileId} onChange={chooseProfile}>
              {profile.taxProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.jurisdiction} — {p.name}
                </option>
              ))}
              {!profile.taxProfiles.some((p) => p.id === 'manual') && <option value="manual">Manual configuration</option>}
            </SelectField>
            <div className="space-y-2">
              {tax.components.map((component, index) => (
                <div key={component.id} className="grid grid-cols-[1fr_6.5rem_auto] items-start gap-2">
                  <div>
                    <label htmlFor={`${prefix}-${component.id}-name`} className="sr-only">
                      Tax name
                    </label>
                    <input id={`${prefix}-${component.id}-name`} className={inputClass()} value={component.name} onChange={(e) => setTax({ components: tax.components.map((c) => (c.id === component.id ? { ...c, name: e.target.value } : c)), profileId: 'manual' })} />
                  </div>
                  <NumberField
                    compact
                    id={`${prefix}-${component.id}-rate`}
                    label=""
                    value={component.rate}
                    unit="%"
                    system="metric"
                    error={err(`tax:${component.id}`)}
                    onChange={(v) => setTax({ components: tax.components.map((c) => (c.id === component.id ? { ...c, rate: v } : c)), profileId: 'manual', confirmed: false })}
                  />
                  <Button variant="ghost" aria-label={`Remove ${component.name}`} onClick={() => setTax({ components: tax.components.filter((c) => c.id !== component.id), profileId: 'manual' })} disabled={tax.components.length === 1}>
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                  {index > 0 && (
                    <div className="col-span-3 -mt-1">
                      <Checkbox label={`Compound: charge ${component.name} on the subtotal plus earlier taxes`} checked={component.compound} onChange={(v) => setTax({ components: tax.components.map((c) => (c.id === component.id ? { ...c, compound: v } : c)), profileId: 'manual' })} />
                    </div>
                  )}
                </div>
              ))}
              <Button variant="ghost" className="-ml-2 text-muted" onClick={() => setTax({ components: [...tax.components, { id: `tax-${Date.now()}`, name: 'Additional tax', rate: '0', compound: false }], profileId: 'manual' })}>
                <Plus className="size-3.5" aria-hidden /> Add tax component
              </Button>
            </div>
            <Checkbox
              label="Apply tax to the contingency reserve"
              description="Planning convention. Actual tax applies to taxable consideration, not to an unspent contingency."
              checked={tax.applyToContingency}
              onChange={(v) => setTax({ applyToContingency: v })}
            />
            <Checkbox label="I have confirmed this tax treatment applies to this project" checked={tax.confirmed} onChange={(v) => setTax({ confirmed: v })} />
            {!tax.confirmed && (
              <Notice icon={<TriangleAlert className="size-4" aria-hidden />}>
                Unverified tax setting. {note}{' '}
                {tax.sourceUrl && (
                  <a className="underline" href={tax.sourceUrl} target="_blank" rel="noreferrer noopener">
                    Rate reference
                  </a>
                )}
              </Notice>
            )}
          </>
        )}
      </fieldset>
    </Card>
  );
}
