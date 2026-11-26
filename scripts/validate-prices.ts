// Validates every published pricing file. Exits with code 1 on any problem.
// Usage: node scripts/validate-prices.ts
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CountryDataset, ExchangeRates, MarketManifest } from '../src/types.ts';
import { validateCountryDataset, validateExchangeRates, validateManifest } from './lib/validate.ts';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
const now = new Date();
const problems: string[] = [];

const read = <T>(file: string): T | null => {
  const path = join(DATA, file);
  if (!existsSync(path)) {
    problems.push(`${file}: missing`);
    return null;
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch (error) {
    problems.push(`${file}: invalid JSON (${String(error)})`);
    return null;
  }
};

const manifest = read<MarketManifest>('market-manifest.json');
if (manifest) {
  problems.push(...validateManifest(manifest).map((p) => `manifest: ${p}`));
  for (const [code, entry] of Object.entries(manifest.countries)) {
    const ds = read<CountryDataset>(entry.file);
    if (ds) {
      if (ds.country !== code) problems.push(`${entry.file}: country mismatch`);
      problems.push(...validateCountryDataset(ds, now).map((p) => `${entry.file}: ${p}`));
    }
  }
}
const fx = read<ExchangeRates>('exchange-rates.json');
if (fx) problems.push(...validateExchangeRates(fx, now).map((p) => `exchange-rates.json: ${p}`));

if (problems.length) {
  console.error(`Pricing validation failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Pricing data valid.');
