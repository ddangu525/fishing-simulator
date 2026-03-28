import { describe, it, expect } from 'vitest';
import {
  HarmonicTidalSystem,
  RealTidalSystem,
  type TidePrediction,
  type TidalProvider,
} from '../../src/core/tidal';

describe('TidalProvider interface', () => {
  it('HarmonicTidalSystem and RealTidalSystem both satisfy TidalProvider', () => {
    const harmonic: TidalProvider = new HarmonicTidalSystem();
    const predictions: TidePrediction[] = [
      { time: 0, height: 0 },
      { time: 3600, height: 1 },
      { time: 7200, height: 0 },
    ];
    const real: TidalProvider = new RealTidalSystem(predictions);
    // Both have all required methods
    for (const provider of [harmonic, real]) {
      expect(typeof provider.getWaterLevel).toBe('function');
      expect(typeof provider.getWaterLevelRate).toBe('function');
      expect(typeof provider.getTideDirection).toBe('function');
      expect(typeof provider.getCurrentForce).toBe('function');
      expect(typeof provider.getMulttae).toBe('function');
      expect(typeof provider.isSari).toBe('function');
      expect(typeof provider.isJogeum).toBe('function');
    }
  });
});

describe('HarmonicTidalSystem — regional constituents', () => {
  it('default (no locationId) uses west-coast amplitudes', () => {
    const sys = new HarmonicTidalSystem();
    // West coast has the largest amplitude — peak should exceed 1m
    let maxLevel = 0;
    for (let h = 0; h < 24; h++) {
      const level = Math.abs(sys.getWaterLevel(h * 3600));
      if (level > maxLevel) maxLevel = level;
    }
    expect(maxLevel).toBeGreaterThan(1);
  });

  it('east-coast (pohang) has much smaller tidal range than west', () => {
    const west = new HarmonicTidalSystem(); // default = west
    const east = new HarmonicTidalSystem('pohang');

    let westMax = 0, eastMax = 0;
    for (let h = 0; h < 48; h++) {
      const t = h * 3600;
      westMax = Math.max(westMax, Math.abs(west.getWaterLevel(t)));
      eastMax = Math.max(eastMax, Math.abs(east.getWaterLevel(t)));
    }

    // East coast should be at least 5x smaller
    expect(eastMax).toBeLessThan(westMax / 5);
  });

  it('south-coast (geoje) is between west and east', () => {
    const west = new HarmonicTidalSystem();
    const south = new HarmonicTidalSystem('geoje');
    const east = new HarmonicTidalSystem('pohang');

    let westMax = 0, southMax = 0, eastMax = 0;
    for (let h = 0; h < 48; h++) {
      const t = h * 3600;
      westMax = Math.max(westMax, Math.abs(west.getWaterLevel(t)));
      southMax = Math.max(southMax, Math.abs(south.getWaterLevel(t)));
      eastMax = Math.max(eastMax, Math.abs(east.getWaterLevel(t)));
    }

    expect(southMax).toBeLessThan(westMax);
    expect(southMax).toBeGreaterThan(eastMax);
  });

  it('ulleungdo uses east-coast constituents', () => {
    const ulleung = new HarmonicTidalSystem('ulleungdo');
    const pohang = new HarmonicTidalSystem('pohang');

    // Both east coast — same amplitudes
    const t = 6 * 3600;
    expect(ulleung.getWaterLevel(t)).toBe(pohang.getWaterLevel(t));
  });
});

describe('RealTidalSystem', () => {
  // Generate a simple sine-wave prediction (6-min intervals, 24 hours)
  function makeSineData(amplitude: number, periodHours: number): TidePrediction[] {
    const data: TidePrediction[] = [];
    const intervalSec = 360; // 6 minutes
    const totalSec = 24 * 3600;
    for (let t = 0; t <= totalSec; t += intervalSec) {
      const omega = (2 * Math.PI) / (periodHours * 3600);
      data.push({ time: t, height: amplitude * Math.sin(omega * t) });
    }
    return data;
  }

  it('throws if fewer than 2 data points', () => {
    expect(() => new RealTidalSystem([])).toThrow();
    expect(() => new RealTidalSystem([{ time: 0, height: 0 }])).toThrow();
  });

  it('interpolates correctly between data points', () => {
    const data = makeSineData(1.0, 12.4206);
    const sys = new RealTidalSystem(data);

    // Check midpoint between two data points
    const t0 = data[10].time;
    const t1 = data[11].time;
    const midT = (t0 + t1) / 2;
    const midH = (data[10].height + data[11].height) / 2;

    expect(sys.getWaterLevel(midT)).toBeCloseTo(midH, 6);
  });

  it('returns exact values at data points', () => {
    const data = makeSineData(1.5, 12);
    const sys = new RealTidalSystem(data);

    for (let i = 0; i < Math.min(10, data.length); i++) {
      expect(sys.getWaterLevel(data[i].time)).toBeCloseTo(data[i].height, 6);
    }
  });

  it('clamps to nearest endpoint outside data range', () => {
    const data: TidePrediction[] = [
      { time: 1000, height: 0.5 },
      { time: 2000, height: 1.0 },
      { time: 3000, height: 0.3 },
    ];
    const sys = new RealTidalSystem(data);

    expect(sys.getWaterLevel(0)).toBe(0.5);     // before range → first
    expect(sys.getWaterLevel(5000)).toBe(0.3);   // after range → last
  });

  it('detects rising/falling correctly', () => {
    const data: TidePrediction[] = [
      { time: 0, height: 0 },
      { time: 3600, height: 1 },
      { time: 7200, height: 2 },
      { time: 10800, height: 1 },
    ];
    const sys = new RealTidalSystem(data);

    expect(sys.getTideDirection(1800)).toBe('rising');   // between 0→1
    expect(sys.getTideDirection(9000)).toBe('falling');   // between 2→1
  });

  it('produces current force proportional to rate', () => {
    const data = makeSineData(2.0, 12);
    const sys = new RealTidalSystem(data);

    // sin(2π·t/12h): peak at 3h (rate≈0), zero-crossing at 6h (rate max)
    const forceAtPeak = sys.getCurrentForce(3 * 3600);
    const forceAtCrossing = sys.getCurrentForce(6 * 3600);
    const magPeak = Math.sqrt(forceAtPeak.x ** 2 + forceAtPeak.y ** 2);
    const magCrossing = Math.sqrt(forceAtCrossing.x ** 2 + forceAtCrossing.y ** 2);

    // At peak height, rate ≈ 0 → force should be small
    // At zero crossing, rate is maximum → force should be large
    expect(magPeak).toBeLessThan(magCrossing);
  });

  it('multtae/sari/jogeum work identically to HarmonicTidalSystem', () => {
    const data: TidePrediction[] = [
      { time: 0, height: 0 },
      { time: 3600, height: 1 },
    ];
    const real = new RealTidalSystem(data);
    const harmonic = new HarmonicTidalSystem();

    for (let d = 1; d <= 30; d++) {
      expect(real.getMulttae(d)).toBe(harmonic.getMulttae(d));
    }
    expect(real.isSari(7)).toBe(true);
    expect(real.isSari(8)).toBe(true);
    expect(real.isSari(1)).toBe(false);
    expect(real.isJogeum(14)).toBe(true);
    expect(real.isJogeum(15)).toBe(true);
    expect(real.isJogeum(7)).toBe(false);
  });
});
