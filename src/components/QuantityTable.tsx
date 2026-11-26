import { Fragment, useState } from 'react';
import { ChevronDown, Copy, Lock, LockOpen, Plus, Trash2, FileText } from 'lucide-react';
import type { CalculatedLine, CostCategory, CustomItem, FieldError, MeasurementSystem, QuantityUnit, RateEntry, Scenario, ScenarioResult, SupplierQuote } from '../types.ts';
import { CATEGORY_LABELS } from '../data/engineeringConstants.ts';
import { PRESETS } from '../data/presets.ts';
import { UNIT_RATE_NOTE } from '../data/unitRates.ts';
import { localTerm } from '../data/countries.ts';
import { currencyDecimals, formatMoney, formatNumber, makeId, quantityDecimals, roundMoney, unitLabel } from '../utils/formatting.ts';
import { displayUnit, rateFromDisplay, rateToDisplay, toDisplay } from '../utils/unitConversion.ts';
import { parseNumber } from '../utils/validation.ts';
import { isQuoteExpired } from '../utils/pricing.ts';
import { provenance } from '../utils/display.ts';
import { Badge, Button, Card, Notice, SelectField, TextField } from './ui.tsx';
import { inputClass } from './styles.ts';

interface Props {
  scenario: Scenario;
  result: ScenarioResult;
  onChange: (recipe: (s: Scenario) => Scenario) => void;
  system: MeasurementSystem;
  pricingLocked: boolean;
  today: string;
  onOpenSource: (rateId: string) => void;
  prefix: string;
}

const UNITS: QuantityUnit[] = ['m', 'm2', 'm3', 'kg', 't', 'ea'];

