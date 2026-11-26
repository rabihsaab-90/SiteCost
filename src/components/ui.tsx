import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, X } from 'lucide-react';
import type { InputUnit, MeasurementSystem } from '../types.ts';
import { displayUnit, fromDisplay, toDisplay } from '../utils/unitConversion.ts';
import { inputClass } from './styles.ts';
import { parseNumber } from '../utils/validation.ts';
import { unitLabel } from '../utils/formatting.ts';

export function Card({ children, className = '', as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'aside'; 'aria-labelledby'?: string; id?: string }) {
  return (
    <Tag className={`rounded-[var(--radius-card)] border border-line bg-card ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function SectionHeading({ id, children, action, level = 2 }: { id?: string; children: ReactNode; action?: ReactNode; level?: 2 | 3 }) {
  const Tag = level === 2 ? 'h2' : 'h3';
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <Tag id={id} className={level === 2 ? 'text-[15px] font-semibold tracking-tight' : 'text-sm font-semibold'}>
        {children}
      </Tag>
      {action}
    </div>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-sage text-white hover:bg-sage-hover border-sage',
  secondary: 'bg-card text-ink hover:bg-limestone border-line',
  ghost: 'bg-transparent text-ink hover:bg-limestone border-transparent',
  danger: 'bg-card text-error hover:bg-error-soft border-line',
};

export function Button({ variant = 'secondary', className = '', children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({ tone = 'neutral', children, title }: { tone?: 'neutral' | 'sage' | 'warning' | 'error' | 'terracotta'; children: ReactNode; title?: string }) {
  const tones = {
    neutral: 'bg-limestone text-muted border-line',
    sage: 'bg-sage-soft text-sage border-sage/20',
    warning: 'bg-warning-soft text-warning border-warning/20',
    error: 'bg-error-soft text-error border-error/20',
    terracotta: 'bg-terracotta-soft text-[#8a4f30] border-terracotta/20',
  };
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

interface NumberFieldProps {
  id: string;
  label: string;
  /** Canonical SI value as raw text. */
  value: string;
  unit: InputUnit;
  system: MeasurementSystem;
  onChange: (siValue: string) => void;
  error?: string;
  description?: string;
  disabled?: boolean;
  compact?: boolean;
  trailing?: ReactNode;
}

/**
 * Numeric input bound to an SI value. In imperial mode the field shows and accepts
 * US customary values but always stores SI, so switching systems never changes geometry.
 */
export function NumberField({ id, label, value, unit, system, onChange, error, description, disabled, compact, trailing }: NumberFieldProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const shown = displayUnit(unit, system);
  const convert = system === 'imperial' && shown.factor !== 1;
  const parsed = parseNumber(value);
  const display = editing ?? (convert && parsed.ok ? String(Number(toDisplay(parsed.value, unit, system).toFixed(4))) : value);
  const describedBy = [error ? `${id}-error` : '', description ? `${id}-desc` : ''].filter(Boolean).join(' ') || undefined;

  const handle = (text: string) => {
    setEditing(text);
    if (!convert) return onChange(text);
    const p = parseNumber(text);
    onChange(p.ok ? String(Number(fromDisplay(p.value, unit, system).toPrecision(12))) : text);
  };

  return (
    <div className={compact ? '' : 'space-y-1'}>
      <label htmlFor={id} className="flex items-center justify-between gap-2 text-[13px] font-medium text-ink">
        <span>{label}</span>
        {trailing}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          className={`${inputClass(Boolean(error))} num pr-14`}
          value={display}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          onFocus={() => setEditing(display)}
          onBlur={() => setEditing(null)}
          onChange={(e) => handle(e.target.value)}
        />
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted num">{unitLabel(shown.unit)}</span>
      </div>
      {error && (
        <p id={`${id}-error`} className="text-xs text-error">
          {error}
        </p>
      )}
      {description && !compact && (
        <p id={`${id}-desc`} className="text-xs text-muted">
          {description}
        </p>
      )}
    </div>
  );
}

export function TextField({ id, label, value, onChange, placeholder, type = 'text', error }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; error?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-[13px] font-medium">
        {label}
      </label>
      <input id={id} type={type} className={inputClass(Boolean(error))} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} />
      {error && <p className="text-xs text-error">{error}</p>}
    </div>
  );
}

export function SelectField({ id, label, value, onChange, children, disabled, hint }: { id: string; label: string; value: string; onChange: (v: string) => void; children: ReactNode; disabled?: boolean; hint?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-[13px] font-medium">
        {label}
      </label>
      <select id={id} className={inputClass()} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {children}
      </select>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Checkbox({ label, checked, onChange, disabled, description }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#4a6b5d]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id} className="text-[13px] leading-snug">
        {label}
        {description && <span className="block text-xs text-muted">{description}</span>}
      </label>
    </div>
  );
}

/** Accessible two-or-more option segmented control. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border border-line bg-limestone p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`min-h-8 rounded-md px-2.5 text-[13px] font-medium transition-colors disabled:opacity-40 ${value === o.value ? 'bg-sage text-white shadow-sm' : 'text-muted hover:bg-card hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Disclosure({ title, children, defaultOpen = false, badge }: { title: string; children: ReactNode; defaultOpen?: boolean; badge?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="border-t border-line first:border-t-0">
      <h3>
        <button type="button" className="flex w-full items-center justify-between gap-2 py-3 text-left text-sm font-semibold" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <span className="flex items-center gap-2">
            {title}
            {badge}
          </span>
          <ChevronDown className={`size-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </h3>
      <div id={id} hidden={!open} className="pb-4">
        {children}
      </div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={`${title}-title`}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? 'max-w-3xl' : 'max-w-lg'} rounded-[var(--radius-card)] border border-line bg-card p-0 text-ink shadow-xl`}
    >
      {open && (
        <div className="max-h-[85vh] overflow-y-auto p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 id={`${title}-title`} className="text-base font-semibold">
              {title}
            </h2>
            <button type="button" className="rounded-md p-1 text-muted hover:bg-limestone" onClick={onClose} aria-label="Close dialog">
              <X className="size-4" aria-hidden />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Notice({ tone = 'warning', children, icon }: { tone?: 'warning' | 'error' | 'info' | 'success'; children: ReactNode; icon?: ReactNode }) {
  const tones = {
    warning: 'border-warning/25 bg-warning-soft text-[#6f4c16]',
    error: 'border-error/25 bg-error-soft text-[#8c3434]',
    info: 'border-line bg-limestone text-ink',
    success: 'border-success/25 bg-sage-soft text-[#2c5a40]',
  };
  return (
    <div className={`flex gap-2 rounded-lg border px-3 py-2 text-[13px] leading-snug ${tones[tone]}`}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
