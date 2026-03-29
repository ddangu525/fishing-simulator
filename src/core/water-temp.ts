import { TerrainGrid } from './terrain';

const THERMOCLINE_DROP = 8;
const THERMOCLINE_THICKNESS = 10;
const BASE_MIX_DEPTH = 5;
const WIND_MIX_FACTOR = 0.3;
const REEF_DEPTH_THRESHOLD = -5;
const REEF_MODIFIER = -1.5;
const CHANNEL_MODIFIER = -0.5;
const SHALLOW_WARM_MODIFIER = 1.0;

export class WaterTempSystem {
  private seasonalSurface = 20;
  private mixLayerDepth = BASE_MIX_DEPTH;
  private terrainModifier: Float32Array;
  private gridWidth: number;
  private gridHeight: number;

  constructor(private monthlyTemp: number[], terrain: TerrainGrid) {
    this.gridWidth = terrain.width;
    this.gridHeight = terrain.height;
    this.terrainModifier = this.precomputeTerrainModifier(terrain);
  }

  setDate(date: Date): void {
    this.seasonalSurface = this.interpolateMonthly(date);
  }

  setWindSpeed(windSpeed: number): void {
    this.mixLayerDepth = BASE_MIX_DEPTH + windSpeed * WIND_MIX_FACTOR;
  }

  getTemp(gridX: number, gridZ: number, depthM: number): number {
    const surface = this.seasonalSurface;
    const depth = Math.abs(depthM);

    let temp: number;
    if (depth <= this.mixLayerDepth) {
      temp = surface;
    } else if (depth <= this.mixLayerDepth + THERMOCLINE_THICKNESS) {
      const t = (depth - this.mixLayerDepth) / THERMOCLINE_THICKNESS;
      temp = surface - THERMOCLINE_DROP * t;
    } else {
      temp = surface - THERMOCLINE_DROP;
    }

    const cx = Math.max(0, Math.min(this.gridWidth - 1, Math.floor(gridX)));
    const cz = Math.max(0, Math.min(this.gridHeight - 1, Math.floor(gridZ)));
    temp += this.terrainModifier[cz * this.gridWidth + cx];

    return temp;
  }

  getSurfaceTemp(): number {
    return this.seasonalSurface;
  }

  private interpolateMonthly(date: Date): number {
    const month = date.getMonth();
    const day = date.getDate();
    const daysInMonth = new Date(date.getFullYear(), month + 1, 0).getDate();
    const fraction = (day - 1) / daysInMonth;
    const curr = this.monthlyTemp[month];
    const next = this.monthlyTemp[(month + 1) % 12];
    const t = (1 - Math.cos(fraction * Math.PI)) / 2;
    return curr + (next - curr) * t;
  }

  private precomputeTerrainModifier(terrain: TerrainGrid): Float32Array {
    const w = terrain.width;
    const h = terrain.height;
    const mod = new Float32Array(w * h);
    const SAMPLE_RADIUS = 10;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const depth = terrain.getDepth(x, y);
        if (depth >= 0) continue;
        const idx = y * w + x;

        let surroundSum = 0;
        let surroundCount = 0;
        let shallowerCount = 0;

        for (let dy = -SAMPLE_RADIUS; dy <= SAMPLE_RADIUS; dy += 3) {
          for (let dx = -SAMPLE_RADIUS; dx <= SAMPLE_RADIUS; dx += 3) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            if (dx === 0 && dy === 0) continue;
            const nd = terrain.getDepth(nx, ny);
            if (nd >= 0) continue;
            surroundSum += nd;
            surroundCount++;
            if (nd > depth + 3) shallowerCount++;
          }
        }

        if (surroundCount === 0) continue;
        const avgSurround = surroundSum / surroundCount;

        if (depth > REEF_DEPTH_THRESHOLD && depth > avgSurround + 5) {
          mod[idx] = REEF_MODIFIER;
          continue;
        }
        if (depth < avgSurround - 3 && shallowerCount >= surroundCount * 0.4) {
          mod[idx] = CHANNEL_MODIFIER;
          continue;
        }
        if (depth > -5) {
          mod[idx] = SHALLOW_WARM_MODIFIER;
        }
      }
    }
    return mod;
  }
}
