import { useMemo, useState } from 'react';
import { ChevronDown, Download, History, Lock, Plus, Sparkles, Trash2, Undo2 } from 'lucide-react';
import type { OptimizationMode, OptimizationRecommendation, OptimizationSettings, Project, Scenario, ScenarioResult, SupplierOffer, LifecycleOption } from '../types.ts';
import { PRESETS } from '../data/presets.ts';
import { getRateDefinition } from '../data/unitRates.ts';
import { applySelected, isCombinable, runOptimizer, STATUS_LABELS, type OptimizationRun } from '../utils/optimization.ts';
import { calculateScenario } from '../utils/calculations.ts';
import { lifecycleCost } from '../utils/lifecycleCost.ts';
import { applyPatch, cloneScenario } from '../utils/scenario.ts';
import { buildOptimizationCsv, downloadCsv, exportFilename } from '../utils/exportCsv.ts';
import { formatDate, formatMoney, formatNumber, formatPercent, makeId, unitLabel } from '../utils/formatting.ts';
import { parseNumber, validateRange } from '../utils/validation.ts';
import { Badge, Button, Card, Checkbox, Disclosure, Notice, Segmented, SelectField, TextField } from './ui.tsx';
import { inputClass } from './styles.ts';

interface Props {
  project: Project;
  resultA: ScenarioResult;
  onProject: (recipe: (p: Project) => Project) => void;
  datasetVersion: string;
  currencyDecimals: number;
  today: string;
  onCreateAlternative: (scenario: Scenario, description: string) => void;
}

const MODES: { value: OptimizationMode; label: string; help: string }[] = [
  { value: 'procurement', label: 'Procurement', help: 'Savings without changing the design or specified materials.' },
  { value: 'balanced', label: 'Balanced', help: 'Procurement plus waste, logistics and (if requested) design alternatives for review.' },
  { value: 'lifecycle', label: 'Lifecycle', help: 'Initial-cost opportunities plus a lifecycle cost comparison.' },
  { value: 'budget', label: 'Budget target', help: 'Tests whether a target budget is achievable without breaking constraints.' },
];

const STATUS_TONE: Record<OptimizationRecommendation['status'], 'sage' | 'warning' | 'error' | 'neutral' | 'terracotta'> = {
  'confirmed-cost-correction': 'sage',
  'specification-matched-procurement': 'sage',
  'conditional-efficiency': 'terracotta',
  'engineering-review-required': 'warning',
  'insufficient-information': 'neutral',
  rejected: 'error',
};

