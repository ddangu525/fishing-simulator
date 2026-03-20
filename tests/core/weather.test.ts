import { describe, it, expect } from 'vitest';
import { WeatherSystem } from '../../src/core/weather';
import { WeatherClass } from '../../src/core/types';

describe('WeatherSystem', () => {
  it('initializes with default state', () => {
    const ws = new WeatherSystem();
    const state = ws.getState();
    expect(state.pressure).toBeGreaterThan(900);
    expect(state.pressure).toBeLessThan(1100);
    expect(state.temperature).toBeGreaterThan(-10);
    expect(state.temperature).toBeLessThan(45);
    expect(state.windSpeed).toBeGreaterThanOrEqual(0);
  });

  it('pressure changes gradually over time', () => {
    const ws = new WeatherSystem();
    const p0 = ws.getState().pressure;
    ws.update(3600);
    const p1 = ws.getState().pressure;
    expect(Math.abs(p1 - p0)).toBeLessThan(10);
  });

  it('wind speed and direction are derived from pressure', () => {
    const ws = new WeatherSystem();
    ws.update(3600);
    const state = ws.getState();
    expect(state.windDirection).toBeGreaterThanOrEqual(0);
    expect(state.windDirection).toBeLessThan(2 * Math.PI);
    expect(state.windSpeed).toBeGreaterThanOrEqual(0);
  });

  it('wave height correlates with wind speed', () => {
    const ws = new WeatherSystem({ windSpeed: 10 });
    const state = ws.getState();
    expect(state.waveHeight).toBeGreaterThan(0);
    const ws2 = new WeatherSystem({ windSpeed: 0 });
    const state2 = ws2.getState();
    expect(state2.waveHeight).toBeLessThan(state.waveHeight);
  });

  it('determines weather class from pressure and humidity', () => {
    const ws = new WeatherSystem({ pressure: 1020, humidity: 0.3 });
    expect(ws.getState().weatherClass).toBe(WeatherClass.Clear);
    const ws2 = new WeatherSystem({ pressure: 990, humidity: 0.9 });
    expect(ws2.getState().weatherClass).toBe(WeatherClass.Storm);
  });

  it('calculates water temperature', () => {
    const ws = new WeatherSystem({ surfaceTemp: 22, bottomTemp: 17 });
    const state = ws.getState();
    expect(state.surfaceTemp).toBeCloseTo(22, 0);
    expect(state.bottomTemp).toBeCloseTo(17, 0);
  });

  it('typhoon triggers at very low pressure', () => {
    const ws = new WeatherSystem({ pressure: 950, humidity: 0.95, windSpeed: 25 });
    expect(ws.getState().weatherClass).toBe(WeatherClass.Typhoon);
  });
});
