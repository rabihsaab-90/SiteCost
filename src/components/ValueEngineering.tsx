import { ArrowLeftRight, CopyCheck, FlaskConical, Undo2, TriangleAlert } from 'lucide-react';
import type { ExchangeRates, Project, Scenario, ScenarioResult } from '../types.ts';
import { PRESETS } from '../data/presets.ts';
import { PIPE_OPTIONS } from '../data/engineeringConstants.ts';
import { compareTotals, commercialDifferences, diffLines, savingsLabel, type SavingsResult } from '../utils/comparison.ts';
import { applyPatch, cloneScenario } from '../utils/scenario.ts';
import { convertCurrency } from '../utils/pricing.ts';
import { countryName } from '../data/countries.ts';
import { formatMoney, formatNumber, formatPercent, unitLabel } from '../utils/formatting.ts';
import { Button, Card, Checkbox, Notice, Segmented } from './ui.tsx';
import { inputClass } from './styles.ts';

interface Props {
  project: Project;
  resultA: ScenarioResult;
  resultB: ScenarioResult;
  onProject: (recipe: (p: Project) => Project) => void;
  fx: ExchangeRates | null;
}

function SavingsCell({ label, s, currency }: { label: string; s: SavingsResult; currency: string }) {
  const tone = s.status === 'savings' ? 'text-success' : s.status === 'increase' ? 'text-error' : 'text-muted';
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className={`num text-lg font-semibold ${tone}`}>
        {s.status === 'increase' ? '+' : ''}
        {formatMoney(Math.abs(s.net), currency)}
      </p>
      <p className="text-xs">
        <span className={tone}>{s.status === 'savings' ? 'Savings' : s.status === 'increase' ? 'Cost increase' : 'No cost difference'}</span>
        <span className="num text-muted"> · {s.pct === null ? 'percentage not applicable' : formatPercent(s.pct)}</span>
      </p>
    </div>
  );
}

