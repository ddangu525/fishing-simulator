import type { CaughtFish } from './fishing';

const STORAGE_KEY = 'fishing-sim-catches';

export class CatchLog {
  private catches: CaughtFish[] = [];

  constructor() { this.load(); }

  add(fish: CaughtFish): void {
    this.catches.push(fish);
    this.save();
  }

  getAll(): CaughtFish[] { return [...this.catches]; }

  getBySpecies(speciesId: string): CaughtFish[] {
    return this.catches.filter(c => c.speciesId === speciesId);
  }

  getCaughtSpeciesIds(): Set<string> {
    return new Set(this.catches.map(c => c.speciesId));
  }

  getBiggestBySpecies(speciesId: string): CaughtFish | null {
    const bySpecies = this.getBySpecies(speciesId);
    if (bySpecies.length === 0) return null;
    return bySpecies.reduce((max, c) => c.weight > max.weight ? c : max);
  }

  getStats(): { totalCaught: number; speciesCount: number; biggestFish: CaughtFish | null; totalWeight: number } {
    const speciesSet = this.getCaughtSpeciesIds();
    const biggest = this.catches.length > 0
      ? this.catches.reduce((max, c) => c.weight > max.weight ? c : max)
      : null;
    return {
      totalCaught: this.catches.length,
      speciesCount: speciesSet.size,
      biggestFish: biggest,
      totalWeight: +(this.catches.reduce((sum, c) => sum + c.weight, 0)).toFixed(2),
    };
  }

  private save(): void {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.catches)); } catch {}
  }
  private load(): void {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) this.catches = JSON.parse(data);
    } catch {}
  }
}
