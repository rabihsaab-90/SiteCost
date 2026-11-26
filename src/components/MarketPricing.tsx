import { useMemo, useState } from 'react';
import { BellRing, Database, Lock, LockOpen, TrendingUp, WifiOff } from 'lucide-react';
import type { CountryDataset, IndexSeries, PricingStrategy, Project, Scenario, ScenarioResult } from '../types.ts';
import type { MarketData } from '../hooks/useMarketData.ts';
import { getRateDefinition, ILLUSTRATIVE_LABEL, RATE_LIBRARY } from '../data/unitRates.ts';
import { calculateScenario } from '../utils/calculations.ts';
import { cloneScenario, snapshotFromScenario } from '../utils/scenario.ts';
import { resolveRates, withStrategy } from '../utils/localization.ts';
import { BASIS_LABELS, diffAgainstDataset, isIndexStale, resolveMarketRate, summarizeIndex } from '../utils/pricing.ts';
import { currencyDecimals, formatDate, formatMoney, formatNumber, formatPercent } from '../utils/formatting.ts';
import { Badge, Button, Card, Checkbox, Modal, Notice, SectionHeading, Segmented } from './ui.tsx';

interface Props {
  project: Project;
  scenario: Scenario;
  result: ScenarioResult;
  data: MarketData;
  onScenario: (recipe: (s: Scenario) => Scenario) => void;
  onProject: (recipe: (p: Project) => Project) => void;
  sourceRateId: string | null;
  onCloseSource: () => void;
}

function relevantIndexes(dataset: CountryDataset | undefined, rateId: string): IndexSeries[] {
  return dataset?.indexes.filter((s) => s.relevantMaterials.includes(rateId)) ?? [];
}

