const inputBase = 'w-full min-h-9 rounded-lg border bg-card px-2.5 text-sm text-ink placeholder:text-muted/70 disabled:bg-limestone disabled:text-muted read-only:bg-limestone/60';

export function inputClass(error?: boolean): string {
  return `${inputBase} ${error ? 'border-error' : 'border-line focus:border-sage'}`;
}

