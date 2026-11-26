import type { Project, Scenario, ScenarioResult } from '../types.ts';
import { PRESETS } from '../data/presets.ts';
import { DISCLAIMER } from '../data/engineeringConstants.ts';
import { UNIT_RATE_NOTE } from '../data/unitRates.ts';
import { countryName, regionName, localTerm } from '../data/countries.ts';
import { compareTotals, diffLines, savingsLabel } from '../utils/comparison.ts';
import { formatDate, formatMoney, formatNumber, formatPercent, quantityDecimals, todayIso, unitLabel } from '../utils/formatting.ts';
import { displayUnit, toDisplay } from '../utils/unitConversion.ts';
import { metricText } from '../utils/display.ts';
import { Logo } from './Header.tsx';

function ScenarioSection({ project, scenario, result }: { project: Project; scenario: Scenario; result: ScenarioResult }) {
  const preset = PRESETS[scenario.presetId];
  const c = scenario.market.currency;
  const t = result.totals;
  const sys = project.units;
  return (
    <>
      {preset.inputs.length > 0 && (
        <section className="print-avoid mt-4">
          <h3 className="mb-1 text-sm font-semibold">Engineering dimensions and material assumptions</h3>
          <table className="print-table w-full text-[9pt]">
            <tbody>
              {preset.inputs.map((i) => {
                const v = Number(scenario.inputs[i.id]);
                const d = displayUnit(i.unit, sys);
                return (
                  <tr key={i.id} className="border-b border-line">
                    <td className="py-0.5">{i.label}</td>
                    <td className="num py-0.5 text-right">{formatNumber(toDisplay(v, i.unit, sys), 4)} {unitLabel(d.unit)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      <section className="mt-4">
        <h3 className="mb-1 text-sm font-semibold">Schedule of Prices</h3>
        <table className="print-table w-full text-[9pt]">
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th className="py-1">Item</th>
              <th>Description</th>
              <th className="text-right">Base qty</th>
              <th className="text-right">Waste</th>
              <th className="text-right">Quantity</th>
              <th>Unit</th>
              <th className="text-right">Unit rate</th>
              <th className="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {result.lines.map((l) => {
              const d = displayUnit(l.unit, sys);
              return (
                <tr key={l.id} className="border-b border-line align-top">
                  <td className="num py-0.5">{l.itemNo}</td>
                  <td>
                    {l.rateId ? localTerm(scenario.market.country, l.rateId, l.description) : l.description}
                    <div className="text-[7.5pt] text-muted">{l.pricingBasis}</div>
                  </td>
                  <td className="num text-right">{formatNumber(toDisplay(l.baseQuantity, l.unit, sys), quantityDecimals(d.unit))}</td>
                  <td className="num text-right">{formatNumber(l.wastePct, 1)}%</td>
                  <td className="num text-right">{formatNumber(toDisplay(l.adjustedQuantity, l.unit, sys), quantityDecimals(d.unit))}</td>
                  <td>{unitLabel(d.unit)}</td>
                  <td className="num text-right">{formatMoney(l.unitRate / d.factor, c)}</td>
                  <td className="num text-right">{formatMoney(l.amount, c)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {t && (
        <section className="print-avoid mt-4 ml-auto w-full max-w-[90mm]">
          <h3 className="mb-1 text-sm font-semibold">Commercial cost breakdown</h3>
          <table className="w-full text-[9pt]">
            <tbody>
              {[
                ['Base direct construction cost', t.baseDirect],
                ['Waste allowance', t.waste],
                ['Adjusted direct construction cost', t.adjustedDirect],
                [`Contractor overhead and profit (${scenario.commercial.ohpPct}%)`, t.ohp],
                ['Estimated tender amount (before contingency and tax)', t.tender],
                [`Contingency reserve (${scenario.commercial.contingencyPct}%)`, t.contingency],
                ['Subtotal before tax', t.subtotal],
                ...t.taxes.map((x) => [`${x.name} (${x.rate}%)`, x.amount] as [string, number]),
              ].map(([label, value]) => (
                <tr key={label as string} className="border-b border-line">
                  <td className="py-0.5">{label}</td>
                  <td className="num text-right">{formatMoney(value as number, c)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-ink font-semibold">
                <td className="py-1">Total estimated project budget</td>
                <td className="num text-right">{formatMoney(t.total, c)}</td>
              </tr>
            </tbody>
          </table>
          {result.metrics.length > 0 && (
            <ul className="mt-2 text-[8.5pt] text-muted">
              {result.metrics.map((m) => {
                const x = metricText(m, c, sys);
                return <li key={`${m.label}${m.taxNote ?? ''}`}>{m.label}: {x.value} {x.unit}</li>;
              })}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

export function PrintReport({ project, resultA, resultB }: { project: Project; resultA: ScenarioResult; resultB: ScenarioResult | null }) {
  const a = project.scenarioA;
  const preset = PRESETS[a.presetId];
  const m = a.market;
  const b = project.scenarioB;
  const summary = b && resultB?.totals && resultA.totals && a.market.currency === b.market.currency ? compareTotals(resultA.totals, resultB.totals) : null;
  return (
    <div className="hidden bg-white text-ink print:block">
      <header className="flex items-center justify-between border-b-2 border-sage pb-2">
        <div className="flex items-center gap-2">
          <Logo className="size-7" />
          <span className="text-lg font-semibold">Site<span className="text-sage">Cost</span></span>
        </div>
        <span className="text-[9pt] text-muted">Preliminary construction cost estimate</span>
      </header>
      <h1 className="mt-3 text-xl font-semibold">{project.name}</h1>
      <dl className="mt-2 grid grid-cols-2 gap-x-6 text-[9pt]">
        <div><dt className="inline text-muted">Location: </dt><dd className="inline">{project.location}</dd></div>
        <div><dt className="inline text-muted">Estimate date: </dt><dd className="inline">{formatDate(todayIso())}</dd></div>
        <div><dt className="inline text-muted">Preset: </dt><dd className="inline">{preset.title}</dd></div>
        <div><dt className="inline text-muted">Market: </dt><dd className="inline">{countryName(m.country)} · {regionName(m.country, m.region)} · {m.city}</dd></div>
        <div><dt className="inline text-muted">Currency: </dt><dd className="inline">{m.currency}</dd></div>
        <div><dt className="inline text-muted">Measurement system: </dt><dd className="inline">{project.units === 'metric' ? 'SI metric' : 'US customary (calculated in SI)'}</dd></div>
        <div><dt className="inline text-muted">Pricing dataset: </dt><dd className="inline">{project.pricing.datasetVersion} (snapshot {project.pricing.snapshotDate})</dd></div>
        <div><dt className="inline text-muted">Tax jurisdiction: </dt><dd className="inline">{a.commercial.tax.enabled ? `${a.commercial.tax.jurisdiction}${a.commercial.tax.confirmed ? '' : ' (unverified)'}` : 'Tax excluded'}</dd></div>
        {project.standardReference && <div><dt className="inline text-muted">Reference standard: </dt><dd className="inline">{project.standardReference}</dd></div>}
        {project.pricing.fx && <div><dt className="inline text-muted">Exchange rates: </dt><dd className="inline">{project.pricing.fx.source} {project.pricing.fx.date}</dd></div>}
      </dl>
      {project.notes && <p className="mt-2 text-[9pt]">Notes: {project.notes}</p>}
      <p className="mt-3 text-sm font-semibold">Scenario: {a.name}</p>
      <ScenarioSection project={project} scenario={a} result={resultA} />

      {project.ve.enabled && b && resultB && (
        <section className="print-break mt-6">
          <h2 className="text-base font-semibold">Value engineering comparison — {b.name}</h2>
          {b.description && <p className="text-[9pt]">{b.description}</p>}
          {summary && (
            <p className="mt-1 text-[9.5pt]">
              {savingsLabel(summary.total)}: baseline {formatMoney(resultA.totals!.total, a.market.currency)} vs alternative {formatMoney(resultB.totals!.total, b.market.currency)} — net {formatMoney(summary.total.net, a.market.currency)} ({summary.total.pct === null ? 'n/a' : formatPercent(summary.total.pct)}).
            </p>
          )}
          <ScenarioSection project={project} scenario={b} result={resultB} />
          {a.market.currency === b.market.currency && (
            <table className="print-table mt-3 w-full text-[9pt]">
              <thead><tr className="border-b-2 border-ink text-left"><th>Item</th><th className="text-right">Baseline</th><th className="text-right">Alternative</th><th className="text-right">Difference</th></tr></thead>
              <tbody>
                {diffLines(resultA.lines, resultB.lines).map((d) => (
                  <tr key={d.id} className="border-b border-line"><td>{d.description}</td><td className="num text-right">{d.baseline === null ? '—' : formatMoney(d.baseline, a.market.currency)}</td><td className="num text-right">{d.alternative === null ? '—' : formatMoney(d.alternative, a.market.currency)}</td><td className="num text-right">{formatMoney(d.difference, a.market.currency)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-[9pt] font-medium">Potential cost savings — engineering verification required.</p>
        </section>
      )}

      <section className="print-avoid mt-6 text-[8.5pt]">
        <h2 className="text-sm font-semibold">Calculation methodology</h2>
        <ul className="mt-1 list-disc pl-4">
          {resultA.lines.filter((l) => !l.isCustom).map((l) => (
            <li key={l.id}><span className="font-medium">{l.formula.name}:</span> <span className="num">{l.formula.general}</span> — {l.formula.substitution.join('; ')}</li>
          ))}
          <li>Adjusted quantity = base quantity × (1 + waste %); discrete items are rounded up. Amounts are rounded to the currency's minor unit, half away from zero.</li>
          <li>OH&amp;P on adjusted direct cost; contingency on direct cost plus OH&amp;P; tax on the subtotal{a.commercial.tax.applyToContingency ? ' including' : ' excluding'} contingency.</li>
        </ul>
        <h2 className="mt-3 text-sm font-semibold">Pricing basis and limitations</h2>
        <p className="mt-1">{UNIT_RATE_NOTE} Illustrative rates are labelled on each line and are not market-verified.</p>
        <ul className="mt-1 list-disc pl-4">{preset.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        <p className="mt-3 border-t border-line pt-2">{DISCLAIMER}</p>
      </section>
    </div>
  );
}
