import { describe, it, expect } from 'vitest';
import { StrategyAnalyzer } from '../src/core/strategy';
import { WeatherClass } from '../src/core/types';

describe('StrategyAnalyzer', () => {
  const analyzer = new StrategyAnalyzer();
  const baseTime = { timestamp: 0, year: 2026, month: 3, day: 21, hour: 14, minute: 0, lunarMonth: 3, lunarDay: 3, moonPhase: 0.1 };
  const baseWeather = { pressure: 1013, temperature: 22, windDirection: 0, windSpeed: 3, humidity: 0.5, weatherClass: WeatherClass.Clear, waveHeight: 0.3, surfaceTemp: 22, bottomTemp: 17 };
  const baseTidal = { waterLevel: 0.5, multtae: 3, isSari: false, isJogeum: false, direction: 'rising' as const, currentForce: { x: 0, y: 0 } };

  it('should return scores for in-season species', () => {
    const results = analyzer.analyze(baseTime, baseWeather, baseTidal, 'geoje');
    const bream = results.find(r => r.speciesId === 'black_bream');
    expect(bream).toBeDefined();
    expect(bream!.score).toBeGreaterThan(0);
  });

  it('should give 0 score for out-of-season species', () => {
    const results = analyzer.analyze(baseTime, baseWeather, baseTidal, 'geoje');
    const mackerel = results.find(r => r.speciesId === 'mackerel'); // only Sep-Nov
    expect(mackerel).toBeDefined();
    expect(mackerel!.score).toBe(0);
  });

  it('should penalize storm weather', () => {
    const stormWeather = { ...baseWeather, weatherClass: WeatherClass.Storm };
    const normal = analyzer.analyze(baseTime, baseWeather, baseTidal, 'geoje');
    const storm = analyzer.analyze(baseTime, stormWeather, baseTidal, 'geoje');
    const normalBream = normal.find(r => r.speciesId === 'black_bream')!;
    const stormBream = storm.find(r => r.speciesId === 'black_bream')!;
    expect(stormBream.score).toBeLessThan(normalBream.score);
  });

  it('should boost nocturnal species at night', () => {
    const nightTime = { ...baseTime, hour: 22 };
    const results = analyzer.analyze(nightTime, baseWeather, baseTidal, 'geoje');
    const rockfish = results.find(r => r.speciesId === 'rockfish'); // nocturnal
    expect(rockfish).toBeDefined();
    expect(rockfish!.factors).toContain('야간 활성');
  });

  it('should boost sari tide', () => {
    const sariTidal = { ...baseTidal, isSari: true };
    const normal = analyzer.analyze(baseTime, baseWeather, baseTidal, 'geoje');
    const sari = analyzer.analyze(baseTime, baseWeather, sariTidal, 'geoje');
    const normalBream = normal.find(r => r.speciesId === 'black_bream')!;
    const sariBream = sari.find(r => r.speciesId === 'black_bream')!;
    expect(sariBream.score).toBeGreaterThan(normalBream.score);
  });
});
