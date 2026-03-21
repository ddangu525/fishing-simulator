import type { CaughtFish } from './fishing';

export interface SessionStatsData {
  startTime: number;
  castCount: number;
  biteCount: number;
  catchCount: number;
  escapeCount: number;
  biggestFish: CaughtFish | null;
  totalWeight: number;
  catches: CaughtFish[];
}

export class SessionStats {
  private data: SessionStatsData = {
    startTime: Date.now(),
    castCount: 0,
    biteCount: 0,
    catchCount: 0,
    escapeCount: 0,
    biggestFish: null,
    totalWeight: 0,
    catches: [],
  };

  recordCast(): void { this.data.castCount++; }
  recordBite(): void { this.data.biteCount++; }
  recordEscape(): void { this.data.escapeCount++; }

  recordCatch(fish: CaughtFish): void {
    this.data.catchCount++;
    this.data.totalWeight = +(this.data.totalWeight + fish.weight).toFixed(2);
    this.data.catches.push(fish);
    if (!this.data.biggestFish || fish.weight > this.data.biggestFish.weight) {
      this.data.biggestFish = fish;
    }
  }

  getData(): SessionStatsData { return this.data; }

  getHitRate(): number {
    return this.data.castCount > 0
      ? Math.round((this.data.catchCount / this.data.castCount) * 100)
      : 0;
  }

  reset(): void {
    this.data = {
      startTime: Date.now(),
      castCount: 0, biteCount: 0, catchCount: 0, escapeCount: 0,
      biggestFish: null, totalWeight: 0, catches: [],
    };
  }
}
