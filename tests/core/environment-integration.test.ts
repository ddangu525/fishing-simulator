import { describe, it, expect } from 'vitest';
import { Simulation } from '../../src/core/simulation';
import { StrategyAnalyzer } from '../../src/core/strategy';

describe('Environment realism integration', () => {
  it('summer Geoje has warm surface, cold deep water', () => {
    const sim = new Simulation(new Date(2026, 7, 15), 'geoje');
    const env = sim.getEnvironment();
    const surface = env.getWaterTemp(500, 250, 0);
    const deep = env.getWaterTemp(500, 250, 20);
    expect(surface).toBeGreaterThan(23);
    expect(deep).toBeLessThan(surface - 5);
  });

  it('winter Geoje has cold water everywhere', () => {
    const sim = new Simulation(new Date(2026, 0, 15), 'geoje');
    const env = sim.getEnvironment();
    const surface = env.getWaterTemp(500, 250, 0);
    expect(surface).toBeLessThan(12);
  });

  it('Pohang has different temp from Geoje', () => {
    const simG = new Simulation(new Date(2026, 7, 15), 'geoje');
    const simP = new Simulation(new Date(2026, 7, 15), 'pohang');
    const gTemp = simG.getEnvironment().getWaterTemp(500, 250, 0);
    const pTemp = simP.getEnvironment().getWaterTemp(500, 250, 0);
    expect(gTemp).not.toBe(pTemp);
  });

  it('ticking updates current field from tidal data', () => {
    // Tick with large dt so envAccum1s fires and tidal rate is meaningful.
    // Use 2-hour sim steps to ensure we're well past slack tide.
    const sim = new Simulation(new Date(2026, 7, 15, 10, 0, 0), 'geoje');
    for (let i = 0; i < 20; i++) sim.tick(7200000); // 20 × 2h = 40h total
    // Check the velocity arrays — at least one cell must be non-zero
    const { vx, vz } = sim.getEnvironment().getVelocityArrays();
    const maxMag = Math.max(...Array.from(vx).map((v, i) => Math.sqrt(v ** 2 + vz[i] ** 2)));
    expect(maxMag).toBeGreaterThan(0);
  });

  it('pressure is deterministic for same date', () => {
    const simA = new Simulation(new Date(2026, 7, 15), 'geoje');
    const simB = new Simulation(new Date(2026, 7, 15), 'geoje');
    const epochSec = new Date(2026, 7, 15).getTime() / 1000;
    expect(simA.getEnvironment().getPressureTrend(epochSec).current)
      .toBe(simB.getEnvironment().getPressureTrend(epochSec).current);
  });

  it('sun times vary by season', () => {
    const summer = new Simulation(new Date(2026, 6, 15), 'geoje');
    const winter = new Simulation(new Date(2026, 11, 15), 'geoje');
    expect(summer.getEnvironment().getSunTimes().rise)
      .toBeLessThan(winter.getEnvironment().getSunTimes().rise);
    expect(summer.getEnvironment().getSunTimes().set)
      .toBeGreaterThan(winter.getEnvironment().getSunTimes().set);
  });

  it('strategy scoring reflects environmental data', () => {
    const sim = new Simulation(new Date(2026, 7, 15), 'geoje');
    for (let i = 0; i < 20; i++) sim.tick(100);

    const simTime = sim.getTime();
    const weather = sim.getWeather();
    const tidal = sim.getTidalInfo();
    const env = sim.getEnvironment();
    const trend = env.getPressureTrend(simTime.timestamp / 1000);
    const sunTimes = env.getSunTimes();

    const analyzer = new StrategyAnalyzer();
    const forecasts = analyzer.analyze(simTime, weather, tidal, 'geoje', {
      pressureDelta24h: trend.delta24h,
      sunTimes,
    });

    expect(forecasts.length).toBeGreaterThan(0);
    expect(forecasts.filter(f => f.score > 0).length).toBeGreaterThan(5);
  });
});
