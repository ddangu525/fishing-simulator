import { SPECIES } from '../data/fish-species';
import type { SimTime, WeatherState, TidalInfo } from './types';
import { WeatherClass } from './types';

export interface FishForecast {
  speciesId: string;
  nameKo: string;
  score: number;       // 0-100
  factors: string[];   // human-readable reasons
  category: string;    // 'fish' | 'invertebrate'
}

export class StrategyAnalyzer {
  analyze(
    simTime: SimTime,
    weather: WeatherState,
    tidal: TidalInfo,
    _locationId: string,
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
      const isDaytime = hour >= 6 && hour < 20;
      const isDawnDusk = (hour >= 5 && hour < 7) || (hour >= 17 && hour < 20);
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

      // 6. Moon phase bonus (보름/그믐 전후)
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
}
