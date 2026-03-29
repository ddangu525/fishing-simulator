# Environment Realism Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 수온·조류·기압·일출일몰·해조류 계절성을 정밀화하여 낚시 예측 정확도를 실제 바다 수준으로 끌어올린다.

**Architecture:** 하이브리드 접근법 — 조류는 저해상도 그리드(50×25), 수온·기압은 해석적 함수. `EnvironmentQuery` facade가 모든 소비자(fish, strategy, ecology)에 통합 인터페이스 제공. 무거운 계산은 init 시 precompute, 런타임은 곱셈/보간만.

**Tech Stack:** TypeScript, Vitest, Three.js (파티클 시각화)

**Spec:** `docs/superpowers/specs/2026-03-29-environment-realism-design.md`

---

### Task 1: Location 데이터 확장 (월별 수온 테이블 + 밀물 방향)

**Files:**
- Modify: `src/data/locations.ts:181-200` (FishingLocation interface)
- Modify: `src/data/locations.ts:206+` (각 location 객체)
- Test: `tests/data/locations.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/data/locations.test.ts
import { describe, it, expect } from 'vitest';
import { getLocation, LOCATIONS } from '../../src/data/locations';

describe('FishingLocation monthly temps', () => {
  it('every location has 12 monthly surface temps', () => {
    for (const loc of LOCATIONS) {
      expect(loc.monthlyTemp).toHaveLength(12);
      for (const t of loc.monthlyTemp) {
        expect(t).toBeGreaterThanOrEqual(5);
        expect(t).toBeLessThanOrEqual(30);
      }
    }
  });

  it('every location has floodDirection in radians', () => {
    for (const loc of LOCATIONS) {
      expect(loc.floodDirection).toBeGreaterThanOrEqual(0);
      expect(loc.floodDirection).toBeLessThan(2 * Math.PI);
    }
  });

  it('getLocation returns location with new fields', () => {
    const geoje = getLocation('geoje')!;
    expect(geoje.monthlyTemp[7]).toBe(26); // August = 26°C
    expect(geoje.floodDirection).toBeCloseTo(Math.PI * 0.75, 1); // ~NW flood
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/data/locations.test.ts`
Expected: FAIL — `monthlyTemp` and `floodDirection` properties don't exist.

- [ ] **Step 3: Add fields to FishingLocation interface**

In `src/data/locations.ts`, add to the `FishingLocation` interface (around line 181-200):

```typescript
export interface FishingLocation {
  id: string;
  name: string;
  nameKo: string;
  description: string;
  lat: number;
  lng: number;
  surfaceTemp: number;
  bottomTemp: number;
  /** Monthly average surface water temperature (°C), index 0 = January */
  monthlyTemp: number[];
  /** Flood tide base direction (radians, 0=North, PI/2=East) */
  floodDirection: number;
  rockStartX: number;
  rockColor: number;
  envProps: EnvProp[];
  terrainFeatures?: TerrainFeature[];
  createTerrain: () => TerrainGrid;
}
```

- [ ] **Step 4: Add data to each location**

Add `monthlyTemp` and `floodDirection` to every location object. Data based on KHOA/해양수산부 월별 평균 수온:

```typescript
// 거제도
monthlyTemp: [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11],
floodDirection: Math.PI * 0.75, // NW — 남해 밀물은 대체로 해안 방향(북서)

// 제주도
monthlyTemp: [14, 13, 14, 16, 19, 22, 26, 28, 26, 22, 18, 15],
floodDirection: Math.PI * 0.5,  // N — 제주 남쪽 기준 해안 방향

// 통영
monthlyTemp: [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11],
floodDirection: Math.PI * 0.75,

// 포항
monthlyTemp: [8, 8, 10, 13, 17, 20, 24, 26, 23, 19, 14, 10],
floodDirection: Math.PI * 1.25, // SW — 동해는 해안이 서쪽

// 여수
monthlyTemp: [10, 10, 12, 15, 18, 22, 25, 27, 25, 21, 16, 12],
floodDirection: Math.PI * 0.75,

// 울릉도
monthlyTemp: [8, 7, 9, 12, 16, 20, 24, 26, 24, 19, 14, 10],
floodDirection: Math.PI * 1.25,
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/data/locations.test.ts`
Expected: PASS

- [ ] **Step 6: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass (existing tests unaffected — new fields are additive)

- [ ] **Step 7: Commit**

```bash
git add src/data/locations.ts tests/data/locations.test.ts
git commit -m "feat: add monthly water temp tables + flood direction to locations"
```

---

### Task 2: 수온 시스템 (`water-temp.ts`)

**Files:**
- Create: `src/core/water-temp.ts`
- Test: `tests/core/water-temp.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/core/water-temp.test.ts
import { describe, it, expect } from 'vitest';
import { WaterTempSystem } from '../../src/core/water-temp';
import { TerrainGrid } from '../../src/core/terrain';

// Helper: small terrain for testing
function makeTerrain(): TerrainGrid {
  const t = new TerrainGrid(100, 50);
  // Flat bottom at -15m
  for (let y = 0; y < 50; y++)
    for (let x = 0; x < 100; x++)
      t.setDepth(x, y, -15);
  // Shallow reef at (50, 25) — peak -3m
  for (let dy = -5; dy <= 5; dy++)
    for (let dx = -5; dx <= 5; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 5) t.setDepth(50 + dx, 25 + dy, -3 + (-15 + 3) * (d / 5));
    }
  return t;
}

const MONTHLY = [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11]; // geoje

describe('WaterTempSystem', () => {
  it('returns seasonal surface temp via cosine interpolation', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    // August 15 → between index 7 (26) and index 8 (24), about 25°C
    sys.setDate(new Date(2026, 7, 15)); // month index 7 = August
    sys.setWindSpeed(3);
    const temp = sys.getTemp(0, 0, 0); // surface
    expect(temp).toBeGreaterThan(24);
    expect(temp).toBeLessThan(27);
  });

  it('returns colder temp at depth (thermocline)', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setDate(new Date(2026, 7, 15));
    sys.setWindSpeed(3);
    const surface = sys.getTemp(0, 0, 0);
    const deep = sys.getTemp(0, 0, 20); // 20m deep
    expect(deep).toBeLessThan(surface - 5);
  });

  it('mix layer deepens with high wind', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setDate(new Date(2026, 7, 15));

    sys.setWindSpeed(3); // calm
    const calmAt8m = sys.getTemp(0, 0, 8);

    sys.setWindSpeed(20); // strong wind
    const windyAt8m = sys.getTemp(0, 0, 8);

    // Strong wind → deeper mix layer → warmer at 8m (still in mixed layer)
    expect(windyAt8m).toBeGreaterThan(calmAt8m);
  });

  it('terrain modifier cools water near shallow reef', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setDate(new Date(2026, 7, 15));
    sys.setWindSpeed(3);
    const nearReef = sys.getTemp(50, 25, 5); // near reef at (50,25)
    const openWater = sys.getTemp(0, 0, 5);  // open water
    expect(nearReef).toBeLessThan(openWater); // upwelling cools
  });

  it('winter is much colder than summer', () => {
    const sys = new WaterTempSystem(MONTHLY, makeTerrain());
    sys.setWindSpeed(3);

    sys.setDate(new Date(2026, 0, 15)); // January
    const winter = sys.getTemp(0, 0, 0);

    sys.setDate(new Date(2026, 7, 15)); // August
    const summer = sys.getTemp(0, 0, 0);

    expect(summer - winter).toBeGreaterThan(12);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/water-temp.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement WaterTempSystem**

```typescript
// src/core/water-temp.ts
import { TerrainGrid } from './terrain';

/**
 * WaterTempSystem — analytical water temperature model.
 *
 * Three layers:
 * 1. Seasonal surface temp (monthly table + cosine interpolation)
 * 2. Depth profile (mixed layer → thermocline → deep layer)
 * 3. Terrain modifier (upwelling near reefs, cold channels)
 *
 * Updated every 30s. Terrain modifier precomputed at init.
 */

