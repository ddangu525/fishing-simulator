import { describe, it, expect } from 'vitest';
import { Simulation } from '../../src/core/simulation';

describe('Simulation environment integration', () => {
  it('exposes EnvironmentSystem', () => {
    const sim = new Simulation(new Date(2026, 7, 15));
    expect(sim.getEnvironment()).toBeDefined();
  });

  it('environment provides seasonal water temp', () => {
    const sim = new Simulation(new Date(2026, 7, 15));
    const temp = sim.getEnvironment().getWaterTemp(500, 250, 0);
    expect(temp).toBeGreaterThan(20);
    expect(temp).toBeLessThan(30);
  });

  it('environment provides pressure trend', () => {
    const sim = new Simulation(new Date(2026, 7, 15));
    const epochSec = new Date(2026, 7, 15).getTime() / 1000;
    const trend = sim.getEnvironment().getPressureTrend(epochSec);
    expect(trend.current).toBeGreaterThan(940);
    expect(trend.current).toBeLessThan(1040);
  });

  it('environment provides sun times', () => {
    const sim = new Simulation(new Date(2026, 7, 15));
    const sun = sim.getEnvironment().getSunTimes();
    expect(sun.rise).toBeLessThan(6.5);
    expect(sun.set).toBeGreaterThan(18);
  });

  it('tick updates weather pressure from environment', () => {
    const sim = new Simulation(new Date(2026, 7, 15));
    for (let i = 0; i < 100; i++) sim.tick(100);
    const weather = sim.getWeather();
    expect(weather.pressure).toBeGreaterThan(940);
    expect(weather.pressure).toBeLessThan(1040);
  });
});
