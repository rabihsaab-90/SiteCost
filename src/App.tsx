import { useEffect, useMemo, useState } from 'react';
import { Download, GitCompareArrows, Info, Sparkles, TriangleAlert, X } from 'lucide-react';
import type { CommercialSettings as Commercial, EstimateTotals, MarketConfig, PresetId, Scenario } from './types.ts';
import { useProject, type ScenarioKey } from './hooks/useProject.ts';
import { useMarketData } from './hooks/useMarketData.ts';
import { PRESETS } from './data/presets.ts';
import { DISCLAIMER } from './data/engineeringConstants.ts';
import { calculateScenario } from './utils/calculations.ts';
import { cloneScenario, createScenario, snapshotFromScenario } from './utils/scenario.ts';
import { applyMarketChange, type MarketChangeOptions } from './utils/localization.ts';
import { buildComparisonCsv, buildScheduleCsv, downloadCsv, exportFilename } from './utils/exportCsv.ts';
import { convertCurrency } from './utils/pricing.ts';
import { currencyDecimals, formatMoney, todayIso } from './utils/formatting.ts';
import { Header } from './components/Header.tsx';
import { PresetSelector } from './components/PresetSelector.tsx';
import { ProjectInputs } from './components/ProjectInputs.tsx';
import { MarketPanel } from './components/MarketPanel.tsx';
import { CommercialSettings } from './components/CommercialSettings.tsx';
import { Schematic } from './components/Schematic.tsx';
import { QuantityTable } from './components/QuantityTable.tsx';
import { MarketPricing } from './components/MarketPricing.tsx';
import { BidSummary, CostChart } from './components/BidSummary.tsx';
import { ValueEngineering } from './components/ValueEngineering.tsx';
import { Optimizer } from './components/Optimizer.tsx';
import { PrintReport } from './components/PrintReport.tsx';
import { Button, Notice, Segmented } from './components/ui.tsx';

/** Keeps the most recent valid totals so an incomplete estimate can show clearly labelled stale figures. */
function useLastValid(totals: EstimateTotals | null): EstimateTotals | null {
  const [last, setLast] = useState<EstimateTotals | null>(totals);
  if (totals && totals !== last) setLast(totals);
  return last;
}

const LOAD_MESSAGES = {
  corrupt: 'Saved project data was unreadable, so a fresh default estimate was loaded.',
  outdated: 'Saved project data used an older format and could not be restored, so a fresh default estimate was loaded.',
  unavailable: 'Browser storage is unavailable. SiteCost works normally, but this project will not be saved when you close the page.',
} as const;