const THERMOCLINE_DROP = 8; // °C drop through thermocline
const THERMOCLINE_THICKNESS = 10; // meters
const BASE_MIX_DEPTH = 5; // meters at 0 wind
const WIND_MIX_FACTOR = 0.3; // meters per m/s wind

// Terrain modifier detection thresholds
const REEF_DEPTH_THRESHOLD = -5; // shallower than this = reef candidate
const REEF_MODIFIER = -1.5; // °C cooling from upwelling
const CHANNEL_MODIFIER = -0.5; // °C cooling in channels
const SHALLOW_WARM_MODIFIER = 1.0; // °C warming on shallow rock

export class WaterTempSystem {
  private seasonalSurface = 20;
  private mixLayerDepth = BASE_MIX_DEPTH;
  private terrainModifier: Float32Array; // precomputed per grid cell
  private gridWidth: number;
  private gridHeight: number;

  constructor(
    private monthlyTemp: number[],
    terrain: TerrainGrid,
  ) {
    this.gridWidth = terrain.width;
    this.gridHeight = terrain.height;
    this.terrainModifier = this.precomputeTerrainModifier(terrain);
  }

  /** Call when date changes or every 30s. */
  setDate(date: Date): void {
    this.seasonalSurface = this.interpolateMonthly(date);
  }

  /** Call when wind speed updates (every 30s). */
  setWindSpeed(windSpeed: number): void {
    this.mixLayerDepth = BASE_MIX_DEPTH + windSpeed * WIND_MIX_FACTOR;
  }

  /** Get water temperature at grid position (x, z) and depth (meters, positive). */
  getTemp(gridX: number, gridZ: number, depthM: number): number {
    const surface = this.seasonalSurface;
    const depth = Math.abs(depthM);

    // Depth profile
    let temp: number;
    if (depth <= this.mixLayerDepth) {
      temp = surface; // mixed layer: uniform
    } else if (depth <= this.mixLayerDepth + THERMOCLINE_THICKNESS) {
      const t = (depth - this.mixLayerDepth) / THERMOCLINE_THICKNESS;
      temp = surface - THERMOCLINE_DROP * t; // linear through thermocline
    } else {
      temp = surface - THERMOCLINE_DROP; // deep layer: constant
    }

    // Terrain modifier
    const cx = Math.max(0, Math.min(this.gridWidth - 1, Math.floor(gridX)));
    const cz = Math.max(0, Math.min(this.gridHeight - 1, Math.floor(gridZ)));
    temp += this.terrainModifier[cz * this.gridWidth + cx];

    return temp;
  }

  /** Get current seasonal surface temperature (no depth/terrain). */
  getSurfaceTemp(): number {
    return this.seasonalSurface;
  }

  /** Cosine interpolation between monthly values. */
  private interpolateMonthly(date: Date): number {
    const month = date.getMonth(); // 0-11
    const day = date.getDate();
    const daysInMonth = new Date(date.getFullYear(), month + 1, 0).getDate();
    const fraction = (day - 1) / daysInMonth;

    const curr = this.monthlyTemp[month];
    const next = this.monthlyTemp[(month + 1) % 12];

    // Cosine interpolation for smooth transition
    const t = (1 - Math.cos(fraction * Math.PI)) / 2;
    return curr + (next - curr) * t;
  }

  /**
   * Precompute terrain temperature modifier for each grid cell.
   *
   * Detection rules:
   * - Shallow reef (depth > REEF_DEPTH_THRESHOLD, surrounded by deeper cells): upwelling cooling
   * - Channel (narrow deep area between shallow walls): cold water influx
   * - Shallow rock (depth > -5m, solid adjacent): solar warming
   */
  private precomputeTerrainModifier(terrain: TerrainGrid): Float32Array {
    const w = terrain.width;
    const h = terrain.height;
    const mod = new Float32Array(w * h); // default 0

    const SAMPLE_RADIUS = 10; // cells to check for context

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const depth = terrain.getDepth(x, y);
        if (depth >= 0) continue; // land/above water

        const idx = y * w + x;

        // Check surrounding average depth
        let surroundSum = 0;
        let surroundCount = 0;
        let shallowerCount = 0;

        for (let dy = -SAMPLE_RADIUS; dy <= SAMPLE_RADIUS; dy += 3) {
          for (let dx = -SAMPLE_RADIUS; dx <= SAMPLE_RADIUS; dx += 3) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            if (dx === 0 && dy === 0) continue;
            const nd = terrain.getDepth(nx, ny);
            if (nd >= 0) continue; // skip land
            surroundSum += nd;
            surroundCount++;
            if (nd > depth + 3) shallowerCount++;
          }
        }

        if (surroundCount === 0) continue;
        const avgSurround = surroundSum / surroundCount;

        // Reef detection: this cell is much shallower than surroundings
        if (depth > REEF_DEPTH_THRESHOLD && depth > avgSurround + 5) {
          mod[idx] = REEF_MODIFIER; // upwelling cooling
          continue;
        }

        // Channel detection: this cell is deeper than surroundings on both sides
        if (depth < avgSurround - 3 && shallowerCount >= surroundCount * 0.4) {
          mod[idx] = CHANNEL_MODIFIER;
          continue;
        }

        // Shallow warming: very shallow water absorbs more solar heat
        if (depth > -5) {
          mod[idx] = SHALLOW_WARM_MODIFIER;
        }
      }
    }

    return mod;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/water-temp.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/core/water-temp.ts tests/core/water-temp.test.ts
git commit -m "feat: water temperature system — seasonal, thermocline, terrain modifier"
```

---

### Task 3: 기압 시나리오 시스템 (`pressure.ts`)

**Files:**
- Create: `src/core/pressure.ts`
- Test: `tests/core/pressure.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/core/pressure.test.ts
import { describe, it, expect } from 'vitest';
import { PressureSystem } from '../../src/core/pressure';

