import { RotateCcw } from 'lucide-react';
import type { FieldError, InputGroup, MeasurementSystem, Scenario } from '../types.ts';
import { PRESETS } from '../data/presets.ts';
import { PIPE_OPTIONS } from '../data/engineeringConstants.ts';
import { withPipeMaterial } from '../utils/scenario.ts';
import { Button, Card, Checkbox, Disclosure, NumberField, Segmented, SelectField } from './ui.tsx';

const GROUPS: { id: InputGroup; title: string }[] = [
  { id: 'geometry', title: 'Geometric dimensions' },
  { id: 'deductions', title: 'Deductions' },
  { id: 'materials', title: 'Material properties and assumptions' },
  { id: 'waste', title: 'Waste allowances' },
];

interface Props {
  scenario: Scenario;
  onChange: (recipe: (s: Scenario) => Scenario) => void;
  errors: FieldError[];
  system: MeasurementSystem;
  scenarioLabel: string;
}

export function ProjectInputs({ scenario, onChange, errors, system, scenarioLabel }: Props) {
  const preset = PRESETS[scenario.presetId];
  const errorFor = (id: string) => errors.find((e) => e.fieldId === id)?.message;
  const setInput = (id: string, value: string) => onChange((s) => ({ ...s, inputs: { ...s.inputs, [id]: value } }));
  const restoreGroup = (group: InputGroup) =>
    onChange((s) => ({ ...s, inputs: { ...s.inputs, ...Object.fromEntries(preset.inputs.filter((i) => i.group === group).map((i) => [i.id, String(i.defaultValue)])) } }));
  const prefix = scenarioLabel.replace(/\s+/g, '-').toLowerCase();

  if (scenario.presetId === 'custom') {
    return (
      <Card className="p-4">
        <h2 className="text-[15px] font-semibold">Engineering inputs</h2>
        <p className="mt-1 text-sm text-muted">Custom estimates use manually entered line items. Add them in the Schedule of Prices.</p>
      </Card>
    );
  }

  return (
    <Card className="px-4 pt-2" aria-labelledby={`${prefix}-inputs-title`}>
      <h2 id={`${prefix}-inputs-title`} className="sr-only">
        Engineering inputs — {scenarioLabel}
      </h2>
      {GROUPS.map((group) => {
        const inputs = preset.inputs.filter((i) => i.group === group.id);
        if (inputs.length === 0) return null;
        const groupErrors = inputs.filter((i) => errorFor(i.id)).length;
        return (
          <Disclosure key={group.id} title={group.title} defaultOpen={group.id === 'geometry' || groupErrors > 0} badge={groupErrors > 0 ? <span className="rounded bg-error-soft px-1.5 text-[11px] text-error">{groupErrors} to fix</span> : undefined}>
            {group.id === 'materials' && (
              <p className="mb-3 text-xs text-muted">Illustrative estimating assumptions, not specifications. Values vary with mix design, supplier, moisture and compaction.</p>
            )}
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {inputs.map((def) => (
                <NumberField
                  key={def.id}
                  id={`${prefix}-${def.id}`}
                  label={def.label}
                  value={scenario.inputs[def.id] ?? ''}
                  unit={def.unit}
                  system={system}
                  onChange={(v) => setInput(def.id, v)}
                  error={errorFor(def.id)}
                  description={def.description}
                />
              ))}
            </div>
            {group.id === 'geometry' && <PresetOptions scenario={scenario} onChange={onChange} prefix={prefix} />}
            {(group.id === 'materials' || group.id === 'waste') && (
              <Button variant="ghost" className="mt-3 -ml-2 text-muted" onClick={() => restoreGroup(group.id)}>
                <RotateCcw className="size-3.5" aria-hidden /> Restore defaults
              </Button>
            )}
          </Disclosure>
        );
      })}
    </Card>
  );
}

function PresetOptions({ scenario, onChange, prefix }: { scenario: Scenario; onChange: Props['onChange']; prefix: string }) {
  const o = scenario.options;
  if (scenario.presetId === 'podium') {
    return (
      <div className="mt-4">
        <Checkbox label="Deduct column head areas from the slab soffit formwork" checked={o.deductColumnHeads} onChange={(v) => onChange((s) => ({ ...s, options: { ...s.options, deductColumnHeads: v } }))} />
      </div>
    );
  }
  if (scenario.presetId === 'roadway') {
    return (
      <div className="mt-4">
        <Checkbox
          label="Include additional fill for remaining excavation depth"
          description="Prices any excavation below the pavement structure as imported fill instead of leaving it unpriced."
          checked={o.includeFill}
          onChange={(v) => onChange((s) => ({ ...s, options: { ...s.options, includeFill: v } }))}
        />
      </div>
    );
  }
  return (
    <div className="mt-4 space-y-3">
      <SelectField id={`${prefix}-pipe-material`} label="Pipe material" value={o.pipeMaterial} onChange={(v) => onChange((s) => withPipeMaterial(s, v as 'rcp' | 'hdpe'))} hint="Changing material updates its unit rate and assumed outside diameter. RCP and HDPE are not automatically interchangeable.">
        {Object.entries(PIPE_OPTIONS).map(([id, p]) => (
          <option key={id} value={id}>
            {p.label}
          </option>
        ))}
      </SelectField>
      <div className="space-y-1">
        <span className="block text-[13px] font-medium">Trench excavation model</span>
        <Segmented
          label="Trench excavation model"
          value={o.trenchModel}
          options={[
            { value: 'rectangular', label: 'Rectangular' },
            { value: 'sloped', label: 'Sloped sides' },
          ]}
          onChange={(v) => onChange((s) => ({ ...s, options: { ...s.options, trenchModel: v } }))}
        />
        <p className="text-xs text-muted">A quantity calculation assumption — not a recommendation for unsupported vertical excavation.</p>
      </div>
    </div>
  );
}