export function MarketPricing({ project, scenario, result, data, onScenario, onProject, sourceRateId, onCloseSource }: Props) {
  const [reviewOpen, setReviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const dataset = data.datasets[scenario.market.country];
  const decimals = currencyDecimals(scenario.market.currency);
  const resolved = useMemo(() => resolveRates(dataset, scenario.market, 'typical'), [dataset, scenario.market]);
  const usedRateIds = new Set(result.lines.map((l) => l.rateId).filter((id): id is string => Boolean(id)));
  const withRange = resolved.filter((r) => r.hasRange && usedRateIds.has(r.rateId));
  const illustrativeUsed = resolved.filter((r) => r.isIllustrative && usedRateIds.has(r.rateId)).length;
  const notice = resolved.find((r) => usedRateIds.has(r.rateId) && r.notice)?.notice;
  const manifestVersion = data.manifest?.datasetVersion;
  const newPricing = Boolean(manifestVersion && project.pricing.datasetVersion !== manifestVersion && project.pricing.datasetVersion !== 'bundled');
  const latestIndex = dataset?.indexes.flatMap((s) => s.points.slice(-1)).map((p) => p.period).sort().at(-1);

  const datasetValues = useMemo(() => Object.fromEntries(resolveRates(dataset, scenario.market, scenario.pricingStrategy).filter((r) => r.value !== null).map((r) => [r.rateId, r.value as number])), [dataset, scenario.market, scenario.pricingStrategy]);
  const changes = diffAgainstDataset(scenario.rates, datasetValues);

  // Market sensitivity: same quantities and commercial settings; manual quotes stay fixed.
  const sensitivity = useMemo(() => {
    if (!result.totals) return null;
    return (['low', 'typical', 'high'] as PricingStrategy[]).map((strategy) => ({ strategy, total: calculateScenario(withStrategy(scenario, dataset, strategy), { currencyDecimals: decimals }).totals?.total ?? null }));
  }, [scenario, dataset, decimals, result.totals]);
  const supportedShare = result.totals && result.totals.adjustedDirect > 0 ? (result.lines.filter((l) => l.rateId && withRange.some((r) => r.rateId === l.rateId) && scenario.rates[l.rateId]?.source === 'dataset').reduce((s, l) => s + l.amount, 0) / result.totals.adjustedDirect) * 100 : 0;

  const applyUpdates = (ids: string[]) => {
    onScenario((s) => {
      const next = cloneScenario(s);
      for (const id of ids) if (datasetValues[id] !== undefined) next.rates[id] = { value: datasetValues[id].toFixed(2), source: 'dataset', locked: next.rates[id]?.locked ?? false };
      return next;
    });
    onProject((p) => ({ ...p, pricing: { ...snapshotFromScenario(p.scenarioA, manifestVersion ?? p.pricing.datasetVersion, p.pricing.fx) } }));
    setReviewOpen(false);
  };
  const previewTotal = (() => {
    const s = cloneScenario(scenario);
    for (const id of selected) if (datasetValues[id] !== undefined) s.rates[id] = { ...s.rates[id], value: datasetValues[id].toFixed(2) };
    return calculateScenario(s, { currencyDecimals: decimals }).totals?.total ?? null;
  })();

  const sourceDef = sourceRateId ? getRateDefinition(sourceRateId) : undefined;
  const sourceEntry = sourceRateId ? scenario.rates[sourceRateId] : undefined;
  const sourceRate = sourceRateId && dataset ? resolveMarketRate(dataset.rates, sourceRateId, { country: scenario.market.country, region: scenario.market.region, area: scenario.market.city }, dataset.country) : null;
  const historySeries = dataset?.indexes.find((s) => s.id === historyOpen);

  return (
    <Card className="p-4" aria-labelledby="market-pricing-title">
      <SectionHeading
        id="market-pricing-title"
        action={
          <Button variant="ghost" onClick={() => onProject((p) => ({ ...p, pricingLocked: !p.pricingLocked }))} aria-pressed={project.pricingLocked}>
            {project.pricingLocked ? <Lock className="size-4" aria-hidden /> : <LockOpen className="size-4" aria-hidden />}
            {project.pricingLocked ? 'Pricing locked' : 'Lock pricing'}
          </Button>
        }
      >
        Market pricing
      </SectionHeading>

      <div className="space-y-3">
        {data.source === 'loading' && <p className="text-xs text-muted">Loading pricing data…</p>}
        {data.error && (
          <Notice icon={<WifiOff className="size-4" aria-hidden />}>
            {data.error} {data.source === 'cached' ? 'Using the previously cached dataset.' : 'Using built-in illustrative rates.'}
          </Notice>
        )}
        {newPricing && (
          <Notice tone="info" icon={<BellRing className="size-4 text-sage" aria-hidden />}>
            <strong>New market pricing available.</strong> This estimate is locked to dataset {project.pricing.datasetVersion}.{' '}
            <button type="button" className="font-medium text-sage underline" onClick={() => { setSelected(changes.filter((c) => !c.protectedReason).map((c) => c.rateId)); setReviewOpen(true); }}>
              Review price changes
            </button>
          </Notice>
        )}
        {notice && <Notice>{notice}</Notice>}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
          <div><dt className="text-muted">Pricing currency</dt><dd className="font-medium">{scenario.market.currency}</dd></div>
          <div><dt className="text-muted">Estimate snapshot</dt><dd className="num">{project.pricing.datasetVersion} · {formatDate(project.pricing.snapshotDate)}</dd></div>
          <div><dt className="text-muted">Last dataset update</dt><dd>{formatDate(data.manifest?.lastSuccessfulAt)}</dd></div>
          <div><dt className="text-muted">Latest direct price observation</dt><dd>{formatDate(data.manifest?.countries[scenario.market.country]?.latestObservationDate) === '—' ? 'None available' : formatDate(data.manifest?.countries[scenario.market.country]?.latestObservationDate)}</dd></div>
          <div><dt className="text-muted">Latest index period</dt><dd>{formatDate(latestIndex)}</dd></div>
          <div><dt className="text-muted">Rates used</dt><dd>{withRange.length} with market range · {illustrativeUsed} illustrative</dd></div>
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium">Pricing strategy</span>
          <Segmented<PricingStrategy>
            label="Pricing strategy"
            value={scenario.pricingStrategy}
            onChange={(v) => !project.pricingLocked && onScenario((s) => withStrategy(s, dataset, v))}
            options={[
              { value: 'low', label: 'Low', disabled: withRange.length === 0 || project.pricingLocked },
              { value: 'typical', label: 'Typical', disabled: project.pricingLocked },
              { value: 'high', label: 'High', disabled: withRange.length === 0 || project.pricingLocked },
            ]}
          />
        </div>
        {withRange.length === 0 && <p className="text-xs text-muted">Low and high scenarios are disabled: no item has at least 5 comparable observations from 3 independent sources. Manual supplier rates can be entered on any line.</p>}
        {sensitivity && (
          <div className="rounded-lg bg-limestone p-3 text-xs">
            <p className="mb-1 font-medium">Market price sensitivity (same quantities and commercial settings)</p>
            <div className="grid grid-cols-3 gap-2">
              {sensitivity.map((s) => (
                <div key={s.strategy}>
                  <p className="text-muted capitalize">{s.strategy}</p>
                  <p className="num font-medium">{s.total === null ? '—' : formatMoney(s.total, scenario.market.currency)}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-muted">
              {formatPercent(supportedShare)} of direct cost is supported by comparable market ranges. These are deterministic sensitivity estimates, not confidence intervals or guaranteed tender outcomes.
            </p>
          </div>
        )}
        {dataset && dataset.indexes.length > 0 && (
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-[13px] font-medium">
              <TrendingUp className="size-4 text-sage" aria-hidden /> Official price index movement ({dataset.country})
            </p>
            <ul className="divide-y divide-line/60 text-xs">
              {dataset.indexes.map((series) => {
                const s = summarizeIndex(series);
                return (
                  <li key={series.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0">
                      {series.title} <span className="text-muted">· {series.geography}</span>
                      {isIndexStale(series, new Date()) && <Badge tone="warning">Stale</Badge>}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="num">{s ? `${formatNumber(s.latest.value, 1)} (${formatDate(s.latest.period)})` : '—'}</span>
                      {s?.yearChangePct != null && <span className={`num ${s.yearChangePct >= 0 ? 'text-error' : 'text-success'}`}>{s.yearChangePct >= 0 ? '+' : ''}{formatNumber(s.yearChangePct, 1)}% y/y</span>}
                      <button type="button" className="text-sage underline" onClick={() => setHistoryOpen(series.id)}>
                        History
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-1 text-[11px] text-muted">Index values describe price movement and are not dollar prices. They are not applied to illustrative rates.</p>
          </div>
        )}
        <MarketCoverage data={data} />
      </div>

      <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title="Review market price changes" wide>
        <div className="space-y-3 text-sm">
          {changes.length === 0 ? (
            <Notice tone="info">The new dataset ({manifestVersion}) does not change any unit rate used by this estimate. Index or coverage information may have been updated.</Notice>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[520px] text-xs">
                <thead>
                  <tr className="border-b border-line text-left text-muted">
                    <th className="py-1.5">Apply</th><th>Item</th><th className="text-right">Previous</th><th className="text-right">Updated</th><th className="text-right">Difference</th><th>Protection</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map((c) => (
                    <tr key={c.rateId} className="border-b border-line/60">
                      <td className="py-1.5">
                        <input type="checkbox" aria-label={`Apply update to ${getRateDefinition(c.rateId)?.description}`} checked={selected.includes(c.rateId)} disabled={project.pricingLocked} onChange={(e) => setSelected(e.target.checked ? [...selected, c.rateId] : selected.filter((id) => id !== c.rateId))} />
                      </td>
                      <td>{getRateDefinition(c.rateId)?.description}</td>
                      <td className="num text-right">{formatMoney(c.previous, scenario.market.currency)}</td>
                      <td className="num text-right">{formatMoney(c.updated, scenario.market.currency)}</td>
                      <td className="num text-right">{formatMoney(c.difference, scenario.market.currency)} {c.differencePct !== null && `(${formatNumber(c.differencePct, 1)}%)`}</td>
                      <td>{c.protectedReason ? <Badge tone="warning">{c.protectedReason} — select only if intended</Badge> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.totals && previewTotal !== null && (
                <p className="mt-2 text-xs">
                  Impact on total budget: {formatMoney(result.totals.total, scenario.market.currency)} → <strong>{formatMoney(previewTotal, scenario.market.currency)}</strong> ({formatMoney(previewTotal - result.totals.total, scenario.market.currency)})
                </p>
              )}
            </div>
          )}
          {project.pricingLocked && <Notice>Pricing is locked. Unlock it to apply updates.</Notice>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => { onProject((p) => ({ ...p, pricing: { ...p.pricing, datasetVersion: manifestVersion ?? p.pricing.datasetVersion } })); setReviewOpen(false); }}>Keep existing estimate prices</Button>
            <Button variant="primary" disabled={project.pricingLocked || (changes.length > 0 && selected.length === 0)} onClick={() => applyUpdates(changes.length ? selected : [])}>
              {changes.length ? `Apply ${selected.length} selected update${selected.length === 1 ? '' : 's'}` : 'Mark as reviewed'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={sourceRateId !== null} onClose={onCloseSource} title={`Pricing source — ${sourceDef?.description ?? ''}`} wide>
        {sourceDef && (
          <div className="space-y-3 text-sm">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-[11rem_1fr]">
              <dt className="text-muted">Rate in this estimate</dt>
              <dd className="num">{formatMoney(Number(sourceEntry?.value), scenario.market.currency)} per {sourceDef.unit} · {sourceEntry?.source === 'dataset' ? 'from dataset' : sourceEntry?.source}</dd>
              {sourceEntry?.quote && (
                <>
                  <dt className="text-muted">Supplier quotation</dt>
                  <dd>{sourceEntry.quote.supplier || 'Unnamed supplier'} · {sourceEntry.quote.quoteDate} {sourceEntry.quote.expiryDate && `(expires ${sourceEntry.quote.expiryDate})`}</dd>
                </>
              )}
              <dt className="text-muted">Pricing scope</dt>
              <dd>{sourceDef.scope}</dd>
              {sourceRate?.rate ? (
                <>
                  <dt className="text-muted">Benchmark</dt>
                  <dd className="num">{formatMoney(sourceRate.rate.typical, sourceRate.rate.currency)} · {sourceRate.rate.region}</dd>
                  <dt className="text-muted">Basis</dt>
                  <dd>{BASIS_LABELS[sourceRate.rate.pricingBasis]}</dd>
                  <dt className="text-muted">Confidence</dt>
                  <dd>{sourceRate.rate.confidence} · {sourceRate.rate.observationCount} comparable observations from {sourceRate.rate.independentSourceCount} independent sources</dd>
                  <dt className="text-muted">Methodology</dt>
                  <dd>{sourceRate.rate.methodology}</dd>
                  {sourceRate.notice && (<><dt className="text-muted">Geographic fallback</dt><dd>{sourceRate.notice}</dd></>)}
                </>
              ) : (
                <>
                  <dt className="text-muted">Benchmark</dt>
                  <dd>{sourceRate?.notice ?? 'No benchmark for this market.'}</dd>
                </>
              )}
            </dl>
            {sourceRate?.rate?.isIllustrative && <Notice>{ILLUSTRATIVE_LABEL} No source organization, observation date or link exists for this value.</Notice>}
            {sourceRate?.rate?.sources.map((o) => (
              <div key={o.id} className="rounded-lg border border-line p-2 text-xs">
                <a href={o.sourceUrl} target="_blank" rel="noreferrer noopener" className="font-medium text-sage underline">{o.sourceName}</a> · {o.observationDate} · {o.region} · {formatMoney(o.unitPrice, o.currency)}/{o.unit} · {BASIS_LABELS[o.pricingBasis]}
              </div>
            ))}
            <div>
              <p className="mb-1 text-[13px] font-medium">Related official price indexes</p>
              {relevantIndexes(dataset, sourceDef.id).length === 0 ? (
                <p className="text-xs text-muted">No relevant index series for this market.</p>
              ) : (
                <ul className="space-y-1 text-xs">
                  {relevantIndexes(dataset, sourceDef.id).map((s) => {
                    const sum = summarizeIndex(s);
                    return (
                      <li key={s.id}>
                        <a className="text-sage underline" href={s.sourceUrl} target="_blank" rel="noreferrer noopener">{s.title}</a> — {sum ? `${formatNumber(sum.latest.value, 1)} at ${formatDate(sum.latest.period)}` : ''}
                        {sum?.yearChangePct != null && ` (${formatNumber(sum.yearChangePct, 1)}% year on year)`} · {s.sourceName}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <p className="text-xs text-muted">A benchmark is never a guaranteed purchasable price.</p>
          </div>
        )}
      </Modal>

      <Modal open={historySeries !== undefined} onClose={() => setHistoryOpen(null)} title="Price history" wide>
        {historySeries && <PriceHistory series={historySeries} />}
      </Modal>
    </Card>
  );
}

function PriceHistory({ series }: { series: IndexSeries }) {
  const points = series.points;
  if (points.length < 2) return <p className="text-sm text-muted">Insufficient historical pricing data.</p>;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 560;
  const h = 200;
  const xy = (i: number, v: number) => [40 + (i / (points.length - 1)) * (w - 60), 15 + (1 - (v - min) / span) * (h - 40)];
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xy(i, p.value).join(',')}`).join(' ');
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <div className="space-y-3 text-sm">
      <p className="font-medium">{series.title}</p>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={`${series.title} from ${first.period} to ${last.period}, ${first.value} to ${last.value}`}>
        <line x1="40" x2={w - 20} y1={h - 25} y2={h - 25} stroke="#e3ded5" />
        <text x="2" y="20" fontSize="10" fill="#64748b">{formatNumber(max, 1)}</text>
        <text x="2" y={h - 26} fontSize="10" fill="#64748b">{formatNumber(min, 1)}</text>
        <path d={path} fill="none" stroke="#4a6b5d" strokeWidth="2" />
        <text x="40" y={h - 8} fontSize="10" fill="#64748b">{first.period}</text>
        <text x={w - 80} y={h - 8} fontSize="10" fill="#64748b">{last.period}</text>
      </svg>
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div><dt className="text-muted">From</dt><dd className="num">{formatNumber(first.value, 1)} ({first.period})</dd></div>
        <div><dt className="text-muted">To</dt><dd className="num">{formatNumber(last.value, 1)} ({last.period})</dd></div>
        <div><dt className="text-muted">Index change</dt><dd className="num">{formatNumber(last.value - first.value, 1)} points</dd></div>
        <div><dt className="text-muted">Change</dt><dd className="num">{formatNumber((last.value / first.value - 1) * 100, 1)}%</dd></div>
      </dl>
      <p className="text-xs text-muted">{series.basisNote} Source: <a className="underline" href={series.sourceUrl} target="_blank" rel="noreferrer noopener">{series.sourceName}</a>. Licence: {series.licence}. Retrieved {formatDate(series.retrievedAt)}.</p>
      <Notice tone="info">Dollar-denominated price history: insufficient historical pricing data. No genuine unit-price observations have been recorded for this material yet.</Notice>
    </div>
  );
}

function MarketCoverage({ data }: { data: MarketData }) {
  const [open, setOpen] = useState(false);
  if (!data.manifest) return null;
  return (
    <div>
      <Checkbox label="Show global market coverage and data sources" checked={open} onChange={setOpen} />
      {open && (
        <div className="mt-2 space-y-3 text-xs">
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[480px]">
              <caption className="sr-only">Market coverage by country</caption>
              <thead>
                <tr className="border-b border-line text-left text-muted"><th className="py-1">Market</th><th>Coverage</th><th className="text-right">Price observations</th><th className="text-right">Index series</th><th>Latest index</th></tr>
              </thead>
              <tbody>
                {Object.entries(data.manifest.countries).map(([code, c]) => (
                  <tr key={code} className="border-b border-line/60">
                    <td className="py-1">{code}</td>
                    <td>{c.coverage}</td>
                    <td className="num text-right">{c.verifiedObservationCount}</td>
                    <td className="num text-right">{c.indexSeriesCount}</td>
                    <td>{formatDate(c.latestIndexPeriod)}</td>
                  </tr>
                ))}
                <tr><td className="py-1">All other countries</td><td>manual</td><td className="num text-right">0</td><td className="num text-right">0</td><td>—</td></tr>
              </tbody>
            </table>
          </div>
          <ul className="space-y-1.5">
            {data.manifest.sources.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <Database className="size-3.5 text-muted" aria-hidden />
                <a className="text-sage underline" href={s.url} target="_blank" rel="noreferrer noopener">{s.organization}</a>
                <span className="text-muted">{s.categories.join(', ')} · {s.frequency}</span>
                <Badge tone={s.status === 'active' ? 'sage' : 'warning'}>{s.status}</Badge>
                {s.lastSuccessful && <span className="text-muted">last success {formatDate(s.lastSuccessful)}</span>}
              </li>
            ))}
          </ul>
          <p className="text-muted">Country selection and currency support do not imply verified pricing. {RATE_LIBRARY.length} rate categories exist; {Object.values(data.datasets).flatMap((d) => d.rates).filter((r) => !r.isIllustrative && r.low !== null).length} currently have a source-backed market range.</p>
        </div>
      )}
    </div>
  );
}
