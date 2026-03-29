import { describe, it, expect } from 'vitest';
import { WeatherSystem } from '../../src/core/weather';

describe('WeatherSystem pressure integration', () => {
  it('setPressure overrides internal pressure', () => {
    const ws = new WeatherSystem();
    ws.setPressure(998);
    expect(ws.getState().pressure).toBe(998);
  });

  it('update does not change pressure when externally managed', () => {
    const ws = new WeatherSystem();
    ws.setPressure(1020);
    ws.update(100);
    expect(ws.getState().pressure).toBe(1020);
  });

  it('wind and humidity still react to set pressure', () => {
    const ws = new WeatherSystem();
    ws.setPressure(960);
    // Run multiple update steps so humidity lag converges
    for (let i = 0; i < 200; i++) ws.update(100);
    const state = ws.getState();
    expect(state.humidity).toBeGreaterThan(0.7);
    expect(state.windSpeed).toBeGreaterThan(5);
  });
});
