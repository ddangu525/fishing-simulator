import { Vec2 } from './types';

/** Tidal harmonic constituent */
interface Constituent {
  amplitude: number; // meters
  period: number;    // hours
  phase: number;     // radians
}

/**
 * TidalProvider — abstract interface for tidal calculations.
 * Implementations: HarmonicTidalSystem (fallback), RealTidalSystem (KHOA data).
 */
export interface TidalProvider {
  getWaterLevel(t: number): number;
  getWaterLevelRate(t: number): number;
  getTideDirection(t: number): 'rising' | 'falling';
  getCurrentForce(t: number): Vec2;
  getMulttae(lunarDay: number): number;
  isSari(multtae: number): boolean;
  isJogeum(multtae: number): boolean;
}

/**
 * Regional tidal constituent presets.
 *
 * Korean seas have vastly different tidal ranges:
 * - West coast (서해): ~9m range, dominated by M2
 * - South coast (남해): ~3m range, mixed M2 + diurnal
 * - East coast (동해): ~0.2m range, almost negligible
 *
 * Amplitudes from KHOA harmonic constant tables (approximate).
 */
const REGIONAL_CONSTITUENTS: Record<string, Constituent[]> = {
  // 서해 (West Sea) — large semidiurnal tides
  west: [
    { amplitude: 0.95, period: 12.4206, phase: 0 },    // M2
    { amplitude: 0.35, period: 12.0,    phase: 0.3 },   // S2
    { amplitude: 0.20, period: 23.9345, phase: 0.8 },   // K1
    { amplitude: 0.15, period: 25.8193, phase: 1.2 },   // O1
    { amplitude: 0.18, period: 12.6583, phase: 0.5 },   // N2
  ],
  // 남해 (South Sea) — moderate, mixed tides
  south: [
    { amplitude: 0.50, period: 12.4206, phase: 0 },
    { amplitude: 0.18, period: 12.0,    phase: 0.3 },
    { amplitude: 0.15, period: 23.9345, phase: 0.8 },
    { amplitude: 0.12, period: 25.8193, phase: 1.2 },
    { amplitude: 0.10, period: 12.6583, phase: 0.5 },
  ],
  // 동해 (East Sea) — very small tides
  east: [
    { amplitude: 0.07, period: 12.4206, phase: 0 },
    { amplitude: 0.03, period: 12.0,    phase: 0.3 },
    { amplitude: 0.05, period: 23.9345, phase: 0.8 },
    { amplitude: 0.04, period: 25.8193, phase: 1.2 },
    { amplitude: 0.02, period: 12.6583, phase: 0.5 },
  ],
};

/** Map location IDs to tidal region. */
const LOCATION_REGION: Record<string, string> = {
  geoje: 'south',
  jeju: 'south',
  tongyeong: 'south',
  pohang: 'east',
  yeosu: 'south',
  ulleungdo: 'east',
};

/**
 * HarmonicTidalSystem — harmonic constituent-based tidal calculation (fallback).
 *
 * Uses five principal tidal constituents with regional amplitudes.
 * Default is west-coast (서해) for backward compatibility.
 */
export class HarmonicTidalSystem implements TidalProvider {
  private readonly constituents: Constituent[];
  private readonly DT = 60; // seconds — finite-difference step for rate

  constructor(locationId?: string) {
    const region = locationId ? LOCATION_REGION[locationId] : undefined;
    this.constituents = REGIONAL_CONSTITUENTS[region ?? 'west'];
  }

  getWaterLevel(t: number): number {
    return this.constituents.reduce((sum, c) => {
      const omega = (2 * Math.PI) / (c.period * 3600);
      return sum + c.amplitude * Math.cos(omega * t + c.phase);
    }, 0);
  }

  getWaterLevelRate(t: number): number {
    return (this.getWaterLevel(t + this.DT) - this.getWaterLevel(t - this.DT)) / (2 * this.DT);
  }

  getTideDirection(t: number): 'rising' | 'falling' {
    return this.getWaterLevelRate(t) >= 0 ? 'rising' : 'falling';
  }

  getMulttae(lunarDay: number): number {
    return ((lunarDay - 1) % 15) + 1;
  }

  isSari(multtae: number): boolean {
    return multtae === 7 || multtae === 8;
  }

  isJogeum(multtae: number): boolean {
    return multtae === 14 || multtae === 15;
  }

  getCurrentForce(t: number): Vec2 {
    const rate = this.getWaterLevelRate(t);
    const magnitude = Math.abs(rate) * 10;
    const sign = rate >= 0 ? 1 : -1;
    const axis = Math.SQRT1_2;
    return {
      x: sign * magnitude * axis,
      y: sign * magnitude * axis,
    };
  }
}

/** KHOA prediction data point: epoch seconds + height in meters above MSL. */
export interface TidePrediction {
  time: number;
  height: number;
}

/**
 * RealTidalSystem — interpolates KHOA 6-minute prediction data.
 *
 * Uses binary search + linear interpolation for O(log n) lookups.
 * Falls outside data range → clamps to nearest endpoint.
 */
export class RealTidalSystem implements TidalProvider {
  private readonly DT = 60;

  constructor(private readonly predictions: TidePrediction[]) {
    if (predictions.length < 2) {
      throw new Error('RealTidalSystem requires at least 2 data points');
    }
  }

  getWaterLevel(t: number): number {
    const preds = this.predictions;

    // Clamp to data range
    if (t <= preds[0].time) return preds[0].height;
    if (t >= preds[preds.length - 1].time) return preds[preds.length - 1].height;

    // Binary search for bracketing interval
    let lo = 0;
    let hi = preds.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (preds[mid].time <= t) lo = mid;
      else hi = mid;
    }

    // Linear interpolation
    const t0 = preds[lo].time;
    const t1 = preds[hi].time;
    const frac = (t - t0) / (t1 - t0);
    return preds[lo].height + frac * (preds[hi].height - preds[lo].height);
  }

  getWaterLevelRate(t: number): number {
    return (this.getWaterLevel(t + this.DT) - this.getWaterLevel(t - this.DT)) / (2 * this.DT);
  }

  getTideDirection(t: number): 'rising' | 'falling' {
    return this.getWaterLevelRate(t) >= 0 ? 'rising' : 'falling';
  }

  getMulttae(lunarDay: number): number {
    return ((lunarDay - 1) % 15) + 1;
  }

  isSari(multtae: number): boolean {
    return multtae === 7 || multtae === 8;
  }

  isJogeum(multtae: number): boolean {
    return multtae === 14 || multtae === 15;
  }

  getCurrentForce(t: number): Vec2 {
    const rate = this.getWaterLevelRate(t);
    const magnitude = Math.abs(rate) * 10;
    const sign = rate >= 0 ? 1 : -1;
    const axis = Math.SQRT1_2;
    return {
      x: sign * magnitude * axis,
      y: sign * magnitude * axis,
    };
  }
}

// Backward compatibility — TidalSystem is an alias for HarmonicTidalSystem
export { HarmonicTidalSystem as TidalSystem };
