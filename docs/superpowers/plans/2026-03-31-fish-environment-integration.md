# Fish Environment Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 물고기 개체가 수온/조류/기압에 실시간 반응하고 에너지 시스템으로 행동이 조절되는 환경 연동.

**Architecture:** 기존 fish.ts의 update 루프 위에 4개 독립 모디파이어 레이어(수온/조류/기압/에너지)를 추가. 각 모디파이어는 독립 테스트 가능하며, 최종 속도에 곱셈 적용. simulation.ts에서 환경 데이터를 AgentSystem에 전달.

**Tech Stack:** TypeScript, Vitest

**Spec:** `docs/superpowers/specs/2026-03-31-fish-environment-integration-design.md`

---

## File Structure

| File | Responsibility |
|------|---------------|
| `src/core/fish-environment.ts` (CREATE) | 4개 환경 모디파이어 순수 함수 — tempScale, currentResponse, pressureScale, energyUpdate |
| `src/core/fish.ts` (MODIFY) | AgentSystem.update에서 모디파이어 호출, 시그니처 확장 |
| `src/core/fishing.ts` (MODIFY) | checkForBite에 energy/temp 보정 추가 |
| `src/core/simulation.ts` (MODIFY) | AgentSystem에 pressureDelta, getWaterTempFn 전달 |
| `tests/core/fish-environment.test.ts` (CREATE) | 모디파이어 단위 테스트 |
| `tests/core/fish-env-integration.test.ts` (CREATE) | AgentSystem + 환경 통합 테스트 |

---

### Task 1: Temperature Modifier — Pure Functions

**Files:**
- Create: `src/core/fish-environment.ts`
- Test: `tests/core/fish-environment.test.ts`

- [ ] **Step 1: Write failing tests for computeTempScale**

```typescript
// tests/core/fish-environment.test.ts
import { describe, it, expect } from 'vitest';
import { computeTempScale, computeTempDepthSteering } from '../../src/core/fish-environment';

describe('computeTempScale', () => {
  it('returns 1.0 when temperature is within comfort range', () => {
    // black_bream: tempMin=15, tempMax=23
    expect(computeTempScale(20, 15, 23)).toBe(1.0);
  });

  it('returns 0.6 when temperature is in marginal range (±3°C)', () => {
    expect(computeTempScale(25, 15, 23)).toBe(0.6); // 2°C above max
    expect(computeTempScale(13, 15, 23)).toBe(0.6); // 2°C below min
  });

  it('returns 0.3 when temperature is in stress range (>±3°C)', () => {
    expect(computeTempScale(28, 15, 23)).toBe(0.3); // 5°C above max
    expect(computeTempScale(10, 15, 23)).toBe(0.3); // 5°C below min
  });

  it('returns 1.0 at exact boundary', () => {
    expect(computeTempScale(15, 15, 23)).toBe(1.0);
    expect(computeTempScale(23, 15, 23)).toBe(1.0);
  });
});

describe('computeTempDepthSteering', () => {
  it('returns 0 when current temp is within comfort range', () => {
    // All three temps comfortable → no steering
    const steering = computeTempDepthSteering(20, 19, 21, 15, 23);
    expect(steering).toBe(0);
  });

  it('steers upward (positive) when warmer water above is more comfortable', () => {
    // Current: 25 (too warm at depth), above: 20 (comfortable), below: 27 (worse)
    const steering = computeTempDepthSteering(25, 20, 27, 15, 23);
    expect(steering).toBeGreaterThan(0);
  });

  it('steers downward (negative) when cooler water below is more comfortable', () => {
    // Current: 12 (too cold near surface), above: 10 (worse), below: 16 (comfortable)
    const steering = computeTempDepthSteering(12, 10, 16, 15, 23);
    expect(steering).toBeLessThan(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/core/fish-environment.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement computeTempScale and computeTempDepthSteering**

```typescript
// src/core/fish-environment.ts

/** Temperature comfort scale: 1.0 = comfortable, 0.6 = marginal, 0.3 = stress */
export function computeTempScale(waterTemp: number, tempMin: number, tempMax: number): number {
  if (waterTemp >= tempMin && waterTemp <= tempMax) return 1.0;
  const distFromRange = waterTemp < tempMin ? tempMin - waterTemp : waterTemp - tempMax;
  if (distFromRange <= 3) return 0.6;
  return 0.3;
}

