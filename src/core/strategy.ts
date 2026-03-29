import { SPECIES } from '../data/fish-species';
import type { SimTime, WeatherState, TidalInfo } from './types';
import { WeatherClass } from './types';
import type { TidalProvider } from './tidal';
import { createSimTime } from './lunar';

export interface FishForecast {
  speciesId: string;
  nameKo: string;
  score: number;       // 0-100
  factors: string[];   // human-readable reasons
  category: string;    // 'fish' | 'invertebrate'
}

/** 24-hour forecast for a single species. */
export interface HourlyForecast {
  speciesId: string;
  nameKo: string;
  category: string;
  peakHour: number;
  peakScore: number;
  scores: { hour: number; score: number; factors: string[] }[];
}

/** Full 24-hour forecast result. */
export interface Forecast24h {
  forecasts: HourlyForecast[];
  bestHour: number;
  bestSpecies: string;
  bestScore: number;
}

export interface StrategyEnvOptions {
  pressureDelta24h?: number;
  sunTimes?: { rise: number; set: number; dawn: number; dusk: number };
}

export class StrategyAnalyzer {
  analyze(
    simTime: SimTime,
    weather: WeatherState,
    tidal: TidalInfo,
    _locationId: string,
    env?: StrategyEnvOptions,
  ): FishForecast[] {
    const results: FishForecast[] = [];
    const month = simTime.month;
    const hour = simTime.hour + simTime.minute / 60;

    for (const sp of SPECIES) {
      if (!sp.mobile) continue; // skip barnacles/mussels

      let score = 0;
      const factors: string[] = [];

      // 1. Season check (필수)
      if (!sp.seasonMonths.includes(month)) {
        results.push({ speciesId: sp.id, nameKo: sp.nameKo, score: 0, factors: ['시즌 외'], category: sp.category });
        continue;
      }
      score += 30;
      factors.push('시즌 적합');

      // 2. Temperature (수온)
      const temp = weather.surfaceTemp;
      if (temp >= sp.tempMin && temp <= sp.tempMax) {
        const center = (sp.tempMin + sp.tempMax) / 2;
        const range = (sp.tempMax - sp.tempMin) / 2;
        const tempFit = 1 - Math.abs(temp - center) / range;
        score += Math.round(tempFit * 20);
        factors.push('적정 수온');
      } else if (temp >= sp.tempMin - 3 && temp <= sp.tempMax + 3) {
        score += 5;
        factors.push('경계 수온');
      } else {
        score -= 20;
        factors.push('부적합 수온');
      }

      // 3. Time of day (시간대)
      const sunRise = env?.sunTimes?.rise ?? 6;
      const sunSet = env?.sunTimes?.set ?? 20;
      const sunDawn = env?.sunTimes?.dawn ?? 5;
      const sunDusk = env?.sunTimes?.dusk ?? 21;
      const isDaytime = hour >= sunRise && hour < sunSet;
      const isDawnDusk = (hour >= sunDawn && hour < sunRise + 1) || (hour >= sunSet - 3 && hour < sunDusk);
      if (sp.nocturnal && !isDaytime) {
        score += 20;
        factors.push('야간 활성');
      } else if (!sp.nocturnal && isDaytime) {
        score += 10;
        if (isDawnDusk) {
          score += 10;
          factors.push('입질 시간대');
        } else {
          factors.push('주간 활성');
        }
      } else {
        score -= 10;
      }

      // 4. Tidal conditions (조류)
      if (tidal.isSari) {
        score += 15;
        factors.push('사리 조류');
      } else if (tidal.isJogeum) {
        score -= 5;
      }
      // Tide transition (물때 변환기)
      if (tidal.multtae >= 1 && tidal.multtae <= 3) {
        score += 8;
        factors.push('물때 변환기');
      }

      // 5. Weather penalty
      if (weather.weatherClass === WeatherClass.Storm || weather.weatherClass === WeatherClass.Typhoon) {
        score -= 30;
        factors.push('악천후');
      } else if (weather.weatherClass === WeatherClass.Rainy) {
        score -= 5;
      } else if (weather.weatherClass === WeatherClass.Clear) {
        score += 5;
      }

      // 6. Pressure trend scoring
      if (env?.pressureDelta24h !== undefined) {
        const delta = env.pressureDelta24h;
        if (delta < -8) {
          score += 5;
          factors.push('기압 급락');
        } else if (delta < -3) {
          score += 15;
          factors.push('기압 하강 (입질 활성)');
        } else if (delta > 3) {
          score -= 10;
          factors.push('기압 상승 (저활성)');
        }
      }

      // 7. Moon phase bonus (보름/그믐 전후)
      const moonDist = Math.min(simTime.moonPhase, 1 - simTime.moonPhase);
      if (moonDist < 0.1) {
        score += 8; // near new/full moon
        factors.push('달 영향');
      }

      score = Math.max(0, Math.min(100, score));
      results.push({ speciesId: sp.id, nameKo: sp.nameKo, score, factors, category: sp.category });
    }

    return results.sort((a, b) => b.score - a.score);
  }

  /**
   * 24-hour forecast: run analyze() for each hour, aggregate per-species peaks.
   * 23 species x 24 hours = 552 calls — pure arithmetic, <10ms.
   */
  analyze24h(
    baseTime: SimTime,
    weather: WeatherState,
    tidalProvider: TidalProvider,
    locationId: string,
  ): Forecast24h {
    const baseDate = new Date(baseTime.timestamp);
    baseDate.setHours(0, 0, 0, 0);
    const baseMs = baseDate.getTime();

    // species id → hourly scores
    const speciesMap = new Map<string, { hour: number; score: number; factors: string[] }[]>();

    for (let h = 0; h < 24; h++) {
      const ms = baseMs + h * 3600_000;
      const simTime = createSimTime(ms);
      const tSec = ms / 1000;

      const tidal: TidalInfo = {
        waterLevel: tidalProvider.getWaterLevel(tSec),
        direction: tidalProvider.getTideDirection(tSec),
        currentForce: tidalProvider.getCurrentForce(tSec),
        multtae: tidalProvider.getMulttae(simTime.lunarDay),
        isSari: tidalProvider.isSari(tidalProvider.getMulttae(simTime.lunarDay)),
        isJogeum: tidalProvider.isJogeum(tidalProvider.getMulttae(simTime.lunarDay)),
      };

      const hourForecasts = this.analyze(simTime, weather, tidal, locationId);
      for (const f of hourForecasts) {
        if (!speciesMap.has(f.speciesId)) speciesMap.set(f.speciesId, []);
        speciesMap.get(f.speciesId)!.push({ hour: h, score: f.score, factors: f.factors });
      }
    }

    // Build per-species summaries
    const forecasts: HourlyForecast[] = [];
    let bestHour = 0, bestSpecies = '', bestScore = 0;

    for (const [speciesId, scores] of speciesMap) {
      const peak = scores.reduce((a, b) => a.score >= b.score ? a : b);
      const sp = SPECIES.find(s => s.id === speciesId);
      if (!sp) continue;

      forecasts.push({
        speciesId,
        nameKo: sp.nameKo,
        category: sp.category,
        peakHour: peak.hour,
        peakScore: peak.score,
        scores,
      });

      if (peak.score > bestScore) {
        bestScore = peak.score;
        bestSpecies = sp.nameKo;
        bestHour = peak.hour;
      }
    }

    forecasts.sort((a, b) => b.peakScore - a.peakScore);

    return { forecasts, bestHour, bestSpecies, bestScore };
  }
}
