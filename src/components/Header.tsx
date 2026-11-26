import { CheckCircle2, CircleAlert, Code2, Download, Printer, RotateCcw, Trash2, Loader2 } from 'lucide-react';
import type { SaveStatus } from '../utils/storage.ts';
import { Button } from './ui.tsx';

export function Logo({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      <rect width="64" height="64" rx="14" fill="#4A6B5D" />
      <rect x="14" y="34" width="36" height="5" rx="1" fill="#FAF9F6" />
      <rect x="14" y="41" width="36" height="5" rx="1" fill="#F2EFE9" opacity="0.8" />
      <rect x="14" y="48" width="36" height="4" rx="1" fill="#C87D55" />
      <path d="M14 22h36M14 18v8M50 18v8" stroke="#FAF9F6" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M32 18v8" stroke="#C87D55" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

const SAVE_TEXT: Record<SaveStatus | 'pending', string> = {
  saved: 'Saved locally',
  pending: 'Saving…',
  unavailable: 'Local saving unavailable',
  full: 'Storage full — not saved',
  error: 'Not saved',
};

interface HeaderProps {
  projectName: string;
  onRename: (name: string) => void;
  saveStatus: SaveStatus | 'pending';
  onReset: () => void;
  onClear: () => void;
  onExport: () => void;
  onPrint: () => void;
  exportDisabled: boolean;
  exportLabel: string;
}

export function Header({ projectName, onRename, saveStatus, onReset, onClear, onExport, onPrint, exportDisabled, exportLabel }: HeaderProps) {
  const ok = saveStatus === 'saved' || saveStatus === 'pending';
  return (
    <header className="border-b border-line bg-card/80 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-lg font-semibold tracking-tight">
            Site<span className="text-sage">Cost</span>
          </span>
        </div>
        <div className="order-3 flex min-w-0 flex-1 basis-full items-center gap-2 sm:order-none sm:basis-auto">
          <label htmlFor="project-name" className="sr-only">
            Project name
          </label>
          <input
            id="project-name"
            className="min-h-9 w-full min-w-0 max-w-md rounded-lg border border-transparent bg-transparent px-2 text-[15px] font-medium hover:border-line focus:border-sage"
            value={projectName}
            onChange={(e) => onRename(e.target.value)}
          />
          <span className={`hidden shrink-0 items-center gap-1 text-xs md:inline-flex ${ok ? 'text-muted' : 'text-warning'}`} role="status">
            {saveStatus === 'pending' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : ok ? <CheckCircle2 className="size-3.5 text-success" aria-hidden /> : <CircleAlert className="size-3.5" aria-hidden />}
            {SAVE_TEXT[saveStatus]}
          </span>
        </div>
        <nav aria-label="Project actions" className="ml-auto flex flex-wrap items-center gap-1.5">
          <a href="https://github.com/rabihsaab-90/SiteCost" target="_blank" rel="noreferrer noopener" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-limestone" title="SiteCost source code on GitHub">
            <Code2 className="size-4" aria-hidden />
            <span className="hidden lg:inline">GitHub</span>
            <span className="sr-only lg:hidden">Source code on GitHub</span>
          </a>
          <Button variant="ghost" onClick={onReset} title="Reset this estimate to its preset defaults">
            <RotateCcw className="size-4" aria-hidden />
            <span className="hidden lg:inline">Reset</span>
          </Button>
          <Button variant="ghost" onClick={onClear} title="Delete all locally saved project data">
            <Trash2 className="size-4" aria-hidden />
            <span className="hidden lg:inline">Clear data</span>
          </Button>
          <Button onClick={onExport} aria-label={exportLabel} disabled={exportDisabled} title={exportDisabled ? 'Fix invalid inputs before exporting' : undefined}>
            <Download className="size-4" aria-hidden />
            <span className="hidden sm:inline">{exportLabel}</span>
          </Button>
          <Button variant="primary" onClick={onPrint} aria-label="Print or save as PDF" disabled={exportDisabled} title="Opens the browser print dialog — choose “Save as PDF” to create a PDF">
            <Printer className="size-4" aria-hidden />
            <span className="hidden sm:inline">Print / PDF</span>
          </Button>
        </nav>
      </div>
    </header>
  );
}
