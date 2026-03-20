import { Vec2 } from './types';

/** Tidal harmonic constituent */
interface Constituent {
  amplitude: number; // meters
  period: number;    // hours
  phase: number;     // radians
}

/**
 * TidalSystem — harmonic tidal analysis
 *
 * Uses the five principal tidal constituents:
 *   M2  — principal lunar semidiurnal  (amp=0.95, T=12.4206h)
 *   S2  — principal solar semidiurnal  (amp=0.35, T=12h)
 *   K1  — lunisolar diurnal            (amp=0.20, T=23.9345h)
 *   O1  — principal lunar diurnal      (amp=0.15, T=25.8193h)
 *   N2  — larger lunar elliptic        (amp=0.18, T=12.6583h)
 *
 * getWaterLevel(t) — seconds since epoch → water level in metres above MSL
 */
export class TidalSystem {
  private readonly constituents: Constituent[] = [
    { amplitude: 0.95, period: 12.4206, phase: 0 },   // M2
    { amplitude: 0.35, period: 12.0,    phase: 0.3 },  // S2
    { amplitude: 0.20, period: 23.9345, phase: 0.8 },  // K1
    { amplitude: 0.15, period: 25.8193, phase: 1.2 },  // O1
    { amplitude: 0.18, period: 12.6583, phase: 0.5 },  // N2
  ];

  private readonly DT = 60; // seconds — finite-difference step for rate

  /** Water level in metres at time t (seconds). */
  getWaterLevel(t: number): number {
    return this.constituents.reduce((sum, c) => {
      const omega = (2 * Math.PI) / (c.period * 3600); // rad/s
      return sum + c.amplitude * Math.cos(omega * t + c.phase);
    }, 0);
  }

  /** Rate of change of water level (m/s) at time t. */
  getWaterLevelRate(t: number): number {
    return (this.getWaterLevel(t + this.DT) - this.getWaterLevel(t - this.DT)) / (2 * this.DT);
  }

  /** 'rising' or 'falling' at time t (seconds). */
  getTideDirection(t: number): 'rising' | 'falling' {
    return this.getWaterLevelRate(t) >= 0 ? 'rising' : 'falling';
  }

  /**
   * 물때 (multtae) 1-15 from a Korean lunar day (1-30).
   * The first half of the lunar month (days 1-15) maps directly;
   * the second half (days 16-30) mirrors back to 1-15.
   */
  getMulttae(lunarDay: number): number {
    return ((lunarDay - 1) % 15) + 1;
  }

  /**
   * 사리 (sari) — spring tide.
   * Occurs at multtae 7 and 8.
   */
  isSari(multtae: number): boolean {
    return multtae === 7 || multtae === 8;
  }

  /**
   * 조금 (jogeum) — neap tide.
   * Occurs at multtae 14 and 15.
   */
  isJogeum(multtae: number): boolean {
    return multtae === 14 || multtae === 15;
  }

  /**
   * Tidal current force vector at time t (seconds).
   * Direction follows Korean west-coast convention:
   *   flood (rising) → NE  (+x, +y)
   *   ebb  (falling) → SW  (-x, -y)
   * Magnitude scales with |rate|.
   */
  getCurrentForce(t: number): Vec2 {
    const rate = this.getWaterLevelRate(t);
    const magnitude = Math.abs(rate) * 10; // scale to reasonable force units
    const sign = rate >= 0 ? 1 : -1;

    // NE/SW axis: unit vector (1/√2, 1/√2)
    const axis = Math.SQRT1_2; // 1 / sqrt(2)
    return {
      x: sign * magnitude * axis,
      y: sign * magnitude * axis,
    };
  }
}
