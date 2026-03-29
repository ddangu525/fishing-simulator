interface PressureScenario {
  type: string;
  duration: number;
  keyframes: number[];
}

const SCENARIO_TYPES: PressureScenario[] = [
  { type: 'HIGH_STABLE',    duration: 3 * 86400, keyframes: [1018, 1020, 1019, 1018] },
  { type: 'LOW_PASSING',    duration: 4 * 86400, keyframes: [1015, 1005, 998, 1005, 1012] },
  { type: 'FRONT_STALLED',  duration: 5 * 86400, keyframes: [1008, 1006, 1010, 1007, 1009] },
  { type: 'GRADUAL_DROP',   duration: 3 * 86400, keyframes: [1016, 1012, 1008] },
  { type: 'RAPID_RECOVERY', duration: 2 * 86400, keyframes: [1000, 1008, 1015] },
  { type: 'MILD_HIGH',      duration: 3 * 86400, keyframes: [1014, 1017, 1015] },
  { type: 'DEEP_LOW',       duration: 4 * 86400, keyframes: [1010, 998, 990, 1000, 1008] },
];

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PressureSystem {
  private scenarios: { start: number; end: number; keyframes: number[] }[] = [];
  private totalDuration = 0;

  constructor(seed: number) {
    this.buildScenarioChain(seed);
  }

  private buildScenarioChain(seed: number): void {
    const rand = mulberry32(seed);
    let time = 0;
    while (time < 60 * 86400) {
      const idx = Math.floor(rand() * SCENARIO_TYPES.length);
      const template = SCENARIO_TYPES[idx];
      const durationVariance = 0.8 + rand() * 0.4;
      const duration = Math.round(template.duration * durationVariance);
      const keyframes = template.keyframes.map(kf => kf + (rand() - 0.5) * 6);

      if (this.scenarios.length > 0) {
        // Pin the first keyframe of each new scenario to the last keyframe of
        // the previous one, guaranteeing C0-continuity at every boundary.
        // Cosine interpolation then ensures smoothness within each scenario.
        const prev = this.scenarios[this.scenarios.length - 1];
        keyframes[0] = prev.keyframes[prev.keyframes.length - 1];
      }

      this.scenarios.push({ start: time, end: time + duration, keyframes });
      time += duration;
    }
    this.totalDuration = time;

    // Also pin the wrap-around boundary (last → first) for circular continuity.
    if (this.scenarios.length > 1) {
      const last = this.scenarios[this.scenarios.length - 1];
      const first = this.scenarios[0];
      first.keyframes[0] = last.keyframes[last.keyframes.length - 1];
    }
  }

  getPressure(epochSec: number): number {
    const t = ((epochSec % this.totalDuration) + this.totalDuration) % this.totalDuration;
    const scenario = this.findScenario(t);
    if (!scenario) return 1013;
    const localT = (t - scenario.start) / (scenario.end - scenario.start);
    return this.interpolateKeyframes(scenario.keyframes, localT);
  }

  getTrend(epochSec: number): { current: number; delta24h: number } {
    const current = this.getPressure(epochSec);
    const yesterday = this.getPressure(epochSec - 86400);
    return { current, delta24h: current - yesterday };
  }

  private findScenario(t: number) {
    let lo = 0, hi = this.scenarios.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const s = this.scenarios[mid];
      if (t < s.start) hi = mid - 1;
      else if (t >= s.end) lo = mid + 1;
      else return s;
    }
    return this.scenarios[this.scenarios.length - 1];
  }

  private interpolateKeyframes(keyframes: number[], t: number): number {
    const n = keyframes.length - 1;
    const pos = t * n;
    const idx = Math.min(n - 1, Math.floor(pos));
    const frac = pos - idx;
    const a = keyframes[idx];
    const b = keyframes[idx + 1];
    const smooth = (1 - Math.cos(frac * Math.PI)) / 2;
    return a + (b - a) * smooth;
  }
}