describe('PressureSystem', () => {
  it('same seed produces same pressure at same time', () => {
    const a = new PressureSystem(12345);
    const b = new PressureSystem(12345);
    const t = 1000000; // arbitrary epoch seconds
    expect(a.getPressure(t)).toBe(b.getPressure(t));
  });

  it('different seeds produce different pressure', () => {
    const a = new PressureSystem(11111);
    const b = new PressureSystem(99999);
    const t = 1000000;
    expect(a.getPressure(t)).not.toBe(b.getPressure(t));
  });

  it('pressure stays within realistic range (940-1040 hPa)', () => {
    const sys = new PressureSystem(42);
    for (let day = 0; day < 30; day++) {
      const t = day * 86400;
      const p = sys.getPressure(t);
      expect(p).toBeGreaterThan(940);
      expect(p).toBeLessThan(1040);
    }
  });

  it('delta24h reflects 24-hour change', () => {
    const sys = new PressureSystem(42);
    const t = 5 * 86400; // day 5
    const { current, delta24h } = sys.getTrend(t);
    const yesterday = sys.getPressure(t - 86400);
    expect(delta24h).toBeCloseTo(current - yesterday, 1);
  });

  it('pressure changes smoothly (no jumps > 5 hPa per hour)', () => {
    const sys = new PressureSystem(42);
    for (let hour = 0; hour < 720; hour++) { // 30 days
      const t1 = hour * 3600;
      const t2 = (hour + 1) * 3600;
      const diff = Math.abs(sys.getPressure(t2) - sys.getPressure(t1));
      expect(diff).toBeLessThan(5);
    }
  });

  it('scenario transitions are smooth (cosine interpolation)', () => {
    const sys = new PressureSystem(42);
    // Check 10-second intervals around scenario boundaries
    for (let t = 0; t < 10 * 86400; t += 10) {
      const p1 = sys.getPressure(t);
      const p2 = sys.getPressure(t + 10);
      expect(Math.abs(p2 - p1)).toBeLessThan(1); // < 1 hPa per 10 seconds
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/pressure.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement PressureSystem**

```typescript
// src/core/pressure.ts

/**
 * PressureSystem — deterministic barometric pressure scenarios.
 *
 * Instead of random walk, generates 3-5 day pressure patterns from a seed.
 * Same seed + same time = same pressure (rehearsal reproducibility).
 *
 * Scenarios are chained with cosine interpolation for smooth transitions.
 */

interface PressureScenario {
  type: string;
  duration: number;      // seconds
  keyframes: number[];   // pressure values at evenly-spaced points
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

/** Simple seeded PRNG (mulberry32). */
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

  /** Build a chain of scenarios covering ~60 days. */
  private buildScenarioChain(seed: number): void {
    const rand = mulberry32(seed);
    let time = 0;

    // Generate enough scenarios to cover 60+ days
    while (time < 60 * 86400) {
      const idx = Math.floor(rand() * SCENARIO_TYPES.length);
      const template = SCENARIO_TYPES[idx];
      // Vary duration ±20%
      const durationVariance = 0.8 + rand() * 0.4;
      const duration = Math.round(template.duration * durationVariance);

      // Vary keyframe pressures ±3 hPa
      const keyframes = template.keyframes.map(kf =>
        kf + (rand() - 0.5) * 6,
      );

      // Smooth transition: ensure start matches previous end
      if (this.scenarios.length > 0) {
        const prev = this.scenarios[this.scenarios.length - 1];
        const prevEnd = prev.keyframes[prev.keyframes.length - 1];
        // Blend start toward previous end
        keyframes[0] = prevEnd + (keyframes[0] - prevEnd) * 0.3;
      }

      this.scenarios.push({
        start: time,
        end: time + duration,
        keyframes,
      });

      time += duration;
    }

    this.totalDuration = time;
  }

  /** Get pressure at a given epoch seconds. */
  getPressure(epochSec: number): number {
    // Wrap time within scenario chain
    const t = ((epochSec % this.totalDuration) + this.totalDuration) % this.totalDuration;

    // Find active scenario
    const scenario = this.findScenario(t);
    if (!scenario) return 1013; // fallback

    // Interpolate within scenario keyframes
    const localT = (t - scenario.start) / (scenario.end - scenario.start);
    return this.interpolateKeyframes(scenario.keyframes, localT);
  }

  /** Get current pressure and 24h trend. */
  getTrend(epochSec: number): { current: number; delta24h: number } {
    const current = this.getPressure(epochSec);
    const yesterday = this.getPressure(epochSec - 86400);
    return { current, delta24h: current - yesterday };
  }

  private findScenario(t: number): { start: number; end: number; keyframes: number[] } | null {
    // Binary search
    let lo = 0;
    let hi = this.scenarios.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const s = this.scenarios[mid];
      if (t < s.start) hi = mid - 1;
      else if (t >= s.end) lo = mid + 1;
      else return s;
    }
    return this.scenarios[this.scenarios.length - 1];
  }

  /** Cosine interpolation through keyframes. */
  private interpolateKeyframes(keyframes: number[], t: number): number {
    const n = keyframes.length - 1;
    const pos = t * n;
    const idx = Math.min(n - 1, Math.floor(pos));
    const frac = pos - idx;

    const a = keyframes[idx];
    const b = keyframes[idx + 1];

    // Cosine interpolation
    const smooth = (1 - Math.cos(frac * Math.PI)) / 2;
    return a + (b - a) * smooth;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/pressure.test.ts`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/core/pressure.ts tests/core/pressure.test.ts
git commit -m "feat: deterministic barometric pressure scenario system"
```

---

### Task 4: 조류 벡터장 (`current-field.ts`)

**Files:**
- Create: `src/core/current-field.ts`
- Test: `tests/core/current-field.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/core/current-field.test.ts
import { describe, it, expect } from 'vitest';
import { CurrentField } from '../../src/core/current-field';
import { TerrainGrid } from '../../src/core/terrain';

function makeTerrain(): TerrainGrid {
  const t = new TerrainGrid(100, 50);
  // Flat bottom at -15m
  for (let y = 0; y < 50; y++)
    for (let x = 0; x < 100; x++)
      t.setDepth(x, y, -15);
  // Narrow channel at y=25: walls at x=40-42 and x=48-50 are shallow (-3m)
  for (let x = 38; x <= 42; x++)
    for (let y = 22; y <= 28; y++) t.setDepth(x, y, -3);
  for (let x = 48; x <= 52; x++)
    for (let y = 22; y <= 28; y++) t.setDepth(x, y, -3);
  // Channel between them at x=43-47 stays -15m (default)
  return t;
}

const FLOOD_DIR = Math.PI; // south (flood goes toward south)

describe('CurrentField', () => {
  it('flood tide flows in floodDirection', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    // Positive tidal rate = flood
    field.update(0.01, 'rising');
    const v = field.getVector(25, 25); // open water
    // Direction should be roughly south (negative vz in grid coords)
    expect(v.vz).toBeLessThan(0);
  });

  it('ebb tide flows opposite to floodDirection', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    field.update(0.01, 'falling');
    const v = field.getVector(25, 25);
    expect(v.vz).toBeGreaterThan(0); // opposite of flood
  });

  it('slack tide (rate ≈ 0) produces near-zero flow', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    field.update(0.0001, 'rising'); // very small rate
    const v = field.getVector(25, 25);
    const mag = Math.sqrt(v.vx ** 2 + v.vz ** 2);
    expect(mag).toBeLessThan(0.01);
  });

  it('channel accelerates flow (venturi effect)', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    field.update(0.01, 'rising');
    const openWater = field.getVector(25, 25); // open
    const channel = field.getVector(45, 25);    // between walls
    const openMag = Math.sqrt(openWater.vx ** 2 + openWater.vz ** 2);
    const channelMag = Math.sqrt(channel.vx ** 2 + channel.vz ** 2);
    expect(channelMag).toBeGreaterThan(openMag);
  });

  it('maps terrain grid coords to internal grid for lookup', () => {
    const field = new CurrentField(makeTerrain(), FLOOD_DIR, 100, 50);
    // Should not throw for terrain-space coordinates
    expect(() => field.getVector(0, 0)).not.toThrow();
    expect(() => field.getVector(99, 49)).not.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/current-field.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement CurrentField**

```typescript
// src/core/current-field.ts
import { TerrainGrid } from './terrain';

/**
 * CurrentField — tidal current vector field with terrain effects.
 *
 * Low-resolution grid (matches terrain grid, sampled at lower rate).
 * Terrain coefficients precomputed at init for O(1) runtime update.
 *
 * Updated every 1 second:
 *   flow[x][z] = baseFlow * terrainCoeff[x][z]
 */

const COEFF_SAMPLE_RADIUS = 8; // cells to check for terrain context
const CHANNEL_BOOST = 1.8;     // venturi acceleration
const REEF_DAMPEN = 0.4;       // eddy deceleration behind reef
const BASE_CURRENT_SCALE = 10; // converts tidal rate to visual velocity

export class CurrentField {
  private vx: Float32Array;
  private vz: Float32Array;
  private terrainCoeff: Float32Array;
  private readonly gridW: number;
  private readonly gridH: number;
  private readonly floodDir: number;

  constructor(
    terrain: TerrainGrid,
    floodDirection: number,
    gridWidth: number,
    gridHeight: number,
  ) {
    this.gridW = gridWidth;
    this.gridH = gridHeight;
    this.floodDir = floodDirection;

    const size = gridWidth * gridHeight;
    this.vx = new Float32Array(size);
    this.vz = new Float32Array(size);
    this.terrainCoeff = this.precomputeTerrainCoeff(terrain);
  }

  /**
   * Update flow field. Call every ~1 second.
   * @param tidalRate - absolute rate of water level change (from getWaterLevelRate)
   * @param direction - 'rising' (flood) or 'falling' (ebb)
   */
  update(tidalRate: number, direction: 'rising' | 'falling'): void {
    const magnitude = Math.abs(tidalRate) * BASE_CURRENT_SCALE;
    const angle = direction === 'rising' ? this.floodDir : this.floodDir + Math.PI;
    const baseDx = Math.sin(angle) * magnitude;
    const baseDz = -Math.cos(angle) * magnitude;

    const size = this.gridW * this.gridH;
    for (let i = 0; i < size; i++) {
      const coeff = this.terrainCoeff[i];
      this.vx[i] = baseDx * coeff;
      this.vz[i] = baseDz * coeff;
    }
  }

  /** Get current vector at grid position. */
  getVector(gridX: number, gridZ: number): { vx: number; vz: number } {
    const cx = Math.max(0, Math.min(this.gridW - 1, Math.floor(gridX)));
    const cz = Math.max(0, Math.min(this.gridH - 1, Math.floor(gridZ)));
    const idx = cz * this.gridW + cx;
    return { vx: this.vx[idx], vz: this.vz[idx] };
  }

  /** Get raw velocity arrays for ecology advection. */
  getVelocityArrays(): { vx: Float32Array; vz: Float32Array } {
    return { vx: this.vx, vz: this.vz };
  }

  /**
   * Precompute terrain influence coefficient per grid cell.
   *
   * - Narrow channels (flanked by shallow walls): boost (venturi)
   * - Downstream of shallow reef: dampen (eddy)
   * - Open water: 1.0
   * - Land/solid: 0.0
   */
  private precomputeTerrainCoeff(terrain: TerrainGrid): Float32Array {
    const w = this.gridW;
    const h = this.gridH;
    const scaleX = terrain.width / w;
    const scaleZ = terrain.height / h;
    const coeff = new Float32Array(w * h).fill(1.0);

    for (let gz = 0; gz < h; gz++) {
      for (let gx = 0; gx < w; gx++) {
        const tx = Math.min(terrain.width - 1, Math.floor(gx * scaleX));
        const tz = Math.min(terrain.height - 1, Math.floor(gz * scaleZ));
        const depth = terrain.getDepth(tx, tz);

        if (depth >= 0) {
          coeff[gz * w + gx] = 0; // land
          continue;
        }

        // Sample surrounding depths
        let shallowerCount = 0;
        let deeperCount = 0;
        let sampleCount = 0;
        let hasUpstreamReef = false;

        for (let dz = -COEFF_SAMPLE_RADIUS; dz <= COEFF_SAMPLE_RADIUS; dz += 2) {
          for (let dx = -COEFF_SAMPLE_RADIUS; dx <= COEFF_SAMPLE_RADIUS; dx += 2) {
            if (dx === 0 && dz === 0) continue;
            const nx = tx + Math.round(dx * scaleX);
            const nz = tz + Math.round(dz * scaleZ);
            if (nx < 0 || nx >= terrain.width || nz < 0 || nz >= terrain.height) continue;
            const nd = terrain.getDepth(nx, nz);
            if (nd >= 0) { shallowerCount++; sampleCount++; continue; }
            if (nd > depth + 5) shallowerCount++;
            if (nd < depth - 3) deeperCount++;
            sampleCount++;

            // Check for upstream reef (shallow obstacle upstream of current cell)
            if (nd > -5 && dx < 0) hasUpstreamReef = true;
          }
        }

        if (sampleCount === 0) continue;

        // Channel: deep cell flanked by shallow walls on multiple sides
        if (shallowerCount > sampleCount * 0.5 && depth < -8) {
          coeff[gz * w + gx] = CHANNEL_BOOST;
          continue;
        }

        // Eddy behind reef
        if (hasUpstreamReef) {
          coeff[gz * w + gx] = REEF_DAMPEN;
          continue;
        }
      }
    }

    return coeff;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/current-field.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/core/current-field.ts tests/core/current-field.test.ts
git commit -m "feat: tidal current vector field with terrain venturi/eddy effects"
```

---

### Task 5: EnvironmentQuery facade (`environment.ts`)

**Files:**
- Create: `src/core/environment.ts`
- Test: `tests/core/environment.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/core/environment.test.ts
import { describe, it, expect } from 'vitest';
import { EnvironmentSystem } from '../../src/core/environment';
import { TerrainGrid } from '../../src/core/terrain';

function makeTerrain(): TerrainGrid {
  const t = new TerrainGrid(100, 50);
  for (let y = 0; y < 50; y++)
    for (let x = 0; x < 100; x++)
      t.setDepth(x, y, -15);
  return t;
}

const MONTHLY = [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11];

describe('EnvironmentSystem', () => {
  it('provides water temperature through facade', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.onDateChange(new Date(2026, 7, 15));
    env.onWeatherUpdate(3, 1015);
    const temp = env.getWaterTemp(25, 25, 5);
    expect(temp).toBeGreaterThan(15);
    expect(temp).toBeLessThan(30);
  });

  it('provides current vector through facade', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.updateCurrentField(0.01, 'rising');
    const v = env.getCurrentVector(25, 25);
    expect(v).toHaveProperty('vx');
    expect(v).toHaveProperty('vz');
  });

  it('provides pressure trend through facade', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    const trend = env.getPressureTrend(1000000);
    expect(trend).toHaveProperty('current');
    expect(trend).toHaveProperty('delta24h');
    expect(trend.current).toBeGreaterThan(940);
    expect(trend.current).toBeLessThan(1040);
  });

  it('provides sun times through facade', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.onDateChange(new Date(2026, 6, 15)); // July
    const sun = env.getSunTimes();
    expect(sun.rise).toBeGreaterThan(4);
    expect(sun.rise).toBeLessThan(8);
    expect(sun.set).toBeGreaterThan(18);
    expect(sun.set).toBeLessThan(21);
  });

  it('provides seaweed temperature multiplier', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.onDateChange(new Date(2026, 7, 15)); // August ~26°C
    env.onWeatherUpdate(3, 1015);
    const summerMult = env.getSeaweedTempMultiplier();
    expect(summerMult).toBeGreaterThan(0);
    expect(summerMult).toBeLessThanOrEqual(1);

    env.onDateChange(new Date(2026, 3, 15)); // April ~14°C
    env.onWeatherUpdate(3, 1015);
    const springMult = env.getSeaweedTempMultiplier();
    expect(springMult).toBeGreaterThan(summerMult); // spring is closer to optimal
  });

  it('getVelocityArrays returns typed arrays', () => {
    const env = new EnvironmentSystem(MONTHLY, makeTerrain(), Math.PI, 34.88, 128.62, 100, 50);
    env.updateCurrentField(0.01, 'rising');
    const { vx, vz } = env.getVelocityArrays();
    expect(vx).toBeInstanceOf(Float32Array);
    expect(vz).toBeInstanceOf(Float32Array);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/environment.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement EnvironmentSystem**

```typescript
// src/core/environment.ts
import { WaterTempSystem } from './water-temp';
import { CurrentField } from './current-field';
import { PressureSystem } from './pressure';
import { getSunTimes } from './astronomy';
import { TerrainGrid } from './terrain';

/**
 * EnvironmentSystem — unified facade for all environmental queries.
 *
 * Consumers (fish.ts, strategy.ts, ecology.ts) use this interface
 * without knowing whether data comes from grids or analytical functions.
 *
 * Update schedule (managed by simulation.ts):
 * - Every frame: nothing (facade is read-only)
 * - Every 1s: updateCurrentField()
 * - Every 30s: onWeatherUpdate()
 * - On date change: onDateChange()
 */

/** Seaweed growth rate multiplier based on water temperature. */
function seaweedTempMultiplier(surfaceTemp: number): number {
  if (surfaceTemp < 5) return 0.1;
  if (surfaceTemp < 10) return 0.3;
  if (surfaceTemp < 15) return 0.7;
  if (surfaceTemp < 22) return 1.0;
  if (surfaceTemp < 26) return 0.6;
  return 0.2; // > 26°C — bleaching stress
}

export class EnvironmentSystem {
  private waterTemp: WaterTempSystem;
  private currentField: CurrentField;
  private pressure: PressureSystem;
  private lat: number;
  private lng: number;
  private cachedSunTimes: { rise: number; set: number; dawn: number; dusk: number };
  private cachedSeaweedMult = 1.0;

  constructor(
    monthlyTemp: number[],
    terrain: TerrainGrid,
    floodDirection: number,
    lat: number,
    lng: number,
    gridWidth: number,
    gridHeight: number,
  ) {
    this.waterTemp = new WaterTempSystem(monthlyTemp, terrain);
    this.currentField = new CurrentField(terrain, floodDirection, gridWidth, gridHeight);
    // Use day-of-year seed for pressure reproducibility
    this.pressure = new PressureSystem(Math.floor(Date.now() / 86400000));
    this.lat = lat;
    this.lng = lng;
    this.cachedSunTimes = { rise: 6, set: 18, dawn: 5.5, dusk: 18.5 };
  }

  // ── Date change (call when date changes) ──

  onDateChange(date: Date): void {
    this.waterTemp.setDate(date);

    // Update sun times
    const sun = getSunTimes(date, this.lat, this.lng);
    this.cachedSunTimes = {
      rise: sun.rise,
      set: sun.set,
      dawn: sun.rise - 0.5, // civil twilight ~30 min before sunrise
      dusk: sun.set + 0.5,
    };

    // Update pressure seed to match date
    const daysSinceEpoch = Math.floor(date.getTime() / 86400000);
    this.pressure = new PressureSystem(daysSinceEpoch);

    // Update seaweed multiplier
    this.cachedSeaweedMult = seaweedTempMultiplier(this.waterTemp.getSurfaceTemp());
  }

  // ── Weather update (call every 30s) ──

  onWeatherUpdate(windSpeed: number, _pressure: number): void {
    this.waterTemp.setWindSpeed(windSpeed);
    this.cachedSeaweedMult = seaweedTempMultiplier(this.waterTemp.getSurfaceTemp());
  }

  // ── Current field update (call every 1s) ──

  updateCurrentField(tidalRate: number, direction: 'rising' | 'falling'): void {
    this.currentField.update(tidalRate, direction);
  }

  // ── Query interface ──

  getWaterTemp(gridX: number, gridZ: number, depthM: number): number {
    return this.waterTemp.getTemp(gridX, gridZ, depthM);
  }

  getSurfaceTemp(): number {
    return this.waterTemp.getSurfaceTemp();
  }

  getCurrentVector(gridX: number, gridZ: number): { vx: number; vz: number } {
    return this.currentField.getVector(gridX, gridZ);
  }

  getVelocityArrays(): { vx: Float32Array; vz: Float32Array } {
    return this.currentField.getVelocityArrays();
  }

  getPressureTrend(epochSec: number): { current: number; delta24h: number } {
    return this.pressure.getTrend(epochSec);
  }

  getSunTimes(): { rise: number; set: number; dawn: number; dusk: number } {
    return this.cachedSunTimes;
  }

  getSeaweedTempMultiplier(): number {
    return this.cachedSeaweedMult;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/environment.test.ts`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/core/environment.ts tests/core/environment.test.ts
git commit -m "feat: EnvironmentQuery facade — unified env data interface"
```

---

### Task 6: Weather 연결 — 기압 랜덤워크 제거

**Files:**
- Modify: `src/core/weather.ts`
- Test: `tests/core/weather.test.ts` (기존 테스트 수정)

- [ ] **Step 1: Write the failing test for new behavior**

```typescript
// tests/core/weather-pressure.test.ts
import { describe, it, expect } from 'vitest';
import { WeatherSystem } from '../../src/core/weather';

describe('WeatherSystem pressure integration', () => {
  it('setPressure overrides internal pressure', () => {
    const ws = new WeatherSystem();
    ws.setPressure(998);
    const state = ws.getState();
    expect(state.pressure).toBe(998);
  });

  it('update does not change pressure when externally managed', () => {
    const ws = new WeatherSystem();
    ws.setPressure(1020);
    ws.update(100); // 100 seconds
    const state = ws.getState();
    // Pressure should still be driven by external setPressure
    // (wind/humidity react to pressure, but pressure itself is set externally)
    expect(state.pressure).toBe(1020);
  });

  it('wind and humidity still react to set pressure', () => {
    const ws = new WeatherSystem();
    ws.setPressure(960); // very low
    ws.update(1000); // let humidity/wind converge
    const state = ws.getState();
    expect(state.humidity).toBeGreaterThan(0.7); // low pressure → high humidity
    expect(state.windSpeed).toBeGreaterThan(5);  // low pressure → high wind
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/weather-pressure.test.ts`
Expected: FAIL — `setPressure` not found.

- [ ] **Step 3: Modify WeatherSystem**

In `src/core/weather.ts`, add `externalPressure` mode. Replace the random-walk pressure update with external pressure injection:

Add field and method:
```typescript
private externalPressure: number | null = null;

/** Set pressure externally (from PressureSystem). Disables internal random walk. */
setPressure(p: number): void {
  this.externalPressure = p;
  this.pressure = p;
}
```

In `update()`, replace the pressure random-walk block (lines 52-60) with:
```typescript
// Pressure: external source (PressureSystem) or random walk fallback
if (this.externalPressure !== null) {
  this.pressure = this.externalPressure;
} else {
  // Original random walk (legacy fallback)
  const meanPressure = 1013;
  const reversionRate = 0.0001;
  const noiseAmplitude = 0.002;
  const pressureNoise = (Math.random() - 0.5) * 2 * noiseAmplitude * dt;
  const reversion = reversionRate * (meanPressure - this.pressure) * dt;
  this.pressure += reversion + pressureNoise;
  this.pressure = Math.max(900, Math.min(1100, this.pressure));
}
```

Wind and humidity calculation stays the same — they derive from `this.pressure`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/weather-pressure.test.ts`
Expected: PASS

- [ ] **Step 5: Run full test suite**

Run: `npx vitest run`
Expected: All existing weather tests still pass (random walk is fallback).

- [ ] **Step 6: Commit**

```bash
git add src/core/weather.ts tests/core/weather-pressure.test.ts
git commit -m "feat: weather accepts external pressure from PressureSystem"
```

---

### Task 7: Strategy 정밀화 — 수심별 수온 + 기압 트렌드 + 실제 일출/일몰

**Files:**
- Modify: `src/core/strategy.ts`
- Test: `tests/core/strategy-realism.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/core/strategy-realism.test.ts
import { describe, it, expect } from 'vitest';
import { StrategyAnalyzer } from '../../src/core/strategy';
import type { SimTime, WeatherState, TidalInfo } from '../../src/core/types';
import { WeatherClass } from '../../src/core/types';

function makeSimTime(month: number, hour: number): SimTime {
  return {
    timestamp: Date.now(), year: 2026, month, day: 15,
    hour, minute: 0, lunarMonth: 3, lunarDay: 8, moonPhase: 0.25,
  };
}

function makeWeather(overrides: Partial<WeatherState> = {}): WeatherState {
  return {
    pressure: 1013, temperature: 22, windDirection: 0, windSpeed: 3,
    humidity: 0.5, weatherClass: WeatherClass.Clear, waveHeight: 0.5,
    surfaceTemp: 22, bottomTemp: 17, ...overrides,
  };
}

function makeTidal(overrides: Partial<TidalInfo> = {}): TidalInfo {
  return {
    waterLevel: 0.5, multtae: 5, isSari: false, isJogeum: false,
    direction: 'rising', currentForce: { x: 0.01, y: 0.01 }, ...overrides,
  };
}

describe('StrategyAnalyzer realism', () => {
  const analyzer = new StrategyAnalyzer();

  it('pressureDrop bonus increases score', () => {
    const simTime = makeSimTime(8, 10);
    const tidal = makeTidal();
    const stable = analyzer.analyze(simTime, makeWeather(), tidal, 'geoje',
      { pressureDelta24h: 0 });
    const dropping = analyzer.analyze(simTime, makeWeather(), tidal, 'geoje',
      { pressureDelta24h: -5 });
    // Find same species in both
    const stableMax = Math.max(...stable.map(f => f.score));
    const dropMax = Math.max(...dropping.map(f => f.score));
    expect(dropMax).toBeGreaterThan(stableMax);
  });

  it('pressureRise penalty decreases score', () => {
    const simTime = makeSimTime(8, 10);
    const tidal = makeTidal();
    const stable = analyzer.analyze(simTime, makeWeather(), tidal, 'geoje',
      { pressureDelta24h: 0 });
    const rising = analyzer.analyze(simTime, makeWeather(), tidal, 'geoje',
      { pressureDelta24h: 5 });
    const stableMax = Math.max(...stable.map(f => f.score));
    const riseMax = Math.max(...rising.map(f => f.score));
    expect(riseMax).toBeLessThan(stableMax);
  });

  it('uses custom sunTimes for dawn/dusk window', () => {
    const simTime = makeSimTime(7, 5); // 5 AM — summer dawn
    const tidal = makeTidal();
    const weather = makeWeather();
    // Summer sun rises ~5:20 → 5 AM is dawn
    const summer = analyzer.analyze(simTime, weather, tidal, 'geoje',
      { sunTimes: { rise: 5.3, set: 19.5, dawn: 4.8, dusk: 20.0 } });
    // Winter sun rises ~7:30 → 5 AM is still night
    const winter = analyzer.analyze(simTime, weather, tidal, 'geoje',
      { sunTimes: { rise: 7.5, set: 17.5, dawn: 7.0, dusk: 18.0 } });

    // Find a diurnal species and compare
    const summerDiurnal = summer.find(f => f.score > 0 && f.factors.includes('입질 시간대'));
    const winterDiurnal = winter.find(f => f.speciesId === summerDiurnal?.speciesId);
    // In summer, 5 AM is dawn (bonus), in winter it's night (penalty for diurnal)
    if (summerDiurnal && winterDiurnal) {
      expect(summerDiurnal.score).toBeGreaterThan(winterDiurnal.score);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/strategy-realism.test.ts`
Expected: FAIL — `analyze` doesn't accept env options parameter.

- [ ] **Step 3: Modify StrategyAnalyzer**

In `src/core/strategy.ts`, add optional `envOptions` parameter to `analyze()`:

```typescript
/** Optional environment data for realism. */
export interface StrategyEnvOptions {
  /** 24h pressure change in hPa (negative = dropping). */
  pressureDelta24h?: number;
  /** Real sunrise/sunset times. */
  sunTimes?: { rise: number; set: number; dawn: number; dusk: number };
}
```

Modify `analyze()` signature:
```typescript
analyze(
  simTime: SimTime,
  weather: WeatherState,
  tidal: TidalInfo,
  _locationId: string,
  env?: StrategyEnvOptions,
): FishForecast[] {
```

Replace time-of-day section (lines 74-90) with:
```typescript
// 3. Time of day (시간대) — use real sun times if available
const sunRise = env?.sunTimes?.rise ?? 6;
const sunSet = env?.sunTimes?.set ?? 20;
const dawnStart = env?.sunTimes?.dawn ?? (sunRise - 1);
const duskEnd = env?.sunTimes?.dusk ?? (sunSet + 1);
const isDaytime = hour >= sunRise && hour < sunSet;
const isDawnDusk = (hour >= dawnStart && hour < sunRise + 0.5) ||
                   (hour >= sunSet - 1 && hour < duskEnd);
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
```

Add pressure trend scoring after weather penalty section (after line ~113):
```typescript
// 7. Pressure trend (기압 트렌드)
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/strategy-realism.test.ts`
Expected: PASS

- [ ] **Step 5: Run full test suite to verify backward compatibility**

Run: `npx vitest run`
Expected: All tests pass. Existing `analyze()` calls without `env` parameter still work (defaults to old behavior).

- [ ] **Step 6: Commit**

```bash
git add src/core/strategy.ts tests/core/strategy-realism.test.ts
git commit -m "feat: strategy uses pressure trend + real sun times for scoring"
```

---

### Task 8: Ecology 계절성 — 수온 연동 해조류 성장률

**Files:**
- Modify: `src/core/ecology.ts`
- Test: `tests/core/ecology-seasonal.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/core/ecology-seasonal.test.ts
import { describe, it, expect } from 'vitest';
import { EcologySystem } from '../../src/core/ecology';
import { TerrainGrid } from '../../src/core/terrain';
import { CellType } from '../../src/core/types';

function makeSeaweedTerrain(): TerrainGrid {
  const t = new TerrainGrid(50, 25);
  for (let y = 0; y < 25; y++)
    for (let x = 0; x < 50; x++) {
      t.setDepth(x, y, -10);
      // Make some solid cells for seaweed growth
      if (x > 40) t.setCellType(x, y, CellType.Solid);
    }
  return t;
}

describe('EcologySystem seasonal growth', () => {
  it('setSeaweedTempMultiplier affects growth rate', () => {
    const vx = new Float32Array(50 * 25);
    const vy = new Float32Array(50 * 25);

    // System A: optimal temp (multiplier 1.0)
    const ecoA = new EcologySystem(makeSeaweedTerrain(), 50, 25);
    ecoA.setSeaweedTempMultiplier(1.0);

    // System B: cold winter (multiplier 0.3)
    const ecoB = new EcologySystem(makeSeaweedTerrain(), 50, 25);
    ecoB.setSeaweedTempMultiplier(0.3);

    // Run both for same duration
    for (let i = 0; i < 100; i++) {
      ecoA.update(1, 20, vx, vy);
      ecoB.update(1, 20, vx, vy);
    }

    // Check seaweed at a solid cell (x=41, y=12)
    const densityA = ecoA.getSeaweedDensity(41, 12);
    const densityB = ecoB.getSeaweedDensity(41, 12);
    expect(densityA).toBeGreaterThan(densityB);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/ecology-seasonal.test.ts`
Expected: FAIL — `setSeaweedTempMultiplier` does not exist.

- [ ] **Step 3: Modify EcologySystem**

In `src/core/ecology.ts`, add:

Field (after line 18):
```typescript
private seaweedTempMult = 1.0;
```

Public method:
```typescript
/** Set seaweed growth rate multiplier based on water temperature. */
setSeaweedTempMultiplier(mult: number): void {
  this.seaweedTempMult = Math.max(0, Math.min(1, mult));
}
```

In `updateSeaweed()` method (line 84), change:
```typescript
const ds = SEAWEED_R * s * (1 - s / SEAWEED_K) * dt;
```
to:
```typescript
const ds = SEAWEED_R * this.seaweedTempMult * s * (1 - s / SEAWEED_K) * dt;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/ecology-seasonal.test.ts`
Expected: PASS

- [ ] **Step 5: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass. Default multiplier is 1.0, so existing behavior unchanged.

- [ ] **Step 6: Commit**

```bash
git add src/core/ecology.ts tests/core/ecology-seasonal.test.ts
git commit -m "feat: ecology seaweed growth modulated by water temperature"
```

---

### Task 9: Simulation 통합 — EnvironmentSystem 오케스트레이션

**Files:**
- Modify: `src/core/simulation.ts`
- Test: `tests/core/simulation-env.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/core/simulation-env.test.ts
import { describe, it, expect } from 'vitest';
import { Simulation } from '../../src/core/simulation';

describe('Simulation environment integration', () => {
  it('exposes EnvironmentSystem', () => {
    const sim = new Simulation(new Date(2026, 7, 15));
    const env = sim.getEnvironment();
    expect(env).toBeDefined();
  });

  it('environment provides seasonal water temp', () => {
    const sim = new Simulation(new Date(2026, 7, 15)); // August
    const env = sim.getEnvironment();
    const temp = env.getWaterTemp(500, 250, 0); // surface, center
    expect(temp).toBeGreaterThan(20); // August at Geoje ~24-26°C
    expect(temp).toBeLessThan(30);
  });

  it('environment provides pressure trend', () => {
    const sim = new Simulation(new Date(2026, 7, 15));
    const env = sim.getEnvironment();
    const epochSec = new Date(2026, 7, 15).getTime() / 1000;
    const trend = env.getPressureTrend(epochSec);
    expect(trend.current).toBeGreaterThan(940);
    expect(trend.current).toBeLessThan(1040);
  });

  it('environment provides sun times', () => {
    const sim = new Simulation(new Date(2026, 7, 15)); // summer
    const env = sim.getEnvironment();
    const sun = env.getSunTimes();
    expect(sun.rise).toBeLessThan(6.5); // summer sunrise early
    expect(sun.set).toBeGreaterThan(19); // summer sunset late
  });

  it('tick updates weather pressure from environment', () => {
    const sim = new Simulation(new Date(2026, 7, 15));
    // After ticking, weather pressure should come from PressureSystem (not random walk)
    for (let i = 0; i < 100; i++) sim.tick(100);
    const weather = sim.getWeather();
    expect(weather.pressure).toBeGreaterThan(940);
    expect(weather.pressure).toBeLessThan(1040);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/simulation-env.test.ts`
Expected: FAIL — `getEnvironment()` not found.

- [ ] **Step 3: Modify Simulation to create and update EnvironmentSystem**

In `src/core/simulation.ts`:

Add import:
```typescript
import { EnvironmentSystem } from './environment';
```

Add field:
```typescript
private environment: EnvironmentSystem;
```

In constructor (after ecology init, around line 68), add:
```typescript
// CurrentField uses plankton grid resolution (250×125) to match ecology advection arrays.
// Fish lookups go through getVector() which maps terrain coords → internal grid.
this.environment = new EnvironmentSystem(
  this.location.monthlyTemp,
  this.terrain,
  this.location.floodDirection,
  this.location.lat,
  this.location.lng,
  PLANKTON_GRID_WIDTH,
  PLANKTON_GRID_HEIGHT,
);
this.environment.onDateChange(startDate);
```

In `tick()` method, add environment updates:
```typescript
tick(dtMs: number): void {
  if (this.paused) return;

  this.currentTime += dtMs * this.speed;
  const simTime = createSimTime(this.currentTime);
  const dtSec = (dtMs * this.speed) / 1000;

  // Track accumulated time for scheduled updates
  this.envAccum1s = (this.envAccum1s ?? 0) + dtSec;
  this.envAccum30s = (this.envAccum30s ?? 0) + dtSec;

  // Detect date change
  const currentDay = new Date(this.currentTime).getDate();
  if (currentDay !== this.lastDay) {
    this.lastDay = currentDay;
    this.environment.onDateChange(new Date(this.currentTime));
    // Update ecology seaweed multiplier
    this.ecologySystem.setSeaweedTempMultiplier(
      this.environment.getSeaweedTempMultiplier(),
    );
  }

  // 1-second update: current field
  const tSec = this.currentTime / 1000;
  if (this.envAccum1s >= 1) {
    this.envAccum1s = 0;
    const rate = this.tidalSystem.getWaterLevelRate(tSec);
    const dir = this.tidalSystem.getTideDirection(tSec);
    this.environment.updateCurrentField(Math.abs(rate), dir);

    // Current field velocity arrays match plankton grid size (250×125),
    // which ecology.advectPlankton() expects directly.
    const { vx, vz } = this.environment.getVelocityArrays();
    this.velocityX = vx;
    this.velocityY = vz;
  }

  // 30-second update: weather pressure + water temp
  if (this.envAccum30s >= 30) {
    this.envAccum30s = 0;
    const trend = this.environment.getPressureTrend(tSec);
    this.weatherSystem.setPressure(trend.current);
    this.environment.onWeatherUpdate(
      this.weatherSystem.getState().windSpeed,
      trend.current,
    );
  }

  // Update weather (wind/humidity react to pressure)
  this.weatherSystem.update(dtSec);

  // Tidal info
  const waterLevel = this.tidalSystem.getWaterLevel(tSec);
  const currentForce = this.tidalSystem.getCurrentForce(tSec);

  // Update ecology
  const weatherState = this.weatherSystem.getState();
  this.ecologySystem.update(dtSec, weatherState.surfaceTemp, this.velocityX, this.velocityY);

  // Update agents
  this.agentSystem.update(
    dtSec, weatherState.surfaceTemp, simTime.hour,
    this.velocityX, this.velocityY,
    this.ecologySystem.getPlanktonGrid(),
    weatherState.weatherClass,
    (x: number, y: number) => this.ecologySystem.getSeaweedDensity(x, y),
    PLANKTON_GRID_WIDTH, PLANKTON_GRID_HEIGHT,
  );

  void waterLevel;
  void currentForce;
}
```

Add fields for tracking:
```typescript
private envAccum1s = 0;
private envAccum30s = 0;
private lastDay = -1;
```

Add public accessor:
```typescript
getEnvironment(): EnvironmentSystem {
  return this.environment;
}
```

Update `setLocation()` to rebuild environment:
```typescript
setLocation(locationId: string, tidalProvider?: TidalProvider): void {
  const loc = getLocation(locationId);
  if (!loc) return;
  this.location = loc;
  this.terrain = loc.createTerrain();
  this.tidalSystem = tidalProvider ?? new HarmonicTidalSystem(locationId);
  this.ecologySystem = new EcologySystem(this.terrain, PLANKTON_GRID_WIDTH, PLANKTON_GRID_HEIGHT);
  this.weatherSystem = new WeatherSystem({
    pressure: 1015, temperature: loc.surfaceTemp,
    windSpeed: 3, surfaceTemp: loc.surfaceTemp, bottomTemp: loc.bottomTemp,
  });
  this.environment = new EnvironmentSystem(
    loc.monthlyTemp, this.terrain, loc.floodDirection,
    loc.lat, loc.lng, PLANKTON_GRID_WIDTH, PLANKTON_GRID_HEIGHT,
  );
  this.environment.onDateChange(new Date(this.currentTime));
  const d = new Date(this.currentTime);
  this.spawnForMonth(d.getMonth() + 1);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/core/simulation-env.test.ts`
Expected: PASS

- [ ] **Step 5: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 6: Commit**

```bash
git add src/core/simulation.ts tests/core/simulation-env.test.ts
git commit -m "feat: simulation orchestrates EnvironmentSystem — pressure, temp, currents"
```

---

### Task 10: main.ts 연결 — strategy에 env 데이터 전달

**Files:**
- Modify: `src/main.ts`

- [ ] **Step 1: Modify strategy.analyze() calls in main.ts**

In the game loop where `strategy.analyze()` is called (around the `legendFrameCounter` block), pass environment options:

```typescript
// Compute strategy forecasts — pass environment data
const env = simulation.getEnvironment();
const epochSec = simTime.timestamp / 1000;
const pressureTrend = env.getPressureTrend(epochSec);
const sunTimes = env.getSunTimes();

strategyForecasts = strategy.analyze(simTime, weather, tidal, simulation.getLocation().id, {
  pressureDelta24h: pressureTrend.delta24h,
  sunTimes,
});
```

- [ ] **Step 2: Update current-particles to use environment vector field**

In the game loop where `currentParticles.update()` is called, replace:
```typescript
currentParticles.update(dtSec, tidal.currentForce, tidal.waterLevel);
```
with:
```typescript
// Use environment current vector at center of view for particle direction
const centerVec = simulation.getEnvironment().getCurrentVector(500, 250);
const envForce = { x: centerVec.vx, y: centerVec.vz };
currentParticles.update(dtSec, envForce, tidal.waterLevel);
```

- [ ] **Step 3: Update HUD to show pressure trend**

In `hudOverlay.update()` call, add pressure trend info. In the HUD overlay update, append pressure trend to the weather display:

Find where weather info is displayed in HUD and add after pressure:
```typescript
// In hudOverlay — add pressure trend arrow
const env = simulation.getEnvironment();
const epochSec = simTime.timestamp / 1000;
const trend = env.getPressureTrend(epochSec);
```

The HUD overlay's existing `update()` already receives weather state which has `pressure`. We'll add the trend indicator by extending the call or adding a separate HUD line. Since HUD modification is rendering-only, add a small update after the main hudOverlay.update():

```typescript
// Show pressure trend indicator
hudOverlay.updatePressureTrend(trend.delta24h);
```

- [ ] **Step 4: Add updatePressureTrend to hud-overlay.ts**

Add a method to `hud-overlay.ts` that shows ↑/↓/→ arrow next to pressure:

```typescript
updatePressureTrend(delta24h: number): void {
  const arrow = delta24h < -3 ? '↓' : delta24h > 3 ? '↑' : '→';
  const color = delta24h < -3 ? '#4CAF50' : delta24h > 3 ? '#F44336' : '#888';
  // Find pressure element and append trend
  const pressureEl = this.container.querySelector('.pressure-trend');
  if (pressureEl) {
    pressureEl.textContent = `${arrow} ${delta24h > 0 ? '+' : ''}${delta24h.toFixed(1)}hPa/24h`;
    (pressureEl as HTMLElement).style.color = color;
  }
}
```

Note: The exact HUD DOM structure should be checked and matched. This step may need adjustment based on actual HUD markup.

- [ ] **Step 5: Build to verify no compile errors**

Run: `npm run build`
Expected: BUILD SUCCESS

- [ ] **Step 6: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 7: Commit**

```bash
git add src/main.ts src/render3d/hud-overlay.ts
git commit -m "feat: wire environment data to strategy, particles, and HUD"
```

---

### Task 11: Integration test — 전체 시스템 연동 검증

**Files:**
- Test: `tests/core/environment-integration.test.ts`

- [ ] **Step 1: Write integration test**

```typescript
// tests/core/environment-integration.test.ts
import { describe, it, expect } from 'vitest';
import { Simulation } from '../../src/core/simulation';

describe('Environment realism integration', () => {
  it('summer Geoje has warm surface, cold deep water', () => {
    const sim = new Simulation(new Date(2026, 7, 15), 'geoje');
    const env = sim.getEnvironment();
    const surface = env.getWaterTemp(500, 250, 0);
    const deep = env.getWaterTemp(500, 250, 20);
    expect(surface).toBeGreaterThan(23);
    expect(deep).toBeLessThan(surface - 5);
  });

  it('winter Geoje has cold water everywhere', () => {
    const sim = new Simulation(new Date(2026, 0, 15), 'geoje');
    const env = sim.getEnvironment();
    const surface = env.getWaterTemp(500, 250, 0);
    expect(surface).toBeLessThan(12);
  });

  it('Pohang (east coast) has different temp from Geoje', () => {
    const simGeoje = new Simulation(new Date(2026, 7, 15), 'geoje');
    const simPohang = new Simulation(new Date(2026, 7, 15), 'pohang');
    const geojeTemp = simGeoje.getEnvironment().getWaterTemp(500, 250, 0);
    const pohangTemp = simPohang.getEnvironment().getWaterTemp(500, 250, 0);
    // Both warm in summer but slightly different
    expect(geojeTemp).not.toBe(pohangTemp);
  });

  it('ticking simulation updates current field from tidal data', () => {
    const sim = new Simulation(new Date(2026, 7, 15), 'geoje');
    // Tick enough to trigger 1-second update
    for (let i = 0; i < 20; i++) sim.tick(100); // 2 seconds
    const env = sim.getEnvironment();
    const v = env.getCurrentVector(500, 250);
    const mag = Math.sqrt(v.vx ** 2 + v.vz ** 2);
    // Should have non-zero current (tidal system is active)
    expect(mag).toBeGreaterThan(0);
  });

  it('pressure is deterministic for same date', () => {
    const simA = new Simulation(new Date(2026, 7, 15), 'geoje');
    const simB = new Simulation(new Date(2026, 7, 15), 'geoje');
    const epochSec = new Date(2026, 7, 15).getTime() / 1000;
    const trendA = simA.getEnvironment().getPressureTrend(epochSec);
    const trendB = simB.getEnvironment().getPressureTrend(epochSec);
    expect(trendA.current).toBe(trendB.current);
  });

  it('sun times vary by season', () => {
    const summer = new Simulation(new Date(2026, 6, 15), 'geoje');
    const winter = new Simulation(new Date(2026, 11, 15), 'geoje');
    const summerSun = summer.getEnvironment().getSunTimes();
    const winterSun = winter.getEnvironment().getSunTimes();
    // Summer sunrise earlier than winter
    expect(summerSun.rise).toBeLessThan(winterSun.rise);
    // Summer sunset later than winter
    expect(summerSun.set).toBeGreaterThan(winterSun.set);
  });

  it('strategy scoring reflects environmental realism', () => {
    // This test verifies the full chain: environment → strategy
    const sim = new Simulation(new Date(2026, 7, 15), 'geoje');
    for (let i = 0; i < 20; i++) sim.tick(100);

    const simTime = sim.getTime();
    const weather = sim.getWeather();
    const tidal = sim.getTidalInfo();
    const env = sim.getEnvironment();
    const epochSec = simTime.timestamp / 1000;
    const trend = env.getPressureTrend(epochSec);
    const sunTimes = env.getSunTimes();

    // StrategyAnalyzer imported at top of file
    const { StrategyAnalyzer } = await import('../../src/core/strategy');
    const analyzer = new StrategyAnalyzer();
    // NOTE: If static import is preferred, move to top-level import.
    const forecasts = analyzer.analyze(simTime, weather, tidal, 'geoje', {
      pressureDelta24h: trend.delta24h,
      sunTimes,
    });

    expect(forecasts.length).toBeGreaterThan(0);
    // At least some species should have non-zero scores in August
    const active = forecasts.filter(f => f.score > 0);
    expect(active.length).toBeGreaterThan(5);
  });
});
```

- [ ] **Step 2: Run integration test**

Run: `npx vitest run tests/core/environment-integration.test.ts`
Expected: PASS (7 tests)

- [ ] **Step 3: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass.

- [ ] **Step 4: Commit**

```bash
git add tests/core/environment-integration.test.ts
git commit -m "test: environment realism integration tests"
```

---

### Task 12: Build 검증 + 최종 정리

**Files:**
- No new files

- [ ] **Step 1: Run production build**

Run: `npm run build`
Expected: BUILD SUCCESS with no errors.

- [ ] **Step 2: Run full test suite one final time**

Run: `npx vitest run`
Expected: All tests pass. Count should be ~99 (existing) + ~30 (new) ≈ 129 tests.

- [ ] **Step 3: Verify no regressions in existing features**

Run: `npx vitest run tests/fishing.test.ts tests/strategy.test.ts tests/core/simulation.test.ts`
Expected: All existing tests pass unchanged.

- [ ] **Step 4: Commit final build verification**

If any build fixes were needed:
```bash
git add -A
git commit -m "fix: build verification and final cleanup"
```
