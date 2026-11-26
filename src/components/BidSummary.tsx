import { useState } from 'react';
import { CircleAlert } from 'lucide-react';
import type { EstimateTotals, MeasurementSystem, ScenarioResult } from '../types.ts';
import { CATEGORY_LABELS } from '../data/engineeringConstants.ts';
import { categoryTotals } from '../utils/calculations.ts';
import { formatMoney, formatNumber, formatPercent } from '../utils/formatting.ts';
import { Card, Notice, Segmented } from './ui.tsx';
import { metricText } from '../utils/display.ts';

interface Props {
  result: ScenarioResult;
  lastValid: EstimateTotals | null;
  currency: string;
  system: MeasurementSystem;
  title?: string;
}

function Row({ label, value, currency, strong, indent, muted }: { label: string; value: number; currency: string; strong?: boolean; indent?: boolean; muted?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1 ${indent ? 'pl-3' : ''}`}>
      <dt className={`text-[13px] ${muted ? 'text-muted' : ''} ${strong ? 'font-semibold' : ''}`}>{label}</dt>
      <dd className={`num text-[13px] ${strong ? 'font-semibold' : ''}`}>{formatMoney(value, currency)}</dd>
    </div>
  );
}

export function BidSummary({ result, lastValid, currency, system, title = 'Bid Summary' }: Props) {
  const t = result.totals ?? lastValid;
  const stale = !result.totals;
  return (
    <Card className="p-4" aria-labelledby="bid-summary-title">
      <h2 id="bid-summary-title" className="mb-2 text-[15px] font-semibold">
        {title}
      </h2>
      {stale && (
        <div className="mb-3">
          <Notice tone="error" icon={<CircleAlert className="size-4" aria-hidden />}>
            <strong>Estimate incomplete.</strong> {result.errors.length} input{result.errors.length === 1 ? '' : 's'} need attention. {lastValid ? 'Figures below are the last valid result, not the current inputs.' : ''}
          </Notice>
        </div>
      )}
      {t ? (
        <div className={stale ? 'opacity-55' : ''}>
          <dl className="divide-y divide-line/60">
            <div>
              <Row label="Base direct construction cost" value={t.baseDirect} currency={currency} />
              <Row label="Waste allowance" value={t.waste} currency={currency} indent muted />
              <Row label="Adjusted direct construction cost" value={t.adjustedDirect} currency={currency} strong />
            </div>
            <div>
              <Row label="Contractor overhead and profit" value={t.ohp} currency={currency} />
              <Row label="Estimated tender amount (before contingency and tax)" value={t.tender} currency={currency} strong />
            </div>
            <div>
              <Row label="Contingency reserve" value={t.contingency} currency={currency} />
              <Row label="Subtotal before tax" value={t.subtotal} currency={currency} />
              {t.taxes.map((tax) => (
                <Row key={tax.name} label={`${tax.name} (${formatNumber(tax.rate, 3)}%)`} value={tax.amount} currency={currency} indent muted />
              ))}
              {t.taxes.length === 0 && <p className="py-1 text-xs text-muted">Tax not included.</p>}
            </div>
          </dl>
          <div className="mt-3 rounded-lg bg-sage px-3 py-3 text-white" aria-live="polite" aria-atomic>
            <p className="text-xs opacity-85">{stale ? 'Last valid total estimated project budget' : 'Total estimated project budget'}</p>
            <p className="num text-2xl font-semibold tracking-tight">{formatMoney(t.total, currency)}</p>
            <p className="text-[11px] opacity-80">{t.taxes.length ? 'Includes contingency reserve and tax' : 'Includes contingency reserve; excludes tax'} · {currency}</p>
          </div>
          {!stale && result.metrics.length > 0 && (
            <dl className="mt-4 space-y-1.5 border-t border-line pt-3">
              {result.metrics.map((m) => {
                const text = metricText(m, currency, system);
                return (
                  <div key={`${m.label}-${m.taxNote ?? ''}`} className="flex items-baseline justify-between gap-3 text-xs">
                    <dt className="text-muted">{m.label}</dt>
                    <dd className="num text-right">
                      {text.value} <span className="text-muted">{text.unit}</span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">Enter valid inputs to see the estimate.</p>
      )}
    </Card>
  );
}

const PALETTE = ['#4a6b5d', '#c87d55', '#8a9a8f', '#b49a76', '#5f7f9a', '#a35f4a', '#7c8f6a', '#9c8bb0', '#6b7280', '#c2a14d', '#3d594d'];

export function CostChart({ result, currency }: { result: ScenarioResult; currency: string }) {
  const [view, setView] = useState<'direct' | 'budget'>('direct');
  const t = result.totals;
  if (!t) return null;
  const segments = categoryTotals(result.lines).map((c) => ({ label: CATEGORY_LABELS[c.category], amount: c.amount }));
  if (view === 'budget') {
    segments.push({ label: 'Overhead and profit', amount: t.ohp }, { label: 'Contingency reserve', amount: t.contingency });
    if (t.taxTotal > 0) segments.push({ label: 'Tax', amount: t.taxTotal });
  }
  const total = view === 'direct' ? t.adjustedDirect : t.total;
  const visible = segments.filter((s) => s.amount > 0);
  return (
    <Card className="p-4" aria-labelledby="chart-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="chart-title" className="text-[15px] font-semibold">
          Cost breakdown
        </h2>
        <Segmented label="Chart basis" value={view} onChange={setView} options={[{ value: 'direct', label: 'Direct costs' }, { value: 'budget', label: 'Full budget' }]} />
      </div>
      {total <= 0 || visible.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">No costs to chart yet.</p>
      ) : (
        <>
          <div className="flex h-3 overflow-hidden rounded-full bg-limestone" aria-hidden>
            {visible.map((s, i) => (
              <div key={s.label} style={{ width: `${(s.amount / total) * 100}%`, background: PALETTE[i % PALETTE.length] }} title={`${s.label}: ${formatMoney(s.amount, currency)}`} />
            ))}
          </div>
          <table className="mt-3 w-full text-xs">
            <caption className="sr-only">
              Cost breakdown by category, {view === 'direct' ? 'adjusted direct construction costs (waste included within each category)' : 'complete project budget'}
            </caption>
            <tbody>
              {visible.map((s, i) => (
                <tr key={s.label} className="border-b border-line/50 last:border-0">
                  <th scope="row" className="py-1.5 text-left font-normal">
                    <span className="mr-2 inline-block size-2.5 rounded-sm align-middle" style={{ background: PALETTE[i % PALETTE.length] }} aria-hidden />
                    {s.label}
                  </th>
                  <td className="num py-1.5 text-right">{formatMoney(s.amount, currency)}</td>
                  <td className="num w-14 py-1.5 text-right text-muted">{formatPercent((s.amount / total) * 100)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="pt-2 text-left font-semibold">
                  {view === 'direct' ? 'Adjusted direct cost' : 'Total budget'}
                </th>
                <td className="num pt-2 text-right font-semibold">{formatMoney(total, currency)}</td>
                <td className="num pt-2 text-right text-muted">100%</td>
              </tr>
            </tfoot>
          </table>
          <p className="mt-2 text-[11px] text-muted">Waste is included within each material category, not shown separately.</p>
        </>
      )}
    </Card>
  );
}