export function ValueEngineering({ project, resultA, resultB, onProject, fx }: Props) {
  const a = project.scenarioA;
  const b = project.scenarioB as Scenario;
  const preset = PRESETS[a.presetId];
  const sameCurrency = a.market.currency === b.market.currency;
  const factor = sameCurrency ? 1 : convertCurrency(1, b.market.currency, a.market.currency, fx);
  const currency = a.market.currency;
  const setB = (recipe: (s: Scenario) => Scenario) => onProject((p) => (p.scenarioB ? { ...p, scenarioB: recipe(p.scenarioB) } : p));

  const ta = resultA.totals;
  const tbRaw = resultB.totals;
  const tb = tbRaw && factor ? { ...tbRaw, adjustedDirect: tbRaw.adjustedDirect * factor, tender: tbRaw.tender * factor, total: tbRaw.total * factor, taxTotal: tbRaw.taxTotal * factor, ohp: tbRaw.ohp * factor, contingency: tbRaw.contingency * factor, subtotal: tbRaw.subtotal * factor, baseDirect: tbRaw.baseDirect * factor, waste: tbRaw.waste * factor } : null;
  const summary = ta && tb ? compareTotals(ta, tb) : null;
  const diffs = diffLines(resultA.lines, resultB.lines);
  const inputDiffs = preset.inputs.filter((i) => a.inputs[i.id] !== b.inputs[i.id]);
  const effectiveB = project.ve.commercialLinked ? { ...b.commercial, ohpPct: a.commercial.ohpPct, contingencyPct: a.commercial.contingencyPct, tax: project.ve.mode === 'design' ? a.commercial.tax : b.commercial.tax } : b.commercial;
  const commercialDiffs = commercialDifferences(a.commercial, effectiveB);
  const fxRates = Object.values(b.rates).filter((r) => r.source === 'fx-converted' || r.source === 'missing').length;

  return (
    <Card className="p-4 sm:p-5" aria-labelledby="ve-title">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="ve-title" className="text-base font-semibold">
            Value Engineering Results
          </h2>
          <p className="text-xs text-muted">Potential cost savings — engineering verification required.</p>
        </div>
        <Segmented
          label="Comparison type"
          value={project.ve.mode}
          onChange={(mode) =>
            onProject((p) => ({ ...p, ve: { ...p.ve, mode }, scenarioB: mode === 'design' && p.scenarioB ? { ...p.scenarioB, market: { ...p.scenarioA.market }, rates: p.scenarioB.market.currency !== p.scenarioA.market.currency ? cloneScenario(p.scenarioA).rates : p.scenarioB.rates } : p.scenarioB }))
          }
          options={[
            { value: 'design', label: 'Design comparison' },
            { value: 'market', label: 'Market comparison' },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(['A', 'B'] as const).map((key) => {
          const s = key === 'A' ? a : b;
          return (
            <div key={key}>
              <label htmlFor={`ve-name-${key}`} className="block text-[13px] font-medium">
                Scenario {key} name
              </label>
              <input id={`ve-name-${key}`} className={inputClass()} value={s.name} onChange={(e) => onProject((p) => (key === 'A' ? { ...p, scenarioA: { ...p.scenarioA, name: e.target.value } } : p.scenarioB ? { ...p, scenarioB: { ...p.scenarioB, name: e.target.value } } : p))} />
            </div>
          );
        })}
        <div className="sm:col-span-2">
          <label htmlFor="ve-desc" className="block text-[13px] font-medium">
            Description of proposed changes
          </label>
          <input id="ve-desc" className={inputClass()} value={b.description} onChange={(e) => setB((s) => ({ ...s, description: e.target.value }))} placeholder="e.g. Substitute HDPE pipe for RCP" />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {preset.veExample && (
          <Button onClick={() => setB((s) => ({ ...applyPatch(cloneScenario(a), preset.veExample!.patch), name: s.name, description: preset.veExample!.description, market: s.market }))}>
            <FlaskConical className="size-4" aria-hidden /> Example: {preset.veExample.label}
          </Button>
        )}
        <Button onClick={() => setB((s) => ({ ...cloneScenario(a), name: s.name, description: '', market: project.ve.mode === 'market' ? s.market : a.market, rates: project.ve.mode === 'market' ? s.rates : cloneScenario(a).rates, commercial: project.ve.mode === 'market' ? s.commercial : cloneScenario(a).commercial }))}>
          <Undo2 className="size-4" aria-hidden /> Restore alternative to baseline
        </Button>
        <Button onClick={() => onProject((p) => (p.scenarioB ? { ...p, scenarioA: p.scenarioB, scenarioB: p.scenarioA } : p))}>
          <ArrowLeftRight className="size-4" aria-hidden /> Swap scenarios
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            if (window.confirm(`Replace the active estimate with "${b.name}"? The current baseline will be kept as Scenario B.`)) onProject((p) => (p.scenarioB ? { ...p, scenarioA: { ...p.scenarioB }, scenarioB: { ...p.scenarioA } } : p));
          }}
        >
          <CopyCheck className="size-4" aria-hidden /> Apply alternative as active estimate
        </Button>
      </div>
      <div className="mt-3">
        <Checkbox
          label="Keep both scenarios on the same commercial assumptions (OH&P and contingency)"
          description={project.ve.mode === 'design' ? 'Design comparisons also share the baseline tax settings.' : 'Each market applies its own tax settings.'}
          checked={project.ve.commercialLinked}
          onChange={(v) => onProject((p) => ({ ...p, ve: { ...p.ve, commercialLinked: v } }))}
        />
      </div>

      {preset.veExample && <div className="mt-3"><Notice icon={<TriangleAlert className="size-4" aria-hidden />}>{preset.veExample.warning}</Notice></div>}
      {commercialDiffs.length > 0 && <div className="mt-2"><Notice>This comparison includes commercial differences: {commercialDiffs.join('; ')}.</Notice></div>}
      {project.ve.mode === 'market' && (
        <div className="mt-2 space-y-2">
          <Notice>
            Market comparison: {countryName(a.market.country)} ({a.market.currency}) vs {countryName(b.market.country)} ({b.market.currency}). Engineering quantities stay identical unless you change them. A cheaper market is not automatically a better engineering or procurement decision.
          </Notice>
          {fxRates > 0 && <Notice tone="error">{fxRates} alternative rates are FX-converted or missing — they are not local market prices. Enter local rates for a meaningful comparison.</Notice>}
          {!sameCurrency && <p className="text-xs text-muted">{factor ? `Common reporting currency ${currency}: 1 ${b.market.currency} = ${formatNumber(factor, 6)} ${currency} (${fx?.sourceName}, ${fx?.date}).` : 'Exchange rate unavailable — common-currency totals cannot be shown.'}</p>}
        </div>
      )}

      {!resultB.valid && <div className="mt-3"><Notice tone="error">Scenario B has invalid inputs. Switch to “Editing: Scenario B” to fix them.</Notice></div>}

      <div className="mt-4 relative overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <caption className="sr-only">Side-by-side scenario comparison</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th scope="col" className="py-2">Item</th>
              <th scope="col" className="py-2 text-right">{a.name}</th>
              <th scope="col" className="py-2 text-right">{b.name}</th>
            </tr>
          </thead>
          <tbody>
            {inputDiffs.map((i) => (
              <tr key={i.id} className="border-b border-line/60">
                <th scope="row" className="py-1.5 text-left font-normal">{i.label}</th>
                <td className="num text-right">{a.inputs[i.id]} {unitLabel(i.unit)}</td>
                <td className="num text-right font-medium">{b.inputs[i.id]} {unitLabel(i.unit)}</td>
              </tr>
            ))}
            {a.options.pipeMaterial !== b.options.pipeMaterial && a.presetId === 'storm' && (
              <tr className="border-b border-line/60">
                <th scope="row" className="py-1.5 text-left font-normal">Pipe material</th>
                <td className="text-right">{PIPE_OPTIONS[a.options.pipeMaterial].label}</td>
                <td className="text-right font-medium">{PIPE_OPTIONS[b.options.pipeMaterial].label}</td>
              </tr>
            )}
            {[
              ['Adjusted direct cost', resultA.totals?.adjustedDirect, resultB.totals?.adjustedDirect],
              ['Tender amount (before contingency and tax)', resultA.totals?.tender, resultB.totals?.tender],
              ['Total estimated budget', resultA.totals?.total, resultB.totals?.total],
            ].map(([label, va, vb]) => (
              <tr key={label as string} className="border-b border-line/60">
                <th scope="row" className="py-1.5 text-left font-medium">{label}</th>
                <td className="num text-right">{typeof va === 'number' ? formatMoney(va, a.market.currency) : '—'}</td>
                <td className="num text-right">{typeof vb === 'number' ? formatMoney(vb, b.market.currency) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {summary ? (
        <>
          <p className={`mt-4 text-sm font-medium ${summary.total.status === 'savings' ? 'text-success' : summary.total.status === 'increase' ? 'text-error' : 'text-muted'}`}>{savingsLabel(summary.total)}</p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <SavingsCell label="Adjusted direct construction cost" s={summary.direct} currency={currency} />
            <SavingsCell label="Tender amount before tax" s={summary.tender} currency={currency} />
            <SavingsCell label="Total estimated project budget" s={summary.total} currency={currency} />
          </div>
          {!sameCurrency && <p className="mt-1 text-xs text-muted">Savings are expressed in {currency} using the exchange-rate snapshot.</p>}
        </>
      ) : (
        <p className="mt-4 text-sm text-muted">Savings are shown when both scenarios are valid{!sameCurrency ? ' and an exchange rate is available' : ''}.</p>
      )}

      {sameCurrency && diffs.some((d) => d.difference !== 0 || d.changes.length) && (
        <div className="mt-4 relative overflow-x-auto">
          <h3 className="mb-1 text-sm font-semibold">Line-item cost differences</h3>
          <table className="w-full min-w-[560px] text-xs">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                <th className="py-1.5">Item</th>
                <th className="text-right">Baseline</th>
                <th className="text-right">Alternative</th>
                <th className="text-right">Difference</th>
                <th className="pl-3">Changes</th>
              </tr>
            </thead>
            <tbody>
              {diffs.map((d) => (
                <tr key={d.id} className="border-b border-line/60">
                  <td className="py-1.5">{d.description}</td>
                  <td className="num text-right">{d.baseline === null ? '—' : formatMoney(d.baseline, currency)}</td>
                  <td className="num text-right">{d.alternative === null ? '—' : formatMoney(d.alternative, currency)}</td>
                  <td className={`num text-right ${d.difference < 0 ? 'text-success' : d.difference > 0 ? 'text-error' : ''}`}>{d.difference > 0 ? '+' : ''}{formatMoney(d.difference, currency)}</td>
                  <td className="pl-3 text-muted">{d.changes.join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted">A cheaper alternative is not necessarily technically equivalent. Both scenarios use pricing dataset {project.pricing.datasetVersion}.</p>
    </Card>
  );
}