export default function App() {
  const { project, update, updateScenario, clearAll, saveStatus, loadStatus } = useProject();
  const [editing, setEditing] = useState<ScenarioKey>('A');
  const [sourceRateId, setSourceRateId] = useState<string | null>(null);
  const [showOptimizer, setShowOptimizer] = useState(false);
  const [loadNotice, setLoadNotice] = useState(loadStatus in LOAD_MESSAGES);
  const today = todayIso();
  const A = project.scenarioA;
  const B = project.ve.enabled ? project.scenarioB : null;
  const data = useMarketData([A.market.country, B?.market.country ?? A.market.country]);
  const decA = currencyDecimals(A.market.currency);
  const decB = currencyDecimals(B?.market.currency ?? A.market.currency);
  const datasetVersion = data.manifest?.datasetVersion ?? project.pricing.datasetVersion;

  // Linked Value Engineering: Scenario B uses the baseline OH&P and contingency (and tax for design comparisons).
  const commercialB: Commercial | undefined = useMemo(() => {
    if (!B || !project.ve.commercialLinked) return undefined;
    return { ...B.commercial, ohpPct: A.commercial.ohpPct, contingencyPct: A.commercial.contingencyPct, tax: project.ve.mode === 'design' ? A.commercial.tax : B.commercial.tax };
  }, [A.commercial, B, project.ve.commercialLinked, project.ve.mode]);

  const resultA = useMemo(() => calculateScenario(A, { currencyDecimals: decA }), [A, decA]);
  const resultB = useMemo(() => (B ? calculateScenario(B, { currencyDecimals: decB, commercial: commercialB }) : null), [B, decB, commercialB]);
  const lastValidA = useLastValid(resultA.totals);
  const lastValidB = useLastValid(resultB?.totals ?? null);

  // New projects adopt the latest validated dataset; existing estimates stay locked to their snapshot.
  useEffect(() => {
    if (data.manifest && project.pricing.datasetVersion === 'bundled') {
      const fx = data.fx ? { date: data.fx.date, source: data.fx.sourceName, rates: data.fx.rates } : null;
      update((p) => ({ ...p, pricing: snapshotFromScenario(p.scenarioA, data.manifest!.datasetVersion, fx) }));
    }
  }, [data.manifest, data.fx, project.pricing.datasetVersion, update]);

  const editingKey: ScenarioKey = editing === 'B' && B ? 'B' : 'A';
  const scenario = editingKey === 'B' && B ? B : A;
  const result = editingKey === 'B' && resultB ? resultB : resultA;
  const onScenario = (recipe: (s: Scenario) => Scenario) => updateScenario(editingKey, recipe);
  const prefix = `scenario-${editingKey.toLowerCase()}`;
  const linked = editingKey === 'B' && project.ve.commercialLinked;
  const shownCommercial = editingKey === 'B' && commercialB ? commercialB : scenario.commercial;
  const exportBlocked = !resultA.valid || (B !== null && resultB !== null && !resultB.valid);

  const switchPreset = (id: PresetId) => {
    if (id === A.presetId) return;
    if (project.ve.enabled && !window.confirm('Switching preset turns off the value engineering comparison. Your current preset is kept as a local draft. Continue?')) return;
    update((p) => {
      const drafts = { ...p.drafts, [p.scenarioA.presetId]: p.scenarioA };
      const draft = p.drafts[id];
      const next = draft ? cloneScenario(draft) : { ...createScenario(id, p.scenarioA.market, p.scenarioA.name), commercial: cloneScenario(p.scenarioA).commercial };
      return { ...p, drafts, scenarioA: next, ve: { ...p.ve, enabled: false }, scenarioB: null };
    });
    setEditing('A');
  };

  const toggleVe = (enabled: boolean) => {
    update((p) => {
      const reuse = p.scenarioB && p.scenarioB.presetId === p.scenarioA.presetId;
      return { ...p, ve: { ...p.ve, enabled }, scenarioB: enabled ? (reuse ? p.scenarioB : { ...cloneScenario(p.scenarioA), name: 'Proposed Alternative', description: '' }) : p.scenarioB };
    });
    if (!enabled) setEditing('A');
  };

  const createAlternative = (alt: Scenario, description: string) => {
    update((p) => ({ ...p, scenarioB: { ...cloneScenario(alt), name: 'Optimized Alternative', description }, ve: { ...p.ve, enabled: true, mode: 'design' } }));
    setTimeout(() => document.getElementById('value-engineering')?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  const createRegional = (market: MarketConfig, options: MarketChangeOptions) => {
    update((p) => ({ ...p, scenarioB: { ...applyMarketChange(cloneScenario(p.scenarioA), market, options, data.fx, data.datasets[market.country]), name: `${market.country} regional estimate`, description: 'Identical quantities in a different market' }, ve: { ...p.ve, enabled: true, mode: 'market' } }));
    setEditing('B');
  };

  const exportSchedule = () => {
    if (!resultA.valid) return;
    downloadCsv(exportFilename(`${PRESETS[A.presetId].shortTitle}_Estimate`, project.name), buildScheduleCsv(project, A, resultA));
  };
  const exportComparison = () => {
    if (!B || !resultB?.valid || !resultA.valid) return;
    downloadCsv(exportFilename('Value_Engineering_Comparison', project.name), buildComparisonCsv(project, A, resultA, B, resultB, convertCurrency(1, B.market.currency, A.market.currency, data.fx)));
  };

  return (
    <>
      <div className="min-h-screen pb-20 lg:pb-0 print:hidden">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">
          Skip to estimate
        </a>
        <Header
          projectName={project.name}
          onRename={(name) => update((p) => ({ ...p, name }))}
          saveStatus={saveStatus}
          exportDisabled={exportBlocked}
          exportLabel="Export CSV"
          onExport={exportSchedule}
          onPrint={() => window.print()}
          onReset={() => {
            if (window.confirm(`Reset “${PRESETS[A.presetId].title}” to its default dimensions, rates and settings? Custom items for this preset will be removed.`)) {
              update((p) => ({ ...p, scenarioA: createScenario(p.scenarioA.presetId, p.scenarioA.market, p.scenarioA.name), scenarioB: null, ve: { ...p.ve, enabled: false } }));
              setEditing('A');
            }
          }}
          onClear={() => {
            if (window.confirm('Delete all locally saved SiteCost project data, including drafts, supplier quotations and optimization history? This cannot be undone.')) {
              clearAll(data.manifest?.datasetVersion ?? 'bundled');
              setEditing('A');
            }
          }}
        />

        <main id="main" className="mx-auto max-w-[1680px] px-4 py-5 sm:px-6">
          {loadNotice && loadStatus in LOAD_MESSAGES && (
            <div className="mb-4 flex items-start gap-2">
              <div className="flex-1">
                <Notice icon={<Info className="size-4" aria-hidden />}>{LOAD_MESSAGES[loadStatus as keyof typeof LOAD_MESSAGES]}</Notice>
              </div>
              <Button variant="ghost" aria-label="Dismiss message" onClick={() => setLoadNotice(false)}>
                <X className="size-4" aria-hidden />
              </Button>
            </div>
          )}

          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold tracking-tight sm:text-[22px]">Quantity Takeoff &amp; Cost Estimator</h1>
              <p className="text-sm text-muted">From engineering dimensions to confident cost estimates.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={project.ve.enabled ? 'primary' : 'secondary'} aria-pressed={project.ve.enabled} onClick={() => toggleVe(!project.ve.enabled)}>
                <GitCompareArrows className="size-4" aria-hidden /> Value Engineering — Design vs. Cost
              </Button>
              <Button variant={showOptimizer ? 'primary' : 'secondary'} aria-pressed={showOptimizer} onClick={() => { setShowOptimizer(!showOptimizer); if (!showOptimizer) setTimeout(() => document.getElementById('optimizer')?.scrollIntoView({ behavior: 'smooth' }), 50); }}>
                <Sparkles className="size-4" aria-hidden /> Optimize Project
              </Button>
            </div>
          </div>

          <PresetSelector value={A.presetId} onChange={switchPreset} />

          {B && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-sage/30 bg-sage-soft/50 px-3 py-2">
              <span className="text-[13px] font-medium">Editing</span>
              <Segmented<ScenarioKey>
                label="Scenario being edited"
                value={editingKey}
                onChange={setEditing}
                options={[
                  { value: 'A', label: `A · ${A.name}` },
                  { value: 'B', label: `B · ${B.name}` },
                ]}
              />
              <span className="num ml-auto text-xs text-muted">
                A {resultA.totals ? formatMoney(resultA.totals.total, A.market.currency) : 'incomplete'} · B {resultB?.totals ? formatMoney(resultB.totals.total, B.market.currency) : 'incomplete'}
              </span>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)_minmax(290px,340px)]">
            <div className="space-y-4">
              <ProjectInputs scenario={scenario} onChange={onScenario} errors={result.errors} system={project.units} scenarioLabel={editingKey === 'B' ? 'Scenario B' : 'Scenario A'} />
              <MarketPanel project={project} scenario={scenario} onScenario={onScenario} onProject={update} data={data} marketLocked={editingKey === 'B' && project.ve.mode === 'design'} onCreateRegional={createRegional} prefix={prefix} />
              <CommercialSettings
                scenario={scenario}
                commercial={shownCommercial}
                onChange={(recipe) => onScenario((s) => ({ ...s, commercial: recipe(s.commercial) }))}
                errors={result.errors}
                prefix={prefix}
                markupsLocked={linked}
                taxLocked={linked && project.ve.mode === 'design'}
                linkedNote={linked ? 'Linked to the baseline commercial assumptions for a fair comparison. Unlock them in the Value Engineering panel.' : undefined}
              />
            </div>

            <div className="min-w-0 space-y-4 md:order-none">
              <Schematic scenario={scenario} system={project.units} />
              {result.warnings.filter((w) => w.id !== 'empty').map((w) => (
                <Notice key={w.id} tone={w.severity === 'warning' ? 'warning' : 'info'} icon={w.severity === 'warning' ? <TriangleAlert className="size-4" aria-hidden /> : <Info className="size-4" aria-hidden />}>
                  {w.message}
                </Notice>
              ))}
              <QuantityTable scenario={scenario} result={result} onChange={onScenario} system={project.units} pricingLocked={project.pricingLocked} today={today} onOpenSource={setSourceRateId} prefix={prefix} />
              <MarketPricing project={project} scenario={scenario} result={result} data={data} onScenario={onScenario} onProject={update} sourceRateId={sourceRateId} onCloseSource={() => setSourceRateId(null)} />
            </div>

            <aside id="summary" className="space-y-4 md:col-span-2 lg:col-span-1" aria-label="Estimate summary">
              <div className="space-y-4 lg:sticky lg:top-4">
                <BidSummary result={result} lastValid={editingKey === 'B' ? lastValidB : lastValidA} currency={scenario.market.currency} system={project.units} title={B ? `Bid Summary — ${scenario.name}` : 'Bid Summary'} />
                <CostChart result={result} currency={scenario.market.currency} />
              </div>
            </aside>
          </div>

          {B && resultB && (
            <div id="value-engineering" className="mt-6 space-y-2">
              <ValueEngineering project={project} resultA={resultA} resultB={resultB} onProject={update} fx={data.fx} />
              <Button onClick={exportComparison} disabled={!resultA.valid || !resultB.valid}>
                <Download className="size-4" aria-hidden /> Export comparison CSV
              </Button>
            </div>
          )}

          {showOptimizer && (
            <div id="optimizer" className="mt-6">
              <Optimizer project={project} resultA={resultA} onProject={update} datasetVersion={datasetVersion} currencyDecimals={decA} today={today} onCreateAlternative={createAlternative} />
            </div>
          )}

          <footer className="mt-8 grid grid-cols-1 gap-4 border-t border-line pt-6 text-xs text-muted md:grid-cols-3">
            <div>
              <h2 className="mb-1 text-sm font-semibold text-ink">Engineering limitations — {PRESETS[A.presetId].title}</h2>
              <ul className="list-disc space-y-1 pl-4">
                {PRESETS[A.presetId].limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
            <div>
              <h2 className="mb-1 text-sm font-semibold text-ink">Pricing information</h2>
              <p>Built-in unit rates are illustrative Ontario estimating assumptions, not market-verified quotations. Official price indexes from Statistics Canada and the US Bureau of Labor Statistics are retrieved weekly and shown as context only. All calculations run locally; no project data leaves your browser.</p>
            </div>
            <div>
              <h2 className="mb-1 text-sm font-semibold text-ink">Disclaimer</h2>
              <p>{DISCLAIMER}</p>
            </div>
          </footer>
        </main>

        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/95 px-4 py-2 backdrop-blur lg:hidden">
          <a href="#summary" className="flex items-center justify-between gap-3">
            <span className="text-xs text-muted">{result.totals ? 'Total estimated budget' : 'Estimate incomplete'}</span>
            <span className="num text-base font-semibold text-sage">{result.totals ? formatMoney(result.totals.total, scenario.market.currency) : '—'}</span>
          </a>
        </div>
      </div>
      <PrintReport project={project} resultA={resultA} resultB={resultB} />
    </>
  );
}
