/**
 * KHOA API client — fetches tidal predictions and water temperature
 * from the KHOA (Korea Hydrographic and Oceanographic Agency) Open API
 * via a Vercel serverless proxy at /api/khoa.
 *
 * Returns null on any failure (caller falls back to HarmonicTidalSystem).
 */

import type { TidePrediction } from '../core/tidal';

export type DataSource = 'khoa' | 'fallback';

export interface KhoaTideResult {
  predictions: TidePrediction[];
  source: DataSource;
}

export interface KhoaTempResult {
  temp: number;
  source: DataSource;
}

// Cache: key → { data, expiry }
const cache = new Map<string, { data: unknown; expiry: number }>();
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes

function cacheKey(type: string, station: string, date: string): string {
  return `${type}:${station}:${date}`;
}

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry || Date.now() > entry.expiry) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCache(key: string, data: unknown): void {
  cache.set(key, { data, expiry: Date.now() + CACHE_TTL });
}

function formatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * Fetch tidal predictions from KHOA API.
 * Returns null if API is unavailable (no proxy, no key, network error).
 *
 * TODO: Implement actual fetch in Task 1 (Lane A) when API key is available.
 */
export async function fetchTidePredictions(
  stationCode: string,
  date: Date,
  _signal?: AbortSignal,
): Promise<KhoaTideResult | null> {
  const dateStr = formatDate(date);
  const key = cacheKey('tide', stationCode, dateStr);

  const cached = getCached<KhoaTideResult>(key);
  if (cached) return cached;

  // TODO: Replace with actual /api/khoa fetch when proxy is deployed
  // const url = `/api/khoa?type=tide&station=${stationCode}&date=${dateStr}`;
  // const res = await fetch(url, { signal });
  // ...parse response...

  return null; // Fallback — KHOA not available yet
}

/**
 * Fetch water temperature from KHOA API.
 * Returns null if unavailable.
 *
 * TODO: Implement actual fetch in Task 1 (Lane A).
 */
export async function fetchWaterTemp(
  stationCode: string,
  date: Date,
  _signal?: AbortSignal,
): Promise<KhoaTempResult | null> {
  const dateStr = formatDate(date);
  const key = cacheKey('temp', stationCode, dateStr);

  const cached = getCached<KhoaTempResult>(key);
  if (cached) return cached;

  // TODO: Replace with actual fetch
  return null;
}

/** Export cache helpers for use in actual implementation */
export { setCache, cacheKey, formatDate };
