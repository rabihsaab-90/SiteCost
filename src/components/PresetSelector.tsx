import { Building2, Route, Waves, ListPlus, Check } from 'lucide-react';
import type { PresetId } from '../types.ts';
import { PRESETS, PRESET_ORDER } from '../data/presets.ts';

const ICONS: Record<PresetId, typeof Building2> = { podium: Building2, roadway: Route, storm: Waves, custom: ListPlus };

export function PresetSelector({ value, onChange, disabled }: { value: PresetId; onChange: (id: PresetId) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Project preset" className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
      {PRESET_ORDER.map((id) => {
        const preset = PRESETS[id];
        const Icon = ICONS[id];
        const selected = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(id)}
            className={`group relative flex items-start gap-3 rounded-[var(--radius-card)] border p-3 text-left transition-colors disabled:opacity-60 ${
              selected ? 'border-sage bg-sage-soft/60' : 'border-line bg-card hover:border-sage/50'
            }`}
          >
            <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-sage text-white' : 'bg-limestone text-sage'}`}>
              <Icon className="size-[18px]" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-tight">{preset.title}</span>
              <span className="mt-1 hidden text-xs leading-snug text-muted sm:block">{preset.description}</span>
              <span className="mt-1.5 block text-[11px] text-muted">{preset.categories.join(' · ')}</span>
            </span>
            {selected && <Check className="absolute right-2.5 top-2.5 size-4 text-sage" aria-label="Selected" />}
          </button>
        );
      })}
    </div>
  );
}
