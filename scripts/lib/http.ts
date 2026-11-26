// Responsible HTTP helper: request timeout, bounded retries with back-off,
// an honest User-Agent and no credentials. Responses are treated as untrusted.

const USER_AGENT = 'SiteCost-pricing-pipeline/1.0 (open-source estimating tool; scheduled weekly)';

export async function fetchJson(url: string, init: RequestInit = {}, attempts = 3, timeoutMs = 30_000): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(init.headers ?? {}) },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
      const text = await response.text();
      if (text.length > 5_000_000) throw new Error('Response too large');
      return JSON.parse(text) as unknown;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