export function Optimizer({ project, resultA, onProject, datasetVersion, currencyDecimals, today, onCreateAlternative }: Props) {
  const scenario = project.scenarioA;
  const opt = project.optimization;
  const currency = scenario.market.currency;
  const [run, setRun] = useState<OptimizationRun | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const money = (v: number) => formatMoney(v, currency);
  const setOpt = (recipe: (o: Project['optimization']) => Project['optimization']) => onProject((p) => ({ ...p, optimization: recipe(p.optimization) }));
  const setSettings = (patch: Partial<OptimizationSettings>) => setOpt((o) => ({ ...o, settings: { ...o.settings, ...patch } }));
  const usedRates = [...new Set(resultA.lines.map((l) => l.rateId).filter((id): id is string => Boolean(id)))];
  const preset = PRESETS[scenario.presetId];
  const lastRunVersion = opt.history[0]?.datasetVersion;

  const execute = () => {
    const r = runOptimizer({ scenario, constraints: project.constraints, settings: opt.settings, offers: opt.offers, datasetVersion, currencyDecimals, today });
    setRun(r);
    setSelected(r.recommendations.filter((rec) => isCombinable(rec.status) && rec.estimatedSavings > 0 && r.steps.at(-1)!.includedIds.includes(rec.id)).map((rec) => rec.id));
  };

  const acceptSelected = () => {
    if (!run) return;
    const outcome = applySelected(scenario, run.recommendations, selected);
    if (outcome.applied.length === 0) return;
    if (!window.confirm(`Apply ${outcome.applied.length} recommendation(s) to the active estimate? The original is saved in optimization history.`)) return;
    onProject((p) => ({
      ...p,
      scenarioA: outcome.scenario,
      optimization: {
        ...p.optimization,
        history: [
          {
            id: makeId('opt'),
            date: new Date().toISOString(),
            mode: p.optimization.settings.mode,
            datasetVersion,
            acceptedTitles: run.recommendations.filter((r) => outcome.applied.includes(r.id)).map((r) => r.title),
            outstandingReviews: run.recommendations.filter((r) => r.status === 'engineering-review-required').map((r) => r.title),
            totalBefore: run.baselineTotal,
            totalAfter: calculateScenario(outcome.scenario, { currencyDecimals }).totals?.total ?? run.baselineTotal,
            scenarioBefore: cloneScenario(p.scenarioA),
          },
          ...p.optimization.history,
        ].slice(0, 20),
      },
    }));
    setRun(null);
  };

  const visible = run?.recommendations.filter((r) => !opt.dismissed.includes(r.id)) ?? [];

  return (
    <Card className="p-4 sm:p-5" aria-labelledby="optimizer-title">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="optimizer-title" className="flex items-center gap-2 text-base font-semibold">
          <Sparkles className="size-4 text-sage" aria-hidden /> SiteCost Optimizer
        </h2>
        <span className="text-xs text-muted">Reduce the cost of achieving the required outcome — not the outcome itself.</span>
      </div>
      {lastRunVersion && lastRunVersion !== datasetVersion && (
        <Notice tone="info">Updated market data may reveal new cost-saving opportunities. Review optimization results.</Notice>
      )}

      <div className="mt-3 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented label="Optimization mode" value={opt.settings.mode} onChange={(mode) => setSettings({ mode })} options={MODES.map((m) => ({ value: m.value, label: m.label }))} />
          <p className="text-xs text-muted">{MODES.find((m) => m.value === opt.settings.mode)?.help}</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SelectField id="opt-priority" label="Primary priority" value={opt.settings.priority} onChange={(v) => setSettings({ priority: v as OptimizationSettings['priority'] })} hint="Ranking preference only. Mandatory constraints always apply.">
            <option value="initial-cost">Lowest feasible initial cost</option>
            <option value="lowest-risk">Lowest procurement risk (verification burden)</option>
            <option value="lowest-waste">Lowest material waste</option>
            <option value="lifecycle-cost">Lowest lifecycle cost (where data supports it)</option>
          </SelectField>
          {opt.settings.mode === 'budget' && <TextField id="opt-budget" label={`Target budget (${currency}, incl. tax)`} value={opt.settings.budgetTarget} onChange={(v) => setSettings({ budgetTarget: v })} />}
          <TextField id="opt-uncertainty" label="Rate uncertainty for sensitivity (± %, user assumption)" value={opt.settings.uncertaintyPct} onChange={(v) => setSettings({ uncertaintyPct: v })} />
        </div>
        <Checkbox
          label="Evaluate engineering-sensitive design alternatives"
          description="Generates hypothetical alternatives (for example thinner layers or pipe substitution). They are never auto-approved."
          checked={opt.settings.includeDesignAlternatives}
          disabled={opt.settings.mode === 'procurement'}
          onChange={(v) => setSettings({ includeDesignAlternatives: v })}
        />
      </div>

      <div className="mt-4 rounded-lg border border-line px-3">
        <Disclosure title="Engineering constraints and locked parameters" badge={<Badge>{Object.values(project.constraints.inputs).filter((c) => c.locked || c.min).length + project.constraints.lockedRates.length + Number(project.constraints.lockPipeMaterial)}</Badge>}>
          <p className="mb-2 text-xs text-muted">Locked parameters and mandatory minimums are hard constraints the optimizer cannot violate.</p>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[460px] text-xs">
              <thead>
                <tr className="border-b border-line text-left text-muted"><th className="py-1">Input</th><th>Current</th><th>Lock</th><th>Mandatory minimum (SI)</th></tr>
              </thead>
              <tbody>
                {preset.inputs.map((i) => {
                  const c = project.constraints.inputs[i.id] ?? { locked: false, min: '' };
                  const setC = (patch: Partial<typeof c>) => onProject((p) => ({ ...p, constraints: { ...p.constraints, inputs: { ...p.constraints.inputs, [i.id]: { ...c, ...patch } } } }));
                  return (
                    <tr key={i.id} className="border-b border-line/60">
                      <td className="py-1">{i.label}</td>
                      <td className="num">{scenario.inputs[i.id]} {unitLabel(i.unit)}</td>
                      <td><input type="checkbox" aria-label={`Lock ${i.label}`} checked={c.locked} onChange={(e) => setC({ locked: e.target.checked })} /></td>
                      <td>
                        <input aria-label={`Mandatory minimum for ${i.label}`} className={`${inputClass(c.min !== '' && !parseNumber(c.min).ok)} num min-h-7 w-28`} value={c.min} onChange={(e) => setC({ min: e.target.value })} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {scenario.presetId === 'storm' && <div className="mt-2"><Checkbox label="Pipe material is a mandatory specification" checked={project.constraints.lockPipeMaterial} onChange={(v) => onProject((p) => ({ ...p, constraints: { ...p.constraints, lockPipeMaterial: v } }))} /></div>}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {usedRates.map((id) => (
              <Checkbox key={id} label={`Lock rate: ${getRateDefinition(id)?.description}`} checked={project.constraints.lockedRates.includes(id)} onChange={(v) => onProject((p) => ({ ...p, constraints: { ...p.constraints, lockedRates: v ? [...p.constraints.lockedRates, id] : p.constraints.lockedRates.filter((r) => r !== id) } }))} />
            ))}
          </div>
        </Disclosure>
        <Disclosure title="Supplier offers to compare" badge={<Badge>{opt.offers.length}</Badge>}>
          <p className="mb-2 text-xs text-muted">Enter real quotations you have received. SiteCost never invents supplier names, prices or delivery charges. Offers stay in this browser.</p>
          {opt.offers.map((o) => {
            const setO = (patch: Partial<SupplierOffer>) => setOpt((op) => ({ ...op, offers: op.offers.map((x) => (x.id === o.id ? { ...x, ...patch } : x)) }));
            return (
              <div key={o.id} className="mb-3 grid grid-cols-1 gap-2 rounded-lg bg-limestone p-3 sm:grid-cols-3">
                <SelectField id={`${o.id}-rate`} label="Item" value={o.rateId} onChange={(v) => setO({ rateId: v })}>
                  {usedRates.map((id) => <option key={id} value={id}>{getRateDefinition(id)?.description}</option>)}
                </SelectField>
                <TextField id={`${o.id}-supplier`} label="Supplier" value={o.supplier} onChange={(v) => setO({ supplier: v })} />
                <TextField id={`${o.id}-price`} label={`Unit price (${currency}/${unitLabel(getRateDefinition(o.rateId)?.unit ?? '')})`} value={o.unitPrice} onChange={(v) => setO({ unitPrice: v })} error={o.unitPrice && !validateRange(o.unitPrice, { label: 'Price', min: 0 }).ok ? 'Enter a non-negative price.' : undefined} />
                <TextField id={`${o.id}-delivery`} label="Delivery charge (total)" value={o.deliveryCharge} onChange={(v) => setO({ deliveryCharge: v })} />
                <TextField id={`${o.id}-expiry`} label="Quote expiry" type="date" value={o.quoteExpiry} onChange={(v) => setO({ quoteExpiry: v })} />
                <TextField id={`${o.id}-notes`} label="Notes" value={o.notes} onChange={(v) => setO({ notes: v })} />
                <Checkbox label="Product specification matches the project specification" checked={o.specificationMatched} onChange={(v) => setO({ specificationMatched: v })} />
                <Checkbox label="Commercial scope matches (delivery, installation, taxes)" checked={o.scopeMatched} onChange={(v) => setO({ scopeMatched: v })} />
                <Button variant="danger" className="justify-self-start" onClick={() => setOpt((op) => ({ ...op, offers: op.offers.filter((x) => x.id !== o.id) }))}>
                  <Trash2 className="size-4" aria-hidden /> Remove offer
                </Button>
              </div>
            );
          })}
          <Button disabled={usedRates.length === 0} onClick={() => setOpt((o) => ({ ...o, offers: [...o.offers, { id: makeId('offer'), rateId: usedRates[0], supplier: '', unitPrice: '', deliveryCharge: '', specificationMatched: false, scopeMatched: false, quoteExpiry: '', notes: '' }] }))}>
            <Plus className="size-4" aria-hidden /> Add supplier offer
          </Button>
        </Disclosure>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" onClick={execute}>
          <Sparkles className="size-4" aria-hidden /> Run optimizer
        </Button>
        {run?.ok && (
          <Button onClick={() => downloadCsv(exportFilename('Optimization_Report', project.name), buildOptimizationCsv(project, scenario, run))}>
            <Download className="size-4" aria-hidden /> Export optimization CSV
          </Button>
        )}
      </div>

      {run && !run.ok && <div className="mt-3"><Notice tone="error">{run.message}</Notice></div>}
      {run?.ok && (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {run.steps.map((s, i) => (
              <div key={s.label} className={`rounded-lg border p-3 ${i === run.steps.length - 1 ? 'border-sage bg-sage-soft/50' : 'border-line'}`}>
                <p className="text-xs text-muted">{s.label}</p>
                <p className="num text-base font-semibold">{money(s.total)}</p>
                {i > 0 && <p className="num text-xs text-muted">{run.steps[0].total - s.total > 0 ? `−${money(run.steps[0].total - s.total)}` : "No change"}</p>}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">
            Engineering-sensitive opportunities (excluded from totals, review required): <span className="num">{money(run.engineeringReviewSavings)}</span> · Rejected alternatives: {run.rejectedCount}. All combined figures come from full recalculation, so overlapping savings are not double-counted.
          </p>
          {run.budget && (
            <Notice tone={run.budget.achievable ? 'success' : 'warning'}>
              Target {money(run.budget.target)} · original gap {money(run.budget.originalGap)} · remaining gap after compatible opportunities <strong>{money(run.budget.remainingGap)}</strong>. {run.budget.message}
            </Notice>
          )}
          {run.notes.map((n) => <p key={n} className="text-xs text-muted">{n}</p>)}

          {visible.length === 0 && <p className="text-sm text-muted">No opportunities were identified for this estimate with the information provided.</p>}
          <ul className="space-y-3">
            {visible.map((rec) => (
              <RecommendationCard
                key={rec.id}
                rec={rec}
                money={money}
                selected={selected.includes(rec.id)}
                onSelect={(v) => setSelected(v ? [...selected.filter((id) => !rec.conflictingRecommendationIds.includes(id)), rec.id] : selected.filter((id) => id !== rec.id))}
                savedForReview={opt.savedForReview.includes(rec.id)}
                onDismiss={() => setOpt((o) => ({ ...o, dismissed: [...o.dismissed, rec.id] }))}
                onSaveReview={() => setOpt((o) => ({ ...o, savedForReview: o.savedForReview.includes(rec.id) ? o.savedForReview : [...o.savedForReview, rec.id] }))}
                onCompare={() => onCreateAlternative(applyPatch(scenario, rec.patch), `${rec.title} (${STATUS_LABELS[rec.status]})`)}
                onLock={() =>
                  onProject((p) => ({
                    ...p,
                    constraints: {
                      ...p.constraints,
                      inputs: { ...p.constraints.inputs, ...Object.fromEntries(rec.touches.filter((t) => t.startsWith('input:')).map((t) => [t.slice(6), { ...(p.constraints.inputs[t.slice(6)] ?? { min: '' }), locked: true }])) },
                      lockedRates: [...new Set([...p.constraints.lockedRates, ...rec.touches.filter((t) => t.startsWith('rate:')).map((t) => t.slice(5))])],
                      lockPipeMaterial: p.constraints.lockPipeMaterial || rec.touches.includes('option:pipeMaterial'),
                    },
                  }))
                }
              />
            ))}
          </ul>
          {opt.dismissed.length > 0 && (
            <Button variant="ghost" className="text-muted" onClick={() => setOpt((o) => ({ ...o, dismissed: [] }))}>
              Show {opt.dismissed.length} dismissed recommendation(s)
            </Button>
          )}
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            <Button variant="primary" disabled={selected.length === 0} onClick={acceptSelected}>
              Accept {selected.length} selected
            </Button>
            <Button disabled={!run.optimizedScenario} onClick={() => run.optimizedScenario && onCreateAlternative(run.optimizedScenario, 'Optimized scenario (compatible opportunities, pending confirmation)')}>
              Compare optimized scenario in Value Engineering
            </Button>
          </div>
        </div>
      )}

      <div className="mt-5 rounded-lg border border-line px-3">
        <Disclosure title="Lifecycle cost analysis" defaultOpen={opt.settings.mode === 'lifecycle'}>
          <LifecycleAnalysis project={project} onProject={onProject} money={money} totalA={resultA.totals?.total ?? null} />
        </Disclosure>
        <Disclosure title="Optimization history" badge={<Badge>{opt.history.length}</Badge>}>
          {opt.history.length === 0 ? (
            <p className="text-xs text-muted">No optimizations have been applied yet.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {opt.history.map((h, i) => (
                <li key={h.id} className="rounded-lg bg-limestone p-2.5">
                  <p className="flex items-center gap-1.5 font-medium"><History className="size-3.5" aria-hidden /> {formatDate(h.date)} · {h.mode} · dataset {h.datasetVersion}</p>
                  <p className="num mt-1">{money(h.totalBefore)} → {money(h.totalAfter)}</p>
                  <p className="mt-1 text-muted">Accepted: {h.acceptedTitles.join('; ')}</p>
                  {h.outstandingReviews.length > 0 && <p className="text-warning">Outstanding engineering reviews: {h.outstandingReviews.join('; ')}</p>}
                  <Button
                    variant="ghost"
                    className="mt-1 -ml-2"
                    onClick={() => {
                      if (window.confirm('Restore the estimate as it was before this optimization? Later optimization entries are removed.')) onProject((p) => ({ ...p, scenarioA: cloneScenario(h.scenarioBefore), optimization: { ...p.optimization, history: p.optimization.history.slice(i + 1) } }));
                    }}
                  >
                    <Undo2 className="size-3.5" aria-hidden /> {i === 0 ? 'Undo this optimization' : 'Restore estimate before this optimization'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Disclosure>
      </div>
    </Card>
  );
}

function RecommendationCard({ rec, money, selected, onSelect, savedForReview, onDismiss, onSaveReview, onCompare, onLock }: { rec: OptimizationRecommendation; money: (v: number) => string; selected: boolean; onSelect: (v: boolean) => void; savedForReview: boolean; onDismiss: () => void; onSaveReview: () => void; onCompare: () => void; onLock: () => void }) {
  const [open, setOpen] = useState(false);
  const combinable = isCombinable(rec.status) && rec.estimatedSavings > 0;
  const list = (title: string, items: string[]) => items.length > 0 && (<div><p className="font-medium">{title}</p><ul className="list-disc pl-4 text-muted">{items.map((x) => <li key={x}>{x}</li>)}</ul></div>);
  return (
    <li className="rounded-[var(--radius-card)] border border-line p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{rec.title}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Badge tone={STATUS_TONE[rec.status]}>{STATUS_LABELS[rec.status]}</Badge>
            <Badge>Level {rec.level}</Badge>
            {rec.paretoEfficient && <Badge tone="sage">Non-dominated</Badge>}
            {rec.robustUnderSensitivity === false && rec.estimatedSavings > 0 && <Badge tone="warning">Savings disappear under rate uncertainty</Badge>}
            {savedForReview && <Badge tone="warning">Saved for engineering review</Badge>}
          </div>
        </div>
        <div className="text-right">
          <p className={`num text-base font-semibold ${rec.estimatedSavings > 0 ? 'text-success' : rec.estimatedSavings < 0 ? 'text-error' : 'text-muted'}`}>{rec.estimatedSavings >= 0 ? '' : '+'}{money(Math.abs(rec.estimatedSavings))}</p>
          <p className="num text-xs text-muted">{rec.estimatedSavings < 0 ? 'cost increase' : 'potential savings'} · {rec.savingsPercentage === null ? 'n/a' : formatPercent(rec.savingsPercentage, 2)}</p>
        </div>
      </div>
      <p className="mt-2 text-[13px] text-muted">{rec.description}</p>
      <p className="num mt-1 text-xs">Project total {money(rec.baselineCost)} → {money(rec.alternativeCost)}</p>
      {rec.affectedConstraints.length > 0 && <p className="mt-1 text-xs text-error">Constraint: {rec.affectedConstraints.join(' ')}</p>}
      <button type="button" className="mt-2 flex items-center gap-1 text-xs font-medium text-sage" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden /> {open ? 'Hide' : 'Inspect'} details and calculation
      </button>
      {open && (
        <div className="mt-2 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          {list('Calculation', rec.calculation)}
          {list('Preserved requirements', rec.preservedConstraints)}
          {list('Missing verification / required action', rec.missingVerification)}
          {list('Potential disadvantages', rec.disadvantages)}
          {list('Assumptions', rec.assumptions)}
          {list('Evidence', rec.sourceReferences.length ? rec.sourceReferences : ['No external evidence — based on the estimate inputs.'])}
          {rec.sensitivityRange && <p>Sensitivity (market rates ± uncertainty, quotes fixed): <span className="num">{money(rec.sensitivityRange[0])} to {money(rec.sensitivityRange[1])}</span></p>}
          {rec.conflictingRecommendationIds.length > 0 && <p className="text-warning">Mutually exclusive with {rec.conflictingRecommendationIds.length} other recommendation(s) affecting the same parameter.</p>}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {combinable && <Checkbox label="Include when accepting" checked={selected} onChange={onSelect} />}
        {rec.status !== 'rejected' && <Button variant="ghost" onClick={onCompare}>Compare in Value Engineering{rec.requiresEngineeringReview ? ' (hypothetical)' : ''}</Button>}
        {rec.requiresEngineeringReview && <Button variant="ghost" onClick={onSaveReview}>Save for engineering review</Button>}
        {rec.touches.length > 0 && <Button variant="ghost" onClick={onLock}><Lock className="size-3.5" aria-hidden /> Lock affected parameter</Button>}
        <Button variant="ghost" className="text-muted" onClick={onDismiss}>Dismiss</Button>
      </div>
    </li>
  );
}

function LifecycleAnalysis({ project, onProject, money, totalA }: { project: Project; onProject: Props['onProject']; money: (v: number) => string; totalA: number | null }) {
  const lc = project.optimization.lifecycle;
  const setLc = (patch: Partial<typeof lc>) => onProject((p) => ({ ...p, optimization: { ...p.optimization, lifecycle: { ...p.optimization.lifecycle, ...patch } } }));
  const setOption = (key: 'a' | 'b', patch: Partial<LifecycleOption>) => setLc({ [key]: { ...lc[key], ...patch } });
  const computed = useMemo(() => {
    const years = validateRange(lc.analysisYears, { label: 'Analysis period', min: 1, max: 200, integer: true });
    const rate = validateRange(lc.discountRatePct, { label: 'Discount rate', min: 0, max: 50 });
    if (!years.ok || !rate.ok) return { error: !years.ok ? years.error : (rate as { error: string }).error };
    const build = (o: LifecycleOption) => {
      const initial = parseNumber(o.initialCost);
      if (!initial.ok) return null;
      const num = (raw: string) => (raw.trim() === '' ? 0 : parseNumber(raw).ok ? Number(raw) : Number.NaN);
      const maint = num(o.annualMaintenance);
      const repYear = num(o.replacementYear);
      const repCost = num(o.replacementCost);
      const residual = num(o.residualValue);
      if ([maint, repYear, repCost, residual].some((v) => !Number.isFinite(v) || v < 0)) return null;
      return lifecycleCost({ initialCost: initial.value, annualMaintenance: maint, replacements: repYear > 0 ? [{ year: Math.round(repYear), cost: repCost }] : [], residualValue: residual }, years.value, rate.value);
    };
    return { a: build(lc.a), b: build(lc.b) };
  }, [lc]);
  const fields: [keyof LifecycleOption, string][] = [['label', 'Name'], ['initialCost', 'Initial construction cost'], ['annualMaintenance', 'Annual maintenance cost'], ['replacementYear', 'Replacement year (optional)'], ['replacementCost', 'Replacement cost'], ['residualValue', 'Residual value at end of period']];
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-muted">Enter traceable or user-confirmed assumptions only. SiteCost does not invent maintenance costs, service lives or replacement schedules. Use real (inflation-adjusted) costs with a real discount rate, or nominal with nominal — do not mix.</p>
      <div className="grid grid-cols-2 gap-3 sm:w-1/2">
        <TextField id="lc-years" label="Analysis period (years)" value={lc.analysisYears} onChange={(v) => setLc({ analysisYears: v })} />
        <TextField id="lc-rate" label="Discount rate (%)" value={lc.discountRatePct} onChange={(v) => setLc({ discountRatePct: v })} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(['a', 'b'] as const).map((key) => (
          <div key={key} className="space-y-2 rounded-lg bg-limestone p-3">
            {fields.map(([field, label]) => <TextField key={field} id={`lc-${key}-${field}`} label={label} value={lc[key][field]} onChange={(v) => setOption(key, { [field]: v })} />)}
            {key === 'a' && totalA !== null && <Button variant="ghost" className="-ml-2" onClick={() => setOption('a', { initialCost: totalA.toFixed(2) })}>Use current estimate total</Button>}
          </div>
        ))}
      </div>
      {'error' in computed ? (
        <Notice tone="error">{computed.error}</Notice>
      ) : computed.a && computed.b ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[['A', lc.a.label, computed.a], ['B', lc.b.label, computed.b]].map(([k, label, r]) => {
            const res = r as NonNullable<typeof computed.a>;
            return (
              <div key={k as string} className="rounded-lg border border-line p-3 text-xs">
                <p className="font-medium">{label as string}</p>
                <p className="num text-base font-semibold">{money(res.lifecycleCost)}</p>
                <p className="num text-muted">Initial {money(res.initialCost)} + PV maintenance {money(res.pvMaintenance)} + PV replacements {money(res.pvReplacements)} − PV residual {money(res.pvResidual)}</p>
              </div>
            );
          })}
          <div className="rounded-lg border border-sage bg-sage-soft/50 p-3 text-xs">
            <p className="font-medium">Lifecycle difference (A − B)</p>
            <p className="num text-base font-semibold">{money(computed.a.lifecycleCost - computed.b.lifecycleCost)}</p>
            <p className="text-muted">{computed.a.lifecycleCost > computed.b.lifecycleCost ? `${lc.b.label} has the lower lifecycle cost under these assumptions${Number(lc.b.initialCost) > Number(lc.a.initialCost) ? ', despite a higher initial cost' : ''}.` : computed.a.lifecycleCost < computed.b.lifecycleCost ? `${lc.a.label} has the lower lifecycle cost under these assumptions.` : 'Equal lifecycle cost.'} {formatNumber(Number(lc.analysisYears), 0)}-year analysis.</p>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">Enter an initial cost for both alternatives. Without lifecycle data, recommendations are based on initial cost only.</p>
      )}
    </div>
  );
}
