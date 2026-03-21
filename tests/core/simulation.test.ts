import { describe, it, expect } from 'vitest';
import { Simulation } from '../../src/core/simulation';

describe('Simulation', () => {
  it('initializes with current date/time by default', () => {
    const sim = new Simulation();
    const time = sim.getTime();
    const now = new Date();
    expect(time.year).toBe(now.getFullYear());
    expect(time.month).toBe(now.getMonth() + 1);
    expect(time.day).toBe(now.getDate());
    expect(time.hour).toBe(now.getHours());
  });

  it('accepts a custom initial date', () => {
    const sim = new Simulation(new Date(2024, 8, 15));
    const time = sim.getTime();
    expect(time.year).toBe(2024);
    expect(time.month).toBe(9);
    expect(time.day).toBe(15);
  });

  it('tick advances simulation time', () => {
    const sim = new Simulation();
    const t0 = sim.getTime().timestamp;
    sim.tick(100);
    const t1 = sim.getTime().timestamp;
    expect(t1).toBeGreaterThan(t0);
  });

  it('pause prevents time advancement', () => {
    const sim = new Simulation();
    sim.setPaused(true);
    const t0 = sim.getTime().timestamp;
    sim.tick(100);
    expect(sim.getTime().timestamp).toBe(t0);
  });

  it('speed multiplier affects tick size', () => {
    const baseDate = new Date(2024, 8, 15);
    const sim1 = new Simulation(baseDate);
    const sim10 = new Simulation(baseDate);
    const startTs = new Date(2024, 8, 15, 6).getTime();
    sim10.setSpeed(10);
    sim1.tick(100);
    sim10.tick(100);
    const dt1 = sim1.getTime().timestamp - startTs;
    const dt10 = sim10.getTime().timestamp - startTs;
    expect(dt10).toBeGreaterThan(dt1 * 5);
  });

  it('exposes weather state', () => {
    const sim = new Simulation();
    const weather = sim.getWeather();
    expect(weather.pressure).toBeGreaterThan(900);
    expect(weather.temperature).toBeDefined();
  });

  it('exposes tidal info', () => {
    const sim = new Simulation();
    const tidal = sim.getTidalInfo();
    expect(tidal.multtae).toBeGreaterThanOrEqual(1);
    expect(tidal.multtae).toBeLessThanOrEqual(15);
  });
});
