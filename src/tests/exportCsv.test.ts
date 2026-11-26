import { describe, expect, it } from 'vitest';
import { buildComparisonCsv, buildScheduleCsv, escapeCsvCell, exportFilename, sanitizeFilename, toCsv } from '../utils/exportCsv.ts';
import { calculateScenario } from '../utils/calculations.ts';
import { createProject } from '../utils/scenario.ts';

describe('CSV escaping', () => {
  it('quotes commas, quotation marks and line breaks', () => {
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('6" pipe')).toBe('"6"" pipe"');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');
  });
  it('neutralizes spreadsheet formula injection', () => {
    expect(escapeCsvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCsvCell('+1')).toBe("'+1");
    expect(escapeCsvCell('-2')).toBe("'-2");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });
  it('keeps numbers machine-readable, including negatives', () => {
    expect(escapeCsvCell(-1234.5)).toBe('-1234.5');
    expect(escapeCsvCell(Number.NaN)).toBe('');
    expect(toCsv([[1, 'x'], [null, 2]])).toBe('1,x\r\n,2');
  });
  it('keeps international characters', () => expect(escapeCsvCell('Montréal — Rue Saint-Denis')).toBe('Montréal — Rue Saint-Denis'));
});

describe('Filenames', () => {
  it('sanitizes unsafe characters and keeps letters from any script', () => {
    expect(sanitizeFilename('../Main St: Phase 1?')).toBe('Main_St_Phase_1');
    expect(sanitizeFilename('Zürich 東京')).toBe('Zürich_東京');
    expect(sanitizeFilename('***')).toBe('Estimate');
    expect(exportFilename('Estimate', 'Roadway', '2026-11-25')).toBe('SiteCost_Roadway_Estimate_2026-11-25.csv');
  });
});

describe('Schedule exports', () => {
  const project = createProject('test-1');
  it('totals in the CSV match the calculated estimate', () => {
    const result = calculateScenario(project.scenarioA, { currencyDecimals: 2 });
    const csv = buildScheduleCsv(project, project.scenarioA, result);
    expect(csv).toContain(`Total estimated project budget,${result.totals!.total}`);
    expect(csv).toContain('Pricing dataset version,test-1');
    expect(csv).toContain('Illustrative estimating assumption');
  });
  it('refuses to export invalid estimates', () => {
    const s = structuredClone(project.scenarioA);
    s.inputs.roadLength = '';
    expect(() => buildScheduleCsv(project, s, calculateScenario(s, { currencyDecimals: 2 }))).toThrow();
  });
  it('comparison CSV contains both scenarios and differences', () => {
    const ra = calculateScenario(project.scenarioA, { currencyDecimals: 2 });
    const b = structuredClone(project.scenarioA);
    b.name = 'Proposed Alternative';
    b.inputs.granularBThickness = '250';
    const rb = calculateScenario(b, { currencyDecimals: 2 });
    const csv = buildComparisonCsv(project, project.scenarioA, ra, b, rb, null);
    expect(csv).toContain('Proposed Alternative');
    expect(csv).toContain('Granular B sub-base');
    expect(csv).toContain(String(Number((ra.totals!.total - rb.totals!.total).toFixed(2))));
  });
});
