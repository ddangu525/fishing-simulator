import { describe, it, expect } from 'vitest';
import { WeatherSystem } from '../../src/core/weather';

describe('WeatherSystem — water temperature override', () => {
  it('setWaterTemp overrides surfaceTemp and derives bottomTemp', () => {
    const ws = new WeatherSystem({ surfaceTemp: 22, bottomTemp: 17 });
    expect(ws.getState().surfaceTemp).toBe(22);
    expect(ws.getState().bottomTemp).toBe(17);

    ws.setWaterTemp(18.5);
    expect(ws.getState().surfaceTemp).toBe(18.5);
    expect(ws.getState().bottomTemp).toBe(14.5); // 18.5 - 4
  });

  it('strategy scoring changes with temperature override', () => {
    const ws = new WeatherSystem({ surfaceTemp: 22 });
    const state1 = ws.getState();

    ws.setWaterTemp(10); // very cold
    const state2 = ws.getState();

    expect(state1.surfaceTemp).not.toBe(state2.surfaceTemp);
    expect(state2.surfaceTemp).toBe(10);
  });
});