function RateInput({ id, value, unit, system, currency, onChange, readOnly, error, label }: { id: string; value: string; unit: QuantityUnit; system: MeasurementSystem; currency: string; onChange: (v: string) => void; readOnly: boolean; error?: string; label: string }) {
  const [editing, setEditing] = useState<string | null>(null);
  const convert = system === 'imperial' && displayUnit(unit, system).factor !== 1;
  const p = parseNumber(value);
  const shown = editing ?? (convert && p.ok ? rateToDisplay(p.value, unit, system).toFixed(2) : value);
  return (
    <div className="min-w-[7.5rem]">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-xs text-muted">{currency}</span>
        <input
          id={id}
          inputMode="decimal"
          className={`${inputClass(Boolean(error))} num min-h-8 pl-10 text-right`}
          value={shown}
          readOnly={readOnly}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : undefined}
          onFocus={() => setEditing(shown)}
          onBlur={() => setEditing(null)}
          onChange={(e) => {
            setEditing(e.target.value);
            const parsed = parseNumber(e.target.value);
            onChange(convert && parsed.ok ? String(Number(rateFromDisplay(parsed.value, unit, system).toPrecision(12))) : e.target.value);
          }}
        />
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-0.5 text-right text-[11px] text-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function FormulaDrawer({ line, currency, decimals }: { line: CalculatedLine; currency: string; decimals: number }) {
  const q = (n: number) => formatNumber(n, line.discrete ? 0 : 4);
  const u = unitLabel(line.unit);
  return (
    <div className="space-y-2 rounded-lg border border-line bg-paper p-3 text-[13px]">
      <p className="font-semibold">{line.formula.name}</p>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-[10rem_1fr]">
        <dt className="text-muted">Formula</dt>
        <dd className="num break-words">{line.formula.general}</dd>
        {line.formula.conversions.length > 0 && (
          <>
            <dt className="text-muted">Unit conversion</dt>
            <dd className="num space-y-0.5">{line.formula.conversions.map((c) => <div key={c}>{c}</div>)}</dd>
          </>
        )}
        {line.formula.substitution.length > 0 && (
          <>
            <dt className="text-muted">Substitution</dt>
            <dd className="num space-y-0.5 break-words">{line.formula.substitution.map((c) => <div key={c}>{c}</div>)}</dd>
          </>
        )}
        <dt className="text-muted">Base quantity</dt>
        <dd className="num">
          {q(line.baseQuantity)} {u}
        </dd>
        <dt className="text-muted">Waste adjustment</dt>
        <dd className="num">
          {q(line.baseQuantity)} × (1 + {formatNumber(line.wastePct, 2)}%) = {formatNumber(line.baseQuantity * (1 + line.wastePct / 100), 4)} {u}
          {line.discrete && ' → rounded up to whole units'}
        </dd>
        <dt className="text-muted">Billable quantity</dt>
        <dd className="num font-medium">
          {q(line.adjustedQuantity)} {u}
        </dd>
        <dt className="text-muted">Extended cost</dt>
        <dd className="num">
          {q(line.adjustedQuantity)} {u} × {formatMoney(line.unitRate, currency)}/{u}
          {line.fixedCharge > 0 && ` + ${formatMoney(line.fixedCharge, currency)} fixed charges`} = <strong>{formatMoney(roundMoney(line.amount, decimals), currency)}</strong>
        </dd>
        <dt className="text-muted">Waste cost</dt>
        <dd className="num">{formatMoney(line.wasteCost, currency)}</dd>
      </dl>
      <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted">
        {line.assumptions.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
    </div>
  );
}

const emptyQuote = (today: string, value: string): SupplierQuote => ({ supplier: '', specification: '', unitPrice: value, quoteDate: today, expiryDate: '', minimumOrder: '', deliveryCharge: '', installationCharge: '', taxTreatment: 'excluded', reference: '', notes: '' });

function QuoteEditor({ rateId, entry, onChange, today, prefix }: { rateId: string; entry: RateEntry; onChange: Props['onChange']; today: string; prefix: string }) {
  const quote = entry.quote ?? emptyQuote(today, entry.value);
  const set = (patch: Partial<SupplierQuote>) =>
    onChange((s) => {
      const nextQuote = { ...quote, ...patch };
      return { ...s, rates: { ...s.rates, [rateId]: { ...s.rates[rateId], source: 'quote', quote: nextQuote, value: nextQuote.unitPrice } } };
    });
  const f = (key: keyof SupplierQuote, label: string, type = 'text') => <TextField id={`${prefix}-${rateId}-q-${key}`} label={label} type={type} value={quote[key]} onChange={(v) => set({ [key]: v } as Partial<SupplierQuote>)} />;
  return (
    <div className="space-y-3 rounded-lg border border-line p-3">
      <p className="text-[13px] font-semibold">Supplier quotation (stored only in this browser)</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {f('supplier', 'Supplier name')}
        {f('unitPrice', 'Quoted unit price')}
        {f('specification', 'Material specification')}
        {f('quoteDate', 'Quotation date', 'date')}
        {f('expiryDate', 'Expiry date', 'date')}
        {f('reference', 'Reference number')}
        {f('minimumOrder', 'Minimum order quantity')}
        {f('deliveryCharge', 'Delivery charge (fixed)')}
        {f('installationCharge', 'Installation charge (fixed)')}
        <SelectField id={`${prefix}-${rateId}-q-tax`} label="Tax treatment" value={quote.taxTreatment} onChange={(v) => set({ taxTreatment: v as SupplierQuote['taxTreatment'] })}>
          <option value="excluded">Tax excluded</option>
          <option value="included">Tax included</option>
          <option value="unknown">Unknown</option>
        </SelectField>
        <div className="sm:col-span-2">{f('notes', 'Notes')}</div>
      </div>
      {quote.taxTreatment === 'included' && <Notice>This quote includes tax. Disable estimate tax or enter a tax-exclusive price to avoid double-counting.</Notice>}
      {isQuoteExpired(quote.expiryDate, today) && <Notice tone="error">This quotation expired on {quote.expiryDate}.</Notice>}
      <Button variant="ghost" className="-ml-2 text-muted" onClick={() => onChange((s) => ({ ...s, rates: { ...s.rates, [rateId]: { value: s.rates[rateId].value, source: 'manual', locked: s.rates[rateId].locked } } }))}>
        Stop using quotation (keep price as manual rate)
      </Button>
    </div>
  );
}

function CustomItemEditor({ item, errors, onChange, prefix }: { item: CustomItem; errors: FieldError[]; onChange: Props['onChange']; prefix: string }) {
  const set = (patch: Partial<CustomItem>) => onChange((s) => ({ ...s, customItems: s.customItems.map((c) => (c.id === item.id ? { ...c, ...patch } : c)) }));
  const err = (field: string) => errors.find((e) => e.fieldId === `custom:${item.id}:${field}`)?.message;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
      <div className="sm:col-span-2">
        <TextField id={`${prefix}-${item.id}-desc`} label="Description" value={item.description} onChange={(v) => set({ description: v })} error={err('description')} />
      </div>
      <SelectField id={`${prefix}-${item.id}-unit`} label="Unit" value={item.unit} onChange={(v) => set({ unit: v as QuantityUnit })}>
        {UNITS.map((u) => (
          <option key={u} value={u}>
            {unitLabel(u)}
          </option>
        ))}
      </SelectField>
      <TextField id={`${prefix}-${item.id}-qty`} label={`Quantity (${unitLabel(item.unit)}, SI)`} value={item.quantity} onChange={(v) => set({ quantity: v })} error={err('quantity')} />
      <TextField id={`${prefix}-${item.id}-waste`} label="Waste %" value={item.waste} onChange={(v) => set({ waste: v })} error={err('waste')} />
      <div className="sm:col-span-3">
        <TextField id={`${prefix}-${item.id}-notes`} label="Notes" value={item.notes} onChange={(v) => set({ notes: v })} />
      </div>
    </div>
  );
}

export function QuantityTable({ scenario, result, onChange, system, pricingLocked, today, onOpenSource, prefix }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const currency = scenario.market.currency;
  const decimals = currencyDecimals(currency);
  const errFor = (id: string) => result.errors.find((e) => e.fieldId === id)?.message;
  const groups = new Map<CostCategory, CalculatedLine[]>();
  for (const line of result.lines) groups.set(line.category, [...(groups.get(line.category) ?? []), line]);
  const preset = PRESETS[scenario.presetId];

  const setRate = (rateId: string, value: string) => onChange((s) => ({ ...s, rates: { ...s.rates, [rateId]: { ...s.rates[rateId], value, source: s.rates[rateId]?.source === 'quote' ? 'quote' : 'manual', quote: s.rates[rateId]?.quote ? { ...s.rates[rateId].quote!, unitPrice: value } : undefined } } }));
  const toggleLock = (rateId: string) => onChange((s) => ({ ...s, rates: { ...s.rates, [rateId]: { ...s.rates[rateId], locked: !s.rates[rateId].locked } } }));
  const addCustom = (description = '', unit: QuantityUnit = 'ea') =>
    onChange((s) => ({ ...s, customItems: [...s.customItems, { id: makeId('custom'), description, unit, quantity: '0', rate: '0', waste: '0', notes: description ? 'Enter quantity and rate.' : '' }] }));
  const duplicate = (id: string) => onChange((s) => {
    const item = s.customItems.find((c) => c.id === id);
    return item ? { ...s, customItems: [...s.customItems, { ...item, id: makeId('custom'), description: `${item.description} (copy)` }] } : s;
  });
  const remove = (id: string) => onChange((s) => ({ ...s, customItems: s.customItems.filter((c) => c.id !== id) }));

  return (
    <Card className="p-4" aria-labelledby={`${prefix}-schedule`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${prefix}-schedule`} className="text-[15px] font-semibold">
          Schedule of Prices
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {preset.suggestedItems.length > 0 && (
            <>
              <label htmlFor={`${prefix}-suggested`} className="sr-only">
                Add a suggested manual item
              </label>
              <select
                id={`${prefix}-suggested`}
                className={`${inputClass()} min-h-9 w-auto`}
                value=""
                onChange={(e) => {
                  const item = preset.suggestedItems[Number(e.target.value)];
                  if (item) addCustom(item.description, item.unit);
                }}
              >
                <option value="">Add suggested item…</option>
                {preset.suggestedItems.map((item, i) => (
                  <option key={item.description} value={i}>
                    {item.description}
                  </option>
                ))}
              </select>
            </>
          )}
          <Button onClick={() => addCustom()}>
            <Plus className="size-4" aria-hidden /> Add custom item
          </Button>
        </div>
      </div>
      <p className="mb-3 text-xs text-muted">{UNIT_RATE_NOTE} Rates exclude tax.</p>
      <div className="-mx-4 relative overflow-x-auto px-4">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <caption className="sr-only">Schedule of prices with quantities, unit rates and amounts</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="w-10 py-2 pr-2 font-medium">Item</th>
              <th scope="col" className="py-2 pr-2 font-medium">Description</th>
              <th scope="col" className="py-2 pr-2 text-right font-medium">Quantity</th>
              <th scope="col" className="py-2 pr-2 font-medium">Unit</th>
              <th scope="col" className="py-2 pr-2 text-right font-medium">Unit rate</th>
              <th scope="col" className="py-2 pr-2 text-right font-medium">Amount</th>
              <th scope="col" className="w-8 py-2">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[...groups.entries()].map(([category, lines]) => (
              <Fragment key={category}>
                <tr>
                  <th colSpan={7} scope="rowgroup" className="pt-3 pb-1 text-left text-[11px] font-semibold tracking-wide text-muted uppercase">
                    {CATEGORY_LABELS[category]}
                  </th>
                </tr>
                {lines.map((line) => {
                  const entry = line.rateId ? scenario.rates[line.rateId] : undefined;
                  const expired = entry?.source === 'quote' && !!entry.quote && isQuoteExpired(entry.quote.expiryDate, today);
                  const prov = line.isCustom ? { label: 'Manual quantity', tone: 'sage' as const } : provenance(entry, expired);
                  const d = displayUnit(line.unit, system);
                  const open = expanded === line.id;
                  const custom = line.isCustom ? scenario.customItems.find((c) => c.id === line.id) : undefined;
                  const rateError = line.rateId ? errFor(`rate:${line.rateId}`) : custom ? errFor(`custom:${custom.id}:rate`) : undefined;
                  const sharedWith = line.rateId ? result.lines.filter((l) => l.rateId === line.rateId && l.id !== line.id).map((l) => l.description) : [];
                  return (
                    <Fragment key={line.id}>
                      <tr className="border-b border-line/70 align-top">
                        <td className="num py-2 pr-2 text-xs text-muted">{line.itemNo}</td>
                        <td className="py-2 pr-2">
                          <div className="font-medium">{line.rateId ? localTerm(scenario.market.country, line.rateId, line.description) : line.description}</div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {line.rateId ? (
                              <button type="button" onClick={() => onOpenSource(line.rateId!)} className="rounded-md" aria-label={`Pricing source for ${line.description}: ${prov.label}`}>
                                <Badge tone={prov.tone}>{prov.label}</Badge>
                              </button>
                            ) : (
                              <Badge tone={prov.tone}>{prov.label}</Badge>
                            )}
                            {!line.isCustom && <Badge>Calculated</Badge>}
                            {entry?.locked && (
                              <Badge>
                                <Lock className="size-3" aria-hidden /> Locked
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="num py-2 pr-2 text-right whitespace-nowrap">{formatNumber(toDisplay(line.adjustedQuantity, line.unit, system), quantityDecimals(d.unit), quantityDecimals(d.unit))}</td>
                        <td className="py-2 pr-2 text-muted">{unitLabel(d.unit)}</td>
                        <td className="py-2 pr-2">
                          {line.rateId && entry ? (
                            <RateInput id={`${prefix}-rate-${line.id}`} label={`Unit rate for ${line.description}`} value={entry.value} unit={line.unit} system={system} currency={currency} readOnly={pricingLocked || entry.locked} error={rateError} onChange={(v) => setRate(line.rateId!, v)} />
                          ) : custom ? (
                            <RateInput id={`${prefix}-rate-${line.id}`} label={`Unit rate for ${line.description}`} value={custom.rate} unit={custom.unit} system={system} currency={currency} readOnly={false} error={rateError} onChange={(v) => onChange((s) => ({ ...s, customItems: s.customItems.map((c) => (c.id === custom.id ? { ...c, rate: v } : c)) }))} />
                          ) : null}
                        </td>
                        <td className="num py-2 pr-2 text-right font-medium whitespace-nowrap">{formatMoney(line.amount, currency)}</td>
                        <td className="py-2">
                          <button type="button" className="rounded-md p-1 text-muted hover:bg-limestone" aria-expanded={open} aria-controls={`${prefix}-detail-${line.id}`} aria-label={`${open ? 'Hide' : 'Show'} calculation and details for ${line.description}`} onClick={() => setExpanded(open ? null : line.id)}>
                            <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr id={`${prefix}-detail-${line.id}`} className="border-b border-line/70">
                          <td colSpan={7} className="space-y-3 py-3">
                            {custom && <CustomItemEditor item={custom} errors={result.errors} onChange={onChange} prefix={prefix} />}
                            {!line.isCustom && <FormulaDrawer line={line} currency={currency} decimals={decimals} />}
                            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                              <div><dt className="text-muted">Base quantity</dt><dd className="num">{formatNumber(toDisplay(line.baseQuantity, line.unit, system), 4)} {unitLabel(d.unit)}</dd></div>
                              <div><dt className="text-muted">Waste</dt><dd className="num">{formatNumber(line.wastePct, 2)}%</dd></div>
                              <div><dt className="text-muted">Adjusted quantity</dt><dd className="num">{formatNumber(toDisplay(line.adjustedQuantity, line.unit, system), 4)} {unitLabel(d.unit)}</dd></div>
                              <div><dt className="text-muted">Pricing basis</dt><dd>{line.pricingBasis}</dd></div>
                            </dl>
                            {entry?.note && <p className="text-xs text-warning">{entry.note}</p>}
                            {sharedWith.length > 0 && <p className="text-xs text-muted">This unit rate is shared with: {sharedWith.join(', ')}.</p>}
                            {line.notes && <p className="text-xs text-muted">Notes: {line.notes}</p>}
                            <div className="flex flex-wrap gap-2">
                              {line.rateId && entry && (
                                <>
                                  <Button variant="ghost" onClick={() => toggleLock(line.rateId!)} disabled={pricingLocked}>
                                    {entry.locked ? <LockOpen className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />}
                                    {entry.locked ? 'Unlock rate' : 'Lock rate'}
                                  </Button>
                                  {entry.source !== 'quote' && (
                                    <Button variant="ghost" disabled={pricingLocked || entry.locked} onClick={() => onChange((s) => ({ ...s, rates: { ...s.rates, [line.rateId!]: { ...s.rates[line.rateId!], source: 'quote', quote: emptyQuote(today, s.rates[line.rateId!].value) } } }))}>
                                      <FileText className="size-4" aria-hidden /> Use supplier quotation
                                    </Button>
                                  )}
                                </>
                              )}
                              {custom && (
                                <>
                                  <Button variant="ghost" onClick={() => duplicate(custom.id)}>
                                    <Copy className="size-4" aria-hidden /> Duplicate
                                  </Button>
                                  <Button variant="danger" onClick={() => remove(custom.id)}>
                                    <Trash2 className="size-4" aria-hidden /> Remove
                                  </Button>
                                </>
                              )}
                            </div>
                            {line.rateId && entry?.source === 'quote' && !pricingLocked && <QuoteEditor rateId={line.rateId} entry={entry} onChange={onChange} today={today} prefix={prefix} />}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                <tr className="text-xs">
                  <td colSpan={5} className="py-1.5 pr-2 text-right text-muted">
                    {CATEGORY_LABELS[category]} subtotal
                  </td>
                  <td className="num py-1.5 pr-2 text-right font-medium">{formatMoney(lines.reduce((sum, l) => sum + l.amount, 0), currency)}</td>
                  <td />
                </tr>
              </Fragment>
            ))}
          </tbody>
          {result.lines.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-ink/80">
                <td colSpan={5} className="py-2 pr-2 text-right text-sm font-semibold">
                  Adjusted direct construction cost
                </td>
                <td className="num py-2 pr-2 text-right font-semibold">{formatMoney(result.lines.reduce((s, l) => s + l.amount, 0), currency)}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {result.lines.length === 0 && <p className="py-6 text-center text-sm text-muted">No line items yet. Add a custom item to begin.</p>}
      <p className="mt-3 text-xs text-muted">Quantities are shown in {system === 'imperial' ? 'US customary' : 'SI metric'} units; calculations always run in SI. Change this under Project location and market.</p>
    </Card>
  );
}
