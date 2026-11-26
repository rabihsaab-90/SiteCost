import type { MeasurementSystem, Scenario } from '../types.ts';
import { displayUnit, toDisplay } from '../utils/unitConversion.ts';
import { formatNumber, unitLabel } from '../utils/formatting.ts';
import { parseNumber } from '../utils/validation.ts';
import { Card } from './ui.tsx';

/** Lightweight SVG schematics. Labels follow the inputs; drawings are not to scale. */
export function Schematic({ scenario, system }: { scenario: Scenario; system: MeasurementSystem }) {
  const v = (id: string) => {
    const p = parseNumber(scenario.inputs[id]);
    return p.ok ? p.value : null;
  };
  const label = (id: string, unit: 'mm' | 'm') => {
    const value = v(id);
    if (value === null) return '—';
    const d = displayUnit(unit, system);
    return `${formatNumber(toDisplay(value, unit, system), unit === 'mm' && system === 'metric' ? 0 : 2)} ${unitLabel(d.unit)}`;
  };
  if (scenario.presetId === 'custom') return null;

  let svg: React.ReactNode;
  let summary: string;
  const text = { fontSize: 11, fill: '#1e293b', fontFamily: 'var(--font-mono)' } as const;
  const dim = { stroke: '#64748b', strokeWidth: 1 } as const;

  if (scenario.presetId === 'roadway') {
    const layers = [
      { id: 'asphaltSurfaceThickness', name: 'Asphalt surface', fill: '#334155' },
      { id: 'asphaltBaseThickness', name: 'Asphalt base', fill: '#475569' },
      { id: 'granularAThickness', name: 'Granular A', fill: '#c9b99a' },
      { id: 'granularBThickness', name: 'Granular B', fill: '#ddd2bd' },
    ];
    const total = layers.reduce((s, l) => s + (v(l.id) ?? 0), 0);
    const exc = v('excavationDepth') ?? total;
    const scale = 150 / Math.max(total, exc, 1);
    let y = 40;
    let labelY = 0;
    svg = (
      <svg viewBox="0 0 520 230" className="h-auto w-full" role="img" aria-labelledby="schem-title">
        <title id="schem-title">Roadway pavement cross-section schematic</title>
        <rect x="70" y="40" width="300" height={exc * scale} fill="#f2efe9" stroke="#c87d55" strokeDasharray="4 3" />
        {layers.map((l) => {
          const h = (v(l.id) ?? 0) * scale;
          const rect = (
            <g key={l.id}>
              <rect x="70" y={y} width="300" height={Math.max(h, 0)} fill={l.fill} />
              {h > 0 && (
                <text x="380" y={(labelY = Math.max(y + h / 2 + 4, labelY + 14))} {...text}>
                  {l.name}: {label(l.id, 'mm')}
                </text>
              )}
            </g>
          );
          y += h;
          return rect;
        })}
        <line x1="50" x2="50" y1="40" y2={40 + exc * scale} {...dim} />
        <line x1="44" x2="56" y1="40" y2="40" {...dim} />
        <line x1="44" x2="56" y1={40 + exc * scale} y2={40 + exc * scale} {...dim} />
        <text x="10" y="28" {...text}>
          Excavation {label('excavationDepth', 'mm')}
        </text>
        <text x="70" y="222" {...text} fill="#64748b">
          Width {label('roadWidth', 'm')} · Length {label('roadLength', 'm')}
        </text>
      </svg>
    );
    summary = `Pavement layers within an excavation depth of ${label('excavationDepth', 'mm')}.`;
  } else if (scenario.presetId === 'podium') {
    const t = v('slabThickness') ?? 250;
    const h = v('columnHeight') ?? 3.5;
    const slabH = Math.min(Math.max(t / 25, 8), 30);
    const colH = Math.min(Math.max(h * 30, 50), 150);
    const cols = Math.min(Math.max(v('columnCount') ?? 0, 0), 6);
    svg = (
      <svg viewBox="0 0 520 240" className="h-auto w-full" role="img" aria-labelledby="schem-title">
        <title id="schem-title">Concrete podium slab and columns schematic</title>
        <rect x="40" y="30" width="360" height={slabH} fill="#cbd5e1" stroke="#64748b" />
        {Array.from({ length: cols }, (_, i) => (
          <rect key={i} x={60 + i * (320 / Math.max(cols - 1, 1)) - 9} y={30 + slabH} width="18" height={colH} fill="#e2e8f0" stroke="#64748b" />
        ))}
        <line x1="20" x2="500" y1={30 + slabH + colH} y2={30 + slabH + colH} stroke="#c87d55" strokeWidth="1.5" />
        <text x="410" y={30 + slabH / 2 + 4} {...text}>
          Slab {label('slabThickness', 'mm')}
        </text>
        <text x="410" y={30 + slabH + colH / 2} {...text}>
          Clear height {label('columnHeight', 'm')}
        </text>
        <text x="40" y="20" {...text} fill="#64748b">
          Slab area {formatNumber(toDisplay(v('slabArea') ?? 0, 'm2', system), 0)} {unitLabel(displayUnit('m2', system).unit)} · {v('columnCount') ?? '—'} columns
        </text>
        <rect x="410" y={40 + slabH + colH / 2} width="22" height="22" fill="#e2e8f0" stroke="#64748b" />
        <text x="438" y={56 + slabH + colH / 2} {...text}>
          {label('columnWidth', 'mm')} × {label('columnDepth', 'mm')}
        </text>
      </svg>
    );
    summary = `Slab ${label('slabThickness', 'mm')} thick on columns with ${label('columnHeight', 'm')} clear height.`;
  } else {
    const W = v('trenchWidth') ?? 1.2;
    const H = v('trenchDepth') ?? 2.5;
    const od = (v('pipeOD') ?? 550) / 1000;
    const bed = (v('beddingThickness') ?? 150) / 1000;
    const sloped = scenario.options.trenchModel === 'sloped';
    const slope = sloped ? (v('sideSlope') ?? 0) : 0;
    const topW = W + 2 * slope * H;
    const scale = Math.min(170 / H, 300 / Math.max(topW, 0.1));
    const cx = 210;
    const bottomY = 30 + H * scale;
    const pts = `${cx - (topW / 2) * scale},30 ${cx + (topW / 2) * scale},30 ${cx + (W / 2) * scale},${bottomY} ${cx - (W / 2) * scale},${bottomY}`;
    const r = (od / 2) * scale;
    svg = (
      <svg viewBox="0 0 520 240" className="h-auto w-full" role="img" aria-labelledby="schem-title">
        <title id="schem-title">Storm sewer trench cross-section schematic</title>
        <line x1="0" x2="520" y1="30" y2="30" stroke="#c87d55" strokeWidth="1.5" />
        <polygon points={pts} fill="#f2efe9" stroke="#64748b" />
        <rect x={cx - (W / 2) * scale} y={bottomY - bed * scale} width={W * scale} height={bed * scale} fill="#ddd2bd" />
        <circle cx={cx} cy={bottomY - bed * scale - r} r={Math.max(r, 2)} fill="#fff" stroke={scenario.options.pipeMaterial === 'rcp' ? '#475569' : '#1e293b'} strokeWidth="3" />
        <text x={cx - 40} y={48} {...text} fill="#64748b">
          Backfill
        </text>
        <text x="390" y={bottomY - bed * scale - r + 4} {...text}>
          OD {label('pipeOD', 'mm')}
        </text>
        <text x="390" y={bottomY - 2} {...text}>
          Bedding {label('beddingThickness', 'mm')}
        </text>
        <text x="390" y="110" {...text}>
          Depth {label('trenchDepth', 'm')}
        </text>
        <text x={cx - 50} y={bottomY + 16} {...text}>
          Bottom width {label('trenchWidth', 'm')}
        </text>
      </svg>
    );
    summary = `Trench ${label('trenchWidth', 'm')} wide and ${label('trenchDepth', 'm')} deep with a ${label('pipeOD', 'mm')} outside-diameter pipe on ${label('beddingThickness', 'mm')} bedding.`;
  }

  return (
    <Card className="p-4" aria-labelledby="schematic-title">
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 id="schematic-title" className="text-[15px] font-semibold">
          Engineering schematic
        </h2>
        <span className="text-[11px] text-muted">Schematic illustration — not to scale</span>
      </div>
      <p className="sr-only">{summary}</p>
      <div className="max-w-[560px]">{svg}</div>
    </Card>
  );
}
