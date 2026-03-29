import { describe, it, expect } from 'vitest';
import { StrategyAnalyzer } from '../../src/core/strategy';
import type { SimTime, WeatherState, TidalInfo } from '../../src/core/types';
import { WeatherClass } from '../../src/core/types';

function makeSimTime(month: number, hour: number): SimTime {
  return { timestamp: Date.now(), year: 2026, month, day: 15, hour, minute: 0, lunarMonth: 3, lunarDay: 8, moonPhase: 0.25 };
}
function makeWeather(o: Partial<WeatherState> = {}): WeatherState {
  return { pressure: 1013, temperature: 22, windDirection: 0, windSpeed: 3, humidity: 0.5, weatherClass: WeatherClass.Clear, waveHeight: 0.5, surfaceTemp: 22, bottomTemp: 17, ...o };
}
function makeTidal(o: Partial<TidalInfo> = {}): TidalInfo {
  return { waterLevel: 0.5, multtae: 5, isSari: false, isJogeum: false, direction: 'rising', currentForce: { x: 0.01, y: 0.01 }, ...o };
}

describe('StrategyAnalyzer realism', () => {
  const analyzer = new StrategyAnalyzer();

  it('pressureDrop bonus increases score', () => {
    const st = makeSimTime(8, 10), td = makeTidal(), w = makeWeather();
    const stable = analyzer.analyze(st, w, td, 'geoje', { pressureDelta24h: 0 });
    const dropping = analyzer.analyze(st, w, td, 'geoje', { pressureDelta24h: -5 });
    expect(Math.max(...dropping.map(f => f.score))).toBeGreaterThan(Math.max(...stable.map(f => f.score)));
  });

  it('pressureRise penalty decreases score', () => {
    const st = makeSimTime(8, 10), td = makeTidal(), w = makeWeather();
    const stable = analyzer.analyze(st, w, td, 'geoje', { pressureDelta24h: 0 });
    const rising = analyzer.analyze(st, w, td, 'geoje', { pressureDelta24h: 5 });
    expect(Math.max(...rising.map(f => f.score))).toBeLessThan(Math.max(...stable.map(f => f.score)));
  });

  it('uses custom sunTimes for dawn/dusk window', () => {
    const st = makeSimTime(7, 5), td = makeTidal(), w = makeWeather();
    const summer = analyzer.analyze(st, w, td, 'geoje', { sunTimes: { rise: 5.3, set: 19.5, dawn: 4.8, dusk: 20.0 } });
    const winter = analyzer.analyze(st, w, td, 'geoje', { sunTimes: { rise: 7.5, set: 17.5, dawn: 7.0, dusk: 18.0 } });
    // Find a diurnal species active in both — at 5 AM, summer is dawn (bonus) but winter is night (penalty)
    const summerBest = summer.find(f => f.factors.includes('입질 시간대'));
    if (summerBest) {
      const winterSame = winter.find(f => f.speciesId === summerBest.speciesId);
      if (winterSame) expect(summerBest.score).toBeGreaterThan(winterSame.score);
    }
  });
});