/**
 * Compute vertical steering based on temperature preference.
 * Returns vertical velocity adjustment: positive = up (shallower), negative = down (deeper).
 * @param tempCurrent - water temp at current depth
 * @param tempAbove - water temp 2m shallower
 * @param tempBelow - water temp 2m deeper
 * @param tempMin - species min preferred temp
 * @param tempMax - species max preferred temp
 */
export function computeTempDepthSteering(
  tempCurrent: number,
  tempAbove: number,
  tempBelow: number,
  tempMin: number,
  tempMax: number,
): number {
  const midPreferred = (tempMin + tempMax) / 2;
  const distCurrent = Math.abs(tempCurrent - midPreferred);
  const distAbove = Math.abs(tempAbove - midPreferred);
  const distBelow = Math.abs(tempBelow - midPreferred);

  // Already at best position
  if (distCurrent <= distAbove && distCurrent <= distBelow) return 0;

  const STEERING_STRENGTH = 0.5;
  if (distAbove < distBelow) return STEERING_STRENGTH;   // go shallower
  return -STEERING_STRENGTH;                              // go deeper
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/fish-environment.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/fish-environment.ts tests/core/fish-environment.test.ts
git commit -m "feat: temperature modifier pure functions — computeTempScale + computeTempDepthSteering"
```

---

### Task 2: Current Modifier — Pure Functions

**Files:**
- Modify: `src/core/fish-environment.ts`
- Modify: `tests/core/fish-environment.test.ts`

- [ ] **Step 1: Write failing tests for current response**

Append to `tests/core/fish-environment.test.ts`:

```typescript
import { computeCurrentResponse } from '../../src/core/fish-environment';

describe('computeCurrentResponse', () => {
  it('weak fish (speed<=4) flee from strong current', () => {
    // Current flowing right (vx=0.5), fish speed 3
    const result = computeCurrentResponse(0.5, 0, 3, 0, 0);
    // Should steer away from current (negative x direction)
    expect(result.steerX).toBeLessThan(0);
    expect(result.driftScale).toBe(1.5);
  });

  it('weak fish accept mild current', () => {
    const result = computeCurrentResponse(0.1, 0, 3, 0, 0);
    // Mild current (mag < 0.3) — no flee steering
    expect(result.steerX).toBe(0);
    expect(result.driftScale).toBe(1.5);
  });

  it('medium fish (speed 5-6) use default drift', () => {
    const result = computeCurrentResponse(0.5, 0, 5, 1, 0);
    expect(result.steerX).toBe(0);
    expect(result.driftScale).toBe(1.0);
  });

  it('fast fish (speed>=7) get speed bonus when moving with current', () => {
    // Current right (vx=0.5), fish velocity right (velX=1)
    const result = computeCurrentResponse(0.5, 0, 8, 1, 0);
    expect(result.speedBonus).toBeGreaterThan(1.0);
    expect(result.driftScale).toBe(0.7);
  });

  it('fast fish get no bonus when moving against current', () => {
    // Current right (vx=0.5), fish velocity left (velX=-1)
    const result = computeCurrentResponse(0.5, 0, 8, -1, 0);
    expect(result.speedBonus).toBe(1.0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/core/fish-environment.test.ts`
Expected: FAIL — computeCurrentResponse not found

- [ ] **Step 3: Implement computeCurrentResponse**

Append to `src/core/fish-environment.ts`:

```typescript
export interface CurrentResponse {
  steerX: number;   // additional steering X
  steerY: number;   // additional steering Y
  driftScale: number; // multiplier for current drift (replaces fixed 0.5)
  speedBonus: number; // velocity multiplier for fast fish riding current
}

/**
 * Compute fish response to tidal current based on species speed.
 * @param cvx - current velocity X at fish position
 * @param cvy - current velocity Y at fish position
 * @param speed - species speed (1-10)
 * @param velX - fish current velocity X
 * @param velY - fish current velocity Y
 */
export function computeCurrentResponse(
  cvx: number,
  cvy: number,
  speed: number,
  velX: number,
  velY: number,
): CurrentResponse {
  const magnitude = Math.sqrt(cvx * cvx + cvy * cvy);
  const result: CurrentResponse = { steerX: 0, steerY: 0, driftScale: 1.0, speedBonus: 1.0 };

  if (speed <= 4) {
    // Weak fish: drift more, flee from strong current
    result.driftScale = 1.5;
    if (magnitude > 0.3) {
      const FLEE_STRENGTH = 0.3;
      const normX = cvx / (magnitude + 1e-6);
      const normY = cvy / (magnitude + 1e-6);
      result.steerX = -normX * FLEE_STRENGTH;
      result.steerY = -normY * FLEE_STRENGTH;
    }
  } else if (speed >= 7) {
    // Fast fish: resist drift, speed bonus when riding current
    result.driftScale = 0.7;
    const dot = velX * cvx + velY * cvy;
    if (dot > 0 && magnitude > 0.1) {
      result.speedBonus = 1.3;
    }
  }
  // Medium (5-6): driftScale=1.0, no special behavior

  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/fish-environment.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/fish-environment.ts tests/core/fish-environment.test.ts
git commit -m "feat: current modifier — speed-based current response (flee/ride/drift)"
```

---

### Task 3: Pressure Modifier — Pure Functions

**Files:**
- Modify: `src/core/fish-environment.ts`
- Modify: `tests/core/fish-environment.test.ts`

- [ ] **Step 1: Write failing tests for pressure modifiers**

Append to `tests/core/fish-environment.test.ts`:

```typescript
import { computePressureScale, computePressureDepthOffset } from '../../src/core/fish-environment';

describe('computePressureScale', () => {
  it('returns 1.5 for pressure crash (delta < -8)', () => {
    expect(computePressureScale(-10)).toBe(1.5);
  });

  it('returns 1.3 for pressure drop (delta < -3)', () => {
    expect(computePressureScale(-5)).toBe(1.3);
  });

  it('returns 1.0 for stable pressure (-3 to +3)', () => {
    expect(computePressureScale(0)).toBe(1.0);
    expect(computePressureScale(2)).toBe(1.0);
    expect(computePressureScale(-2)).toBe(1.0);
  });

  it('returns 0.6 for pressure rise (delta > +3)', () => {
    expect(computePressureScale(5)).toBe(0.6);
  });
});

describe('computePressureDepthOffset', () => {
  it('returns +2 for crash', () => {
    expect(computePressureDepthOffset(-10)).toBe(2);
  });

  it('returns +1 for drop', () => {
    expect(computePressureDepthOffset(-5)).toBe(1);
  });

  it('returns 0 for stable', () => {
    expect(computePressureDepthOffset(0)).toBe(0);
  });

  it('returns -2 for rise', () => {
    expect(computePressureDepthOffset(5)).toBe(-2);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/core/fish-environment.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement pressure modifiers**

Append to `src/core/fish-environment.ts`:

```typescript
/** Activity scale based on 24h pressure delta (hPa). */
export function computePressureScale(delta24h: number): number {
  if (delta24h < -8) return 1.5;
  if (delta24h < -3) return 1.3;
  if (delta24h > 3) return 0.6;
  return 1.0;
}

/** Depth offset (meters) based on pressure delta. Positive = shallower. */
export function computePressureDepthOffset(delta24h: number): number {
  if (delta24h < -8) return 2;
  if (delta24h < -3) return 1;
  if (delta24h > 3) return -2;
  return 0;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/fish-environment.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/fish-environment.ts tests/core/fish-environment.test.ts
git commit -m "feat: pressure modifier — activity scale + depth offset from 24h delta"
```

---

### Task 4: Energy System — Pure Functions

**Files:**
- Modify: `src/core/fish-environment.ts`
- Modify: `tests/core/fish-environment.test.ts`

- [ ] **Step 1: Write failing tests for energy system**

Append to `tests/core/fish-environment.test.ts`:

```typescript
import { updateEnergy, computeEnergyScale } from '../../src/core/fish-environment';

describe('updateEnergy', () => {
  it('drains base metabolism', () => {
    const result = updateEnergy(0.7, 1.0, { isAgainstCurrent: false, isTempStress: false, isHunting: false, isFeeding: false, isResting: false });
    expect(result).toBeCloseTo(0.7 - 0.001, 5); // BASE_DRAIN = 0.001/s, dt=1
  });

  it('drains extra when swimming against current', () => {
    const result = updateEnergy(0.7, 1.0, { isAgainstCurrent: true, isTempStress: false, isHunting: false, isFeeding: false, isResting: false });
    expect(result).toBeCloseTo(0.7 - 0.001 - 0.003, 5);
  });

  it('drains extra during temperature stress', () => {
    const result = updateEnergy(0.7, 1.0, { isAgainstCurrent: false, isTempStress: true, isHunting: false, isFeeding: false, isResting: false });
    expect(result).toBeCloseTo(0.7 - 0.001 - 0.002, 5);
  });

  it('drains extra when hunting', () => {
    const result = updateEnergy(0.7, 1.0, { isAgainstCurrent: false, isTempStress: false, isHunting: true, isFeeding: false, isResting: false });
    expect(result).toBeCloseTo(0.7 - 0.001 - 0.002, 5);
  });

  it('recovers when feeding', () => {
    const result = updateEnergy(0.5, 1.0, { isAgainstCurrent: false, isTempStress: false, isHunting: false, isFeeding: true, isResting: false });
    expect(result).toBeGreaterThan(0.5);
  });

  it('recovers when resting in comfort zone', () => {
    const result = updateEnergy(0.5, 1.0, { isAgainstCurrent: false, isTempStress: false, isHunting: false, isFeeding: false, isResting: true });
    expect(result).toBeCloseTo(0.5 - 0.001 + 0.001, 5); // net zero (base drain + rest recovery)
  });

  it('clamps to 0-1 range', () => {
    expect(updateEnergy(0.001, 10.0, { isAgainstCurrent: true, isTempStress: true, isHunting: true, isFeeding: false, isResting: false })).toBe(0);
    expect(updateEnergy(0.999, 1.0, { isAgainstCurrent: false, isTempStress: false, isHunting: false, isFeeding: true, isResting: true })).toBeLessThanOrEqual(1.0);
  });
});

describe('computeEnergyScale', () => {
  it('returns 1.0 for high energy (>=0.5)', () => {
    expect(computeEnergyScale(0.8)).toBe(1.0);
    expect(computeEnergyScale(0.5)).toBe(1.0);
  });

  it('returns 0.7 for medium energy (0.2-0.5)', () => {
    expect(computeEnergyScale(0.3)).toBe(0.7);
  });

  it('returns 0.3 for low energy (<0.2)', () => {
    expect(computeEnergyScale(0.1)).toBe(0.3);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/core/fish-environment.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement energy system**

Append to `src/core/fish-environment.ts`:

```typescript
const BASE_DRAIN = 0.001;       // per second
const CURRENT_DRAIN = 0.003;    // fighting current
const TEMP_STRESS_DRAIN = 0.002;// outside comfort zone
const HUNTING_DRAIN = 0.002;    // active chase
const FEEDING_RECOVERY = 0.05;  // per feeding event (amortized over 1s window)
const REST_RECOVERY = 0.001;    // per second in comfort zone + slow

export interface EnergyFactors {
  isAgainstCurrent: boolean;
  isTempStress: boolean;
  isHunting: boolean;
  isFeeding: boolean;   // near food source this frame
  isResting: boolean;   // in comfort temp + low speed
}

/** Update energy for one frame. Returns clamped 0-1. */
export function updateEnergy(energy: number, dt: number, factors: EnergyFactors): number {
  let delta = -BASE_DRAIN * dt;
  if (factors.isAgainstCurrent) delta -= CURRENT_DRAIN * dt;
  if (factors.isTempStress) delta -= TEMP_STRESS_DRAIN * dt;
  if (factors.isHunting) delta -= HUNTING_DRAIN * dt;
  if (factors.isFeeding) delta += FEEDING_RECOVERY * dt;
  if (factors.isResting) delta += REST_RECOVERY * dt;
  return Math.max(0, Math.min(1, energy + delta));
}

/** Speed scale based on energy level. */
export function computeEnergyScale(energy: number): number {
  if (energy >= 0.5) return 1.0;
  if (energy >= 0.2) return 0.7;
  return 0.3;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/core/fish-environment.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/fish-environment.ts tests/core/fish-environment.test.ts
git commit -m "feat: energy system — drain/recovery cycle + energy-based speed scale"
```

---

### Task 5: Wire AgentSystem to Environment Modifiers

**Files:**
- Modify: `src/core/fish.ts` (lines 1-4 imports, 53-64 update signature, 80-367 update body)
- Modify: `src/core/simulation.ts` (lines 177-188 agentSystem.update call)
- Test: `tests/core/fish-env-integration.test.ts`

- [ ] **Step 1: Write failing integration tests**

```typescript
// tests/core/fish-env-integration.test.ts
import { describe, it, expect } from 'vitest';
import { AgentSystem } from '../../src/core/fish';
import { SpatialHash } from '../../src/core/spatial-hash';
import { TerrainGrid } from '../../src/core/terrain';
import { SPECIES } from '../../src/data/fish-species';

function makeSystem() {
  const terrain = new TerrainGrid(100, 50);
  const spatialHash = new SpatialHash(2);
  return new AgentSystem(terrain, spatialHash);
}

const zeroV = () => new Float32Array(100 * 50);

// Helper: getWaterTemp that returns a fixed temp regardless of position
const fixedTempFn = (temp: number) => (_x: number, _z: number, _d: number) => temp;

describe('AgentSystem — environment integration', () => {
  it('fish seek comfortable depth when water temp is outside range', () => {
    const sys = makeSystem();
    // black_bream: tempMin=15, tempMax=23
    const bream = SPECIES.find(s => s.id === 'black_bream')!;
    sys.spawnSpecies(bream, 5);

    // Force all fish to shallow depth where temp=28 (too warm)
    for (const a of sys.getAgents()) {
      a.position.z = -3; // 3m depth
    }

    // getWaterTemp returns 28 at depth 3, 20 at depth 5 (below)
    const warmSurfaceFn = (_x: number, _z: number, d: number) => d < 4 ? 28 : 20;

    const vx = zeroV();
    const vy = zeroV();
    // Run several ticks
    for (let i = 0; i < 20; i++) {
      sys.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, 0, warmSurfaceFn);
    }

    // Fish should have moved deeper (more negative z)
    const avgDepth = sys.getAgents().reduce((s, a) => s + a.position.z, 0) / sys.getAgents().length;
    expect(avgDepth).toBeLessThan(-3);
  });

  it('energy decreases over time from base metabolism', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 3);

    const initialEnergies = sys.getAgents().map(a => a.energy);
    const vx = zeroV();
    const vy = zeroV();

    // Run 10 seconds (100 ticks of 0.1s)
    for (let i = 0; i < 100; i++) {
      sys.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, 0, fixedTempFn(20));
    }

    // All agents should have less energy
    for (let i = 0; i < sys.getAgents().length; i++) {
      expect(sys.getAgents()[i].energy).toBeLessThan(initialEnergies[i]);
    }
  });

  it('low energy fish become inactive', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 3);

    // Force low energy
    for (const a of sys.getAgents()) {
      a.energy = 0.1;
    }

    const vx = zeroV();
    const vy = zeroV();
    sys.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, 0, fixedTempFn(20));

    // Low energy → inactive
    expect(sys.getAgents().every(a => !a.isActive)).toBe(true);
  });

  it('pressure drop increases fish speed', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 5);

    const vx = zeroV();
    const vy = zeroV();

    // Run with stable pressure (delta=0), record average velocity
    for (let i = 0; i < 10; i++) {
      sys.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, 0, fixedTempFn(20));
    }
    const stableVels = sys.getAgents().map(a =>
      Math.sqrt(a.velocity.x ** 2 + a.velocity.y ** 2)
    );
    const stableAvg = stableVels.reduce((s, v) => s + v, 0) / stableVels.length;

    // Reset and run with pressure crash (delta=-10)
    const sys2 = makeSystem();
    sys2.spawnSpecies(mullet, 5);
    for (let i = 0; i < 10; i++) {
      sys2.update(0.1, 20, 12, vx, vy, null, 'clear', null, 250, 125, -10, fixedTempFn(20));
    }
    const crashVels = sys2.getAgents().map(a =>
      Math.sqrt(a.velocity.x ** 2 + a.velocity.y ** 2)
    );
    const crashAvg = crashVels.reduce((s, v) => s + v, 0) / crashVels.length;

    // Pressure crash should yield higher average speed
    expect(crashAvg).toBeGreaterThan(stableAvg * 1.1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/core/fish-env-integration.test.ts`
Expected: FAIL — update signature mismatch

- [ ] **Step 3: Update AgentSystem.update signature and wire modifiers**

In `src/core/fish.ts`, update the import and `update` method:

**Imports (line 1-4):** Add:
```typescript
import {
  computeTempScale,
  computeTempDepthSteering,
  computeCurrentResponse,
  computePressureScale,
  computePressureDepthOffset,
  updateEnergy,
  computeEnergyScale,
} from './fish-environment';
```

**Update signature (line 53-64):** Replace with:
```typescript
  update(
    dt: number,
    _waterTemp: number,
    hour: number,
    vx: Float32Array,
    vy: Float32Array,
    plankton: Float32Array | null,
    weatherClass: string = 'clear',
    seaweedDensityFn: ((x: number, y: number) => number) | null = null,
    planktonW = 250,
    planktonH = 125,
    pressureDelta = 0,
    getWaterTempFn: ((gridX: number, gridZ: number, depthM: number) => number) | null = null,
  ): void {
```

**After day/night + weather block (after line 108), before the `if (!agent.isActive)` check (line 110):**

Insert environment modifier computation:
```typescript
      // ── Environment modifiers ──────────────────────────────────────────
      const currentDepthM = -agent.position.z; // z is negative
      let tempScale = 1.0;
      let isTempStress = false;
      let pressureDepthOffset = 0;
      const pressureScale = computePressureScale(pressureDelta);
      pressureDepthOffset = computePressureDepthOffset(pressureDelta);

      if (getWaterTempFn) {
        const ix = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const iz = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const waterTemp = getWaterTempFn(ix, iz, currentDepthM);
        tempScale = computeTempScale(waterTemp, species.tempMin, species.tempMax);
        isTempStress = tempScale < 1.0;

        // Temperature-driven depth seeking
        const tempAbove = getWaterTempFn(ix, iz, Math.max(species.depthMin, currentDepthM - 2));
        const tempBelow = getWaterTempFn(ix, iz, Math.min(species.depthMax, currentDepthM + 2));
        const depthSteering = computeTempDepthSteering(waterTemp, tempAbove, tempBelow, species.tempMin, species.tempMax);
        // Apply depth steering (negative z = deeper)
        agent.position.z -= depthSteering * dt;
      }

      // Apply pressure depth offset (clamped to species range)
      if (pressureDepthOffset !== 0) {
        const targetDepth = currentDepthM - pressureDepthOffset;
        const clampedDepth = Math.max(species.depthMin, Math.min(species.depthMax, targetDepth));
        agent.position.z = Math.max(-species.depthMax, Math.min(-species.depthMin,
          agent.position.z + ((-clampedDepth) - agent.position.z) * 0.01));
      }

      // Energy-based deactivation (low energy = inactive regardless of time)
      const energyScale = computeEnergyScale(agent.energy);
      if (agent.energy < 0.2) {
        agent.isActive = false;
      }
```

**Replace the current influence block (lines 293-298):**

Replace:
```typescript
        // Current influence from velocity field
        const ix = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const iy = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const cellIdx = iy * W + ix;
        steerX += vx[cellIdx] * 0.5;
        steerY += vy[cellIdx] * 0.5;
```

With:
```typescript
        // Current influence from velocity field — speed-based response
        const cix = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const ciy = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const cellIdx = ciy * W + cix;
        const cvx = vx[cellIdx];
        const cvy = vy[cellIdx];
        const currentResp = computeCurrentResponse(cvx, cvy, species.speed, agent.velocity.x, agent.velocity.y);
        steerX += cvx * currentResp.driftScale + currentResp.steerX;
        steerY += cvy * currentResp.driftScale + currentResp.steerY;
```

**After velocity integration (after line 317), apply combined speed scale:**

Replace the speed clamp block (lines 304-313):
```typescript
      // Apply combined modifiers to speed
      const combinedScale = Math.max(0.1, Math.min(3.0, tempScale * pressureScale * energyScale));
      const maxSpeed = species.speed * 5 * combinedScale;
```

The rest of the clamping code stays the same but uses the new `maxSpeed`.

Since `currentResp` is now declared before the if/else block, the speed bonus is always accessible:
```typescript
      // Apply combined modifiers to speed
      const combinedScale = Math.max(0.1, Math.min(3.0, tempScale * pressureScale * energyScale * currentResp.speedBonus));
      const maxSpeed = species.speed * 5 * combinedScale;
```

**At the end of the per-agent loop (before boundary bounce), add energy update:**

```typescript
      // ── Energy update ──────────────────────────────────────────────────
      {
        const cix2 = Math.min(W - 1, Math.max(0, Math.floor(agent.position.x)));
        const ciy2 = Math.min(H - 1, Math.max(0, Math.floor(agent.position.y)));
        const ci2 = ciy2 * W + cix2;
        const cvx2 = vx[ci2];
        const cvy2 = vy[ci2];
        const dot = agent.velocity.x * cvx2 + agent.velocity.y * cvy2;
        const isAgainstCurrent = dot < -0.1;
        const isHunting = agent.isActive && species.foodType === 'carnivore' && (predatorChaseX !== 0 || predatorChaseY !== 0);
        const curSpeed2 = Math.sqrt(agent.velocity.x ** 2 + agent.velocity.y ** 2);
        const isResting = !isTempStress && curSpeed2 < 2;

        // Feeding: herbivore/omnivore near seaweed, or filter feeder near plankton
        let isFeeding = false;
        if (seaweedDensityFn && (species.foodType === 'herbivore' || species.foodType === 'omnivore')) {
          const sd = seaweedDensityFn(agent.position.x, agent.position.y);
          if (sd > 0.1) isFeeding = true;
        }
        if (plankton && species.foodType === 'filter_feeder') {
          const px = Math.floor((agent.position.x / W) * planktonW);
          const py = Math.floor((agent.position.y / H) * planktonH);
          const pi = Math.max(0, Math.min(planktonW * planktonH - 1, py * planktonW + px));
          if (plankton[pi] > 0.05) isFeeding = true;
        }

        agent.energy = updateEnergy(agent.energy, dt, {
          isAgainstCurrent,
          isTempStress,
          isHunting,
          isFeeding,
          isResting,
        });
      }
```

Note: `predatorChaseX`/`predatorChaseY` and `isTempStress` are from earlier in the same loop body. For inactive agents, the energy block still runs (base metabolism drains even when inactive), but `isHunting` is always false and `predatorChaseX`/`predatorChaseY` default to 0.

**Variable scoping strategy:** Move `let predatorChaseX = 0, predatorChaseY = 0` to BEFORE the `if (!agent.isActive)` block (currently they're declared inside the `else` at line 168-169). This makes them accessible in both branches and in the energy update block.

Similarly, declare `let currentResp = { steerX: 0, steerY: 0, driftScale: 1.0, speedBonus: 1.0 }` before the `if (!agent.isActive)` block, then assign it inside the active branch. This makes `currentResp.speedBonus` accessible in the speed clamp section regardless of active/inactive state.

The energy update block goes AFTER the `if (!agent.isActive) {} else {}` conditional and AFTER the speed clamp — so both active and inactive agents get energy updates. For inactive agents, `isHunting` is always false (predatorChaseX/Y stay 0).

- [ ] **Step 4: Fix existing tests — update call signatures**

The existing tests in `tests/core/fish.test.ts` call `sys.update(...)` with the old signature. They still work because the new parameters have defaults (`pressureDelta = 0`, `getWaterTempFn = null`). Verify:

Run: `npx vitest run tests/core/fish.test.ts`
Expected: PASS (defaults make old call sites compatible)

- [ ] **Step 5: Run integration tests**

Run: `npx vitest run tests/core/fish-env-integration.test.ts`
Expected: PASS

- [ ] **Step 6: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass

- [ ] **Step 7: Commit**

```bash
git add src/core/fish.ts tests/core/fish-env-integration.test.ts
git commit -m "feat: wire AgentSystem to environment modifiers — temp/current/pressure/energy"
```

---

### Task 6: Fishing System — Bite Modifiers

**Files:**
- Modify: `src/core/fishing.ts` (lines 208-268 checkForBite)
- Modify: `tests/fishing.test.ts`

- [ ] **Step 1: Write failing tests for environment bite modifiers**

Append to `tests/fishing.test.ts`:

```typescript
describe('FishingSystem — environment bite modifiers', () => {
  it('low energy fish have reduced bite chance', () => {
    const lowEnergyAgent = mockAgent(500, 250);
    lowEnergyAgent.energy = 0.1;

    // Track if nibble happens in 1000 attempts with low energy vs normal
    let lowBites = 0;
    for (let i = 0; i < 1000; i++) {
      const fs = new FishingSystem();
      fs.cast(0, 0, 1000, 500);
      fs.update(0.6, [], baseTime, baseWeather, baseTidal, 1000, 500);
      // Force waiting state with nearby agent
      (fs as unknown as Record<string, unknown>)['state'] = 'waiting';
      (fs as unknown as Record<string, unknown>)['stateTimer'] = 1;
      fs.update(1.0, [lowEnergyAgent], baseTime, baseWeather, baseTidal, 1000, 500);
      if (fs.getState() === 'nibble') lowBites++;
    }

    // Normal energy baseline
    let normalBites = 0;
    const normalAgent = mockAgent(500, 250);
    normalAgent.energy = 0.8;
    for (let i = 0; i < 1000; i++) {
      const fs = new FishingSystem();
      fs.cast(0, 0, 1000, 500);
      fs.update(0.6, [], baseTime, baseWeather, baseTidal, 1000, 500);
      (fs as unknown as Record<string, unknown>)['state'] = 'waiting';
      (fs as unknown as Record<string, unknown>)['stateTimer'] = 1;
      fs.update(1.0, [normalAgent], baseTime, baseWeather, baseTidal, 1000, 500);
      if (fs.getState() === 'nibble') normalBites++;
    }

    // Low energy should have significantly fewer bites
    expect(lowBites).toBeLessThan(normalBites * 0.6);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/fishing.test.ts`
Expected: FAIL (or might pass by chance — the modifier isn't applied yet, so both should be equal. If the test is flaky, that's fine — the point is it should reliably show a difference after implementation.)

- [ ] **Step 3: Add energy and temperature bite modifiers to checkForBite**

In `src/core/fishing.ts`, in `checkForBite` method, after the moon phase bonus (line 259) and before the `Math.random() < biteChance` check (line 261):

```typescript
    // Energy modifier: exhausted fish don't bite, comfortable fish bite more
    if (closestAgent.energy < 0.2) biteChance *= 0.3;
    else if (closestAgent.energy < 0.5) biteChance *= 0.7;
    else if (closestAgent.energy >= 0.8) biteChance *= 1.5; // well-fed = actively feeding
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/fishing.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/core/fishing.ts tests/fishing.test.ts
git commit -m "feat: fishing bite probability modulated by fish energy level"
```

---

### Task 7: Simulation Wiring — Pass Environment Data

**Files:**
- Modify: `src/core/simulation.ts` (lines 155-188)

- [ ] **Step 1: Write failing integration test**

Append to `tests/core/fish-env-integration.test.ts`:

```typescript
import { Simulation } from '../../src/core/simulation';

describe('Simulation — environment data passed to agents', () => {
  it('agents receive pressure data through simulation tick', () => {
    const sim = new Simulation(new Date(2026, 2, 15, 12, 0));
    const agents = sim.getAgents();
    const initialEnergies = agents.map(a => a.energy);

    // Tick for 10 seconds
    for (let i = 0; i < 100; i++) {
      sim.tick(100); // 100ms per tick
    }

    // Energy should have changed (metabolism drain)
    const changed = agents.some((a, i) => a.energy !== initialEnergies[i]);
    expect(changed).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/core/fish-env-integration.test.ts`
Expected: FAIL — energy doesn't change because simulation doesn't pass new params yet

- [ ] **Step 3: Update simulation.ts to pass environment data**

In `src/core/simulation.ts`, update the `agentSystem.update` call (lines 177-188).

Add a cached `pressureDelta` field and pass it + `getWaterTemp`:

After `private envAccum30s = 0;` (line 38), add:
```typescript
  private cachedPressureDelta = 0;
```

In the 30s accumulator block (lines 156-165), after `this.weatherSystem.setPressure(pressureTrend.current);` add:
```typescript
      this.cachedPressureDelta = pressureTrend.delta24h;
```

Replace the agentSystem.update call (lines 177-188) with:
```typescript
    this.agentSystem.update(
      dtSec,
      weatherState.surfaceTemp,
      simTime.hour,
      this.velocityX,
      this.velocityY,
      this.ecologySystem.getPlanktonGrid(),
      weatherState.weatherClass,
      (x: number, y: number) => this.ecologySystem.getSeaweedDensity(x, y),
      PLANKTON_GRID_WIDTH,
      PLANKTON_GRID_HEIGHT,
      this.cachedPressureDelta,
      (gx: number, gz: number, dm: number) => this.environment.getWaterTemp(gx, gz, dm),
    );
```

- [ ] **Step 4: Run integration test**

Run: `npx vitest run tests/core/fish-env-integration.test.ts`
Expected: PASS

- [ ] **Step 5: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass

- [ ] **Step 6: Commit**

```bash
git add src/core/simulation.ts
git commit -m "feat: simulation passes pressure delta + water temp fn to AgentSystem"
```

---

### Task 8: Final Verification + Build

- [ ] **Step 1: Run full test suite**

Run: `npx vitest run`
Expected: All tests pass (143 existing + ~20 new)

- [ ] **Step 2: Type check**

Run: `npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: Build success

- [ ] **Step 4: Commit if any fixes were needed**

If any fixes were required during verification, commit them:
```bash
git add -A
git commit -m "fix: type/build fixes for fish environment integration"
```
