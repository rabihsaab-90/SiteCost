import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App.tsx';

beforeEach(() => {
  localStorage.clear();
  // Offline: pricing files cannot be fetched, so the app must fall back to built-in illustrative rates.
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
  vi.stubGlobal('confirm', vi.fn(() => true));
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SiteCost app', () => {
  it('loads the roadway demonstration estimate with the hand-calculated total', async () => {
    render(<App />);
    const summary = screen.getByRole('complementary', { name: 'Estimate summary' });
    // 199,701.57 direct → +15% OH&P → +10% contingency → +13% HST = 285,463.41
    expect(within(summary).getAllByText('$285,463.41').length).toBeGreaterThan(0);
    expect(await screen.findByText(/Using built-in illustrative rates/)).toBeTruthy();
  });

  it('blocks exports and marks the estimate incomplete when a required input is cleared', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Road length'), { target: { value: '' } });
    expect(screen.getByText('This value is required.')).toBeTruthy();
    expect(screen.getByText(/Estimate incomplete\./)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Export CSV' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('switches presets without losing the previous preset as a draft', () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText('Road length'), { target: { value: '300' } });
    fireEvent.click(screen.getByRole('radio', { name: /Structural Concrete Building Podium/ }));
    expect(screen.getByLabelText('Slab area')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Municipal Roadway Reconstruction/ }));
    expect((screen.getByLabelText('Road length') as HTMLInputElement).value).toBe('300');
  });

  it('creates an independent value engineering alternative', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Value Engineering — Design vs. Cost/ }));
    fireEvent.click(screen.getByRole('button', { name: /Example: Granular B/ }));
    expect(screen.getByText('Potential cost savings — engineering verification required')).toBeTruthy();
    // Baseline input is unchanged.
    expect((screen.getByLabelText('Granular B sub-base thickness') as HTMLInputElement).value).toBe('300');
  });

  it('shows imperial values without changing the total', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: 'US customary' }));
    expect((screen.getByLabelText('Road length') as HTMLInputElement).value).toBe('820.21');
    const summary = screen.getByRole('complementary', { name: 'Estimate summary' });
    expect(within(summary).getAllByText('$285,463.41').length).toBeGreaterThan(0);
  });
});
