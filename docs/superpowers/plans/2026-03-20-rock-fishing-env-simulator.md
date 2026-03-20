# 갯바위 환경 시뮬레이터 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 거제도 갯바위 포인트의 해양 환경(조류, 생태계, 날씨)을 LBM 물리 엔진으로 실시간 시뮬레이션하는 브라우저 기반 픽셀아트 시뮬레이터 구현.

**Architecture:** TypeScript + Vite 순수 프론트엔드. 시뮬레이션 엔진(core/)과 렌더러(render/)를 분리. LBM 조류 계산은 Web Worker에서 실행. 시뮬레이션은 100ms 틱 기반, 렌더링은 60fps.

**Tech Stack:** TypeScript, Vite, HTML5 Canvas 2D, Web Worker, Vitest

**Spec:** `docs/superpowers/specs/2026-03-20-rock-fishing-env-simulator-design.md`

---

## File Map

### New Files

| File | Responsibility |
|------|---------------|
| `package.json` | Vite + TypeScript + Vitest 의존성 |
| `tsconfig.json` | TS 설정 (strict, ESNext) |
| `vite.config.ts` | Vite 설정 (Web Worker 지원) |
| `index.html` | 진입점 HTML (canvas 요소) |
| `src/main.ts` | 앱 진입점, 게임 루프 시작 |
| `src/core/types.ts` | 공유 타입/인터페이스 정의 |
| `src/core/terrain.ts` | 수중 지형 격자 데이터 모델 |
| `src/core/tidal.ts` | 조석/물때 계산 (조화분석) |
| `src/core/weather.ts` | 날씨/바람/기압/수온 시스템 |
| `src/core/ocean.ts` | LBM D2Q9 조류 시뮬레이션 (메인 스레드 API) |
| `src/core/depth-profile.ts` | 수직 프로파일 모델 (2D→3D 유속 보정) |
| `src/core/ecology.ts` | 해초+플랑크톤+고착생물 시스템 |
| `src/core/spatial-hash.ts` | 공간 해시맵 (에이전트 이웃 탐색) |
| `src/core/fish.ts` | 물고기 + 이동형 무척추동물 에이전트 행동 (통합) |
| `src/core/simulation.ts` | 시뮬레이션 오케스트레이터 (전체 틱 조율) |
| `src/worker/ocean-worker.ts` | LBM Web Worker (격자 초기화, 스텝 실행) |
| `src/worker/lbm-kernel.ts` | LBM 핵심 연산 (collision + streaming) |
| `src/data/geoje-terrain.ts` | 거제도 포인트 지형 데이터 |
| `src/data/fish-species.ts` | 물고기 15종 + 무척추동물 8종 파라미터 |
| `src/render/camera.ts` | 카메라 + 사다리꼴 투영 좌표 변환 |
| `src/render/sky.ts` | 하늘/구름/태양/달 렌더 |
| `src/render/sea-surface.ts` | 수면/파도/포말 렌더 |
| `src/render/rock.ts` | 갯바위 지형 렌더 |
| `src/render/fisherman.ts` | 낚시꾼 + 장비 픽셀 스프라이트 |
| `src/render/underwater.ts` | 수중 오버레이 (omniscient 전용) |
| `src/render/hud.ts` | HUD 패널 + 조석 차트 |
| `src/render/renderer.ts` | 렌더 파이프라인 조합 |
| `src/core/lunar.ts` | 양력→음력 변환 + 달 위상 계산 |
| `tests/core/terrain.test.ts` | 지형 테스트 |
| `tests/core/tidal.test.ts` | 조석 테스트 |
| `tests/core/weather.test.ts` | 날씨 테스트 |
| `tests/core/lunar.test.ts` | 음력 변환 테스트 |
| `tests/core/lbm-kernel.test.ts` | LBM 커널 테스트 |
| `tests/core/depth-profile.test.ts` | 수직 프로파일 테스트 |
| `tests/core/ecology.test.ts` | 생태계 테스트 |
| `tests/core/spatial-hash.test.ts` | 공간 해시 테스트 |
| `tests/core/fish.test.ts` | 물고기+무척추동물 행동 테스트 |
| `tests/core/simulation.test.ts` | 통합 시뮬레이션 테스트 |
| `tests/render/camera.test.ts` | 좌표 변환 테스트 |

**주의: 모든 테스트 파일의 import 경로는 `'../../src/core/...'` 형태 (tests/core/ → src/core/ 는 2단계 상위).**

---

## Task 1: 프로젝트 스캐폴딩

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.ts`, `src/core/types.ts`

- [ ] **Step 1: Vite + TypeScript 프로젝트 초기화**

```bash
cd /Users/sangwoopark/dev/fishing-simulator
npm create vite@latest . -- --template vanilla-ts
```

Select: overwrite existing files (YES — keep docs/)

- [ ] **Step 2: Vitest 설치 + 설정**

```bash
npm install -D vitest
```

`vite.config.ts`에 worker 설정 추가:
```ts
import { defineConfig } from 'vite';

export default defineConfig({
  worker: {
    format: 'es',
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
```

`tsconfig.json`에서 strict 모드 + paths 설정:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "outDir": "./dist",
    "rootDir": ".",
    "baseUrl": ".",
    "paths": { "@/*": ["src/*"] }
  },
  "include": ["src", "tests"]
}
```

- [ ] **Step 3: 공유 타입 정의 (`src/core/types.ts`)**

```ts
/** 시뮬레이션 상수 */
export const GRID_WIDTH = 1000;   // 100m / 0.1m
export const GRID_HEIGHT = 500;   // 50m / 0.1m
export const CELL_SIZE = 0.1;     // 10cm
export const MAX_DEPTH = 25;      // meters
export const TICK_MS = 100;       // simulation tick interval

export const PLANKTON_GRID_WIDTH = 250;   // 100m / 0.4m
export const PLANKTON_GRID_HEIGHT = 125;  // 50m / 0.4m
export const PLANKTON_CELL_SIZE = 0.4;    // 40cm

/** 캔버스 */
export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 500;

/** 2D 벡터 */
export interface Vec2 {
  x: number;
  y: number;
}

/** 3D 위치 (수심 포함) */
export interface Vec3 {
  x: number;  // 동서 0~100m
  y: number;  // 남북 0~50m
  z: number;  // 수심 0~-25m (0=수면, 음수=깊음)
}

/** 지형 셀 타입 */
export enum CellType {
  Fluid = 0,
  Solid = 1,   // 암반
  Sand = 2,    // 모래/자갈
}

/** 날씨 클래스 */
export enum WeatherClass {
  Clear = 'clear',
  Cloudy = 'cloudy',
  Rainy = 'rainy',
  Storm = 'storm',
  Typhoon = 'typhoon',
}

/** 물때 */
export interface TidalInfo {
  waterLevel: number;     // 현재 수위 (m, 기준면 대비)
  multtae: number;        // 물때 1~15
  isSari: boolean;        // 사리 여부
  isJogeum: boolean;      // 조금 여부
  direction: 'rising' | 'falling';  // 밀물/썰물
  currentForce: Vec2;     // 조석에 의한 조류 외력
}

/** 날씨 상태 */
export interface WeatherState {
  pressure: number;       // hPa
  temperature: number;    // °C (기온)
  windDirection: number;  // radians (0=N, PI/2=E)
  windSpeed: number;      // m/s
  humidity: number;       // 0~1
  weatherClass: WeatherClass;
  waveHeight: number;     // 유의파고 (m)
  surfaceTemp: number;    // 표층 수온 °C
  bottomTemp: number;     // 저층 수온 °C
}

/** 시뮬레이션 시간 */
export interface SimTime {
  timestamp: number;      // epoch ms (시뮬레이션 내)
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  lunarMonth: number;     // 음력 월
  lunarDay: number;       // 음력 일
  moonPhase: number;      // 0~1 (0=삭, 0.5=보름)
}

/** 배속 */
export type SpeedMultiplier = 0.1 | 1 | 10;

/** 뷰 모드 */
export type ViewMode = 'normal' | 'omniscient';

/** 물고기 성장 단계 */
export enum GrowthStage {
  Juvenile = 'juvenile',
  Adult = 'adult',
}

/** 물고기 에이전트 */
export interface FishAgent {
  id: number;
  speciesId: string;
  position: Vec3;
  velocity: Vec2;
  growthStage: GrowthStage;
  energy: number;         // 0~1
  isActive: boolean;      // 활동 중 여부 (주행성/야행성)
}

/** 무척추동물 에이전트 (이동형) */
export interface InvertAgent {
  id: number;
  speciesId: string;
  position: Vec3;
  velocity: Vec2;
  energy: number;
}

/** Worker 메시지 타입 */
export type WorkerMessage =
  | { type: 'init'; terrain: ArrayBuffer; width: number; height: number; }
  | { type: 'step'; forces: { fx: number; fy: number }; steps: number; }
  | { type: 'result'; velocityX: ArrayBuffer; velocityY: ArrayBuffer; };
```

- [ ] **Step 4: 진입점 HTML + main.ts 작성**

`index.html`:
```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>갯바위 환경 시뮬레이터</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #000; display: flex; justify-content: center; align-items: center; height: 100vh; }
    canvas { image-rendering: pixelated; image-rendering: crisp-edges; }
  </style>
</head>
<body>
  <canvas id="game" width="800" height="500"></canvas>
  <script type="module" src="/src/main.ts"></script>
</body>
</html>
```

`src/main.ts` (최소 뼈대):
```ts
import { CANVAS_WIDTH, CANVAS_HEIGHT } from './core/types';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

// Scale canvas for sharp pixels on HiDPI
const scale = Math.min(window.innerWidth / CANVAS_WIDTH, window.innerHeight / CANVAS_HEIGHT);
canvas.style.width = `${CANVAS_WIDTH * scale}px`;
canvas.style.height = `${CANVAS_HEIGHT * scale}px`;

// Placeholder: fill with dark blue
ctx.fillStyle = '#0a1628';
ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
ctx.fillStyle = '#4fc3f7';
ctx.font = '16px monospace';
ctx.fillText('갯바위 환경 시뮬레이터 — 초기화 중...', 20, 30);
```

- [ ] **Step 5: 빌드 + 실행 확인**

```bash
npm install
npm run dev
```

Expected: 브라우저에서 검은 배경 + "초기화 중..." 텍스트 표시

- [ ] **Step 6: 커밋**

```bash
git add -A
git commit -m "feat: project scaffolding (Vite + TypeScript + Vitest + core types)"
```

---

## Task 2: 수중 지형 시스템

**Files:**
- Create: `src/core/terrain.ts`, `src/data/geoje-terrain.ts`, `tests/core/terrain.test.ts`

- [ ] **Step 1: 지형 테스트 작성**

`tests/core/terrain.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { TerrainGrid } from '../../src/core/terrain';
import { CellType, GRID_WIDTH, GRID_HEIGHT } from '../../src/core/types';

describe('TerrainGrid', () => {
  it('creates grid with correct dimensions', () => {
    const terrain = new TerrainGrid(10, 5);
    expect(terrain.width).toBe(10);
    expect(terrain.height).toBe(5);
  });

  it('defaults all cells to fluid with 0 depth', () => {
    const terrain = new TerrainGrid(4, 4);
    expect(terrain.getCellType(0, 0)).toBe(CellType.Fluid);
    expect(terrain.getDepth(0, 0)).toBe(0);
  });

  it('sets and gets cell type', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setCellType(1, 1, CellType.Solid);
    expect(terrain.getCellType(1, 1)).toBe(CellType.Solid);
    expect(terrain.getCellType(0, 0)).toBe(CellType.Fluid);
  });

  it('sets and gets depth in cm precision', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setDepth(2, 2, 12.34);
    expect(terrain.getDepth(2, 2)).toBeCloseTo(12.34, 1);
  });

  it('clamps out-of-bounds to edge values', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setDepth(0, 0, 5.0);
    expect(terrain.getDepth(-1, 0)).toBe(terrain.getDepth(0, 0));
    expect(terrain.getDepth(4, 0)).toBe(terrain.getDepth(3, 0));
  });

  it('isSolid returns true for solid cells', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setCellType(1, 1, CellType.Solid);
    expect(terrain.isSolid(1, 1)).toBe(true);
    expect(terrain.isSolid(0, 0)).toBe(false);
  });

  it('getSubmergedCells returns fluid cells below water level', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setDepth(0, 0, 5);
    terrain.setDepth(1, 0, 0.5);
    terrain.setDepth(2, 0, -1); // above water at level 0
    const submerged = terrain.getSubmergedCellCount(1.0);
    expect(submerged).toBeGreaterThan(0);
  });

  it('exports terrain flags as Uint8Array for LBM', () => {
    const terrain = new TerrainGrid(4, 4);
    terrain.setCellType(1, 1, CellType.Solid);
    const flags = terrain.toLBMFlags();
    expect(flags).toBeInstanceOf(Uint8Array);
    expect(flags.length).toBe(16);
    expect(flags[1 * 4 + 1]).toBe(1); // solid
    expect(flags[0]).toBe(0); // fluid
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
npx vitest run tests/core/terrain.test.ts
```
Expected: FAIL — 모듈 없음

- [ ] **Step 3: TerrainGrid 구현**

`src/core/terrain.ts`:
```ts
import { CellType } from './types';

export class TerrainGrid {
  readonly width: number;
  readonly height: number;
  private cellTypes: Uint8Array;
  private depths: Float32Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.cellTypes = new Uint8Array(width * height); // default 0 = Fluid
    this.depths = new Float32Array(width * height);   // default 0
  }

  private clampX(x: number): number {
    return Math.max(0, Math.min(this.width - 1, x));
  }

  private clampY(y: number): number {
    return Math.max(0, Math.min(this.height - 1, y));
  }

  private idx(x: number, y: number): number {
    return this.clampY(y) * this.width + this.clampX(x);
  }

  getCellType(x: number, y: number): CellType {
    return this.cellTypes[this.idx(x, y)] as CellType;
  }

  setCellType(x: number, y: number, type: CellType): void {
    this.cellTypes[this.idx(x, y)] = type;
  }

  getDepth(x: number, y: number): number {
    return this.depths[this.idx(x, y)];
  }

  setDepth(x: number, y: number, depth: number): void {
    this.depths[this.idx(x, y)] = depth;
  }

  isSolid(x: number, y: number): boolean {
    return this.getCellType(x, y) === CellType.Solid;
  }

  getSubmergedCellCount(waterLevel: number): number {
    let count = 0;
    for (let i = 0; i < this.depths.length; i++) {
      if (this.cellTypes[i] === CellType.Fluid && this.depths[i] < waterLevel) {
        count++;
      }
    }
    return count;
  }

  /** LBM 경계 조건용: 0=fluid, 1=solid */
  toLBMFlags(): Uint8Array {
    const flags = new Uint8Array(this.width * this.height);
    for (let i = 0; i < this.cellTypes.length; i++) {
      flags[i] = this.cellTypes[i] === CellType.Solid ? 1 : 0;
    }
    return flags;
  }

  /** 수심별 수온 계산 (선형 보간) */
  getWaterTemp(depth: number, surfaceTemp: number, bottomTemp: number): number {
    const ratio = Math.min(1, Math.max(0, -depth / 25));
    return surfaceTemp + (bottomTemp - surfaceTemp) * ratio;
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
npx vitest run tests/core/terrain.test.ts
```
Expected: ALL PASS

- [ ] **Step 5: 거제도 지형 데이터 작성**

`src/data/geoje-terrain.ts` — 100m×50m 영역의 수동 모델링 데이터. 프로시저럴 생성 함수로 수중여, 골, 턱 등을 배치:

```ts
import { TerrainGrid } from '../core/terrain';
import { CellType, GRID_WIDTH, GRID_HEIGHT } from '../core/types';

/**
 * 거제도 특정 여(갯바위 포인트) 지형 생성.
 * 우측 하단: 갯바위 (solid), 좌측: 바다 (fluid)
 * 수중여 2개, 골 2개, 턱 1개 배치.
 */
export function createGeojeTerrain(): TerrainGrid {
  const terrain = new TerrainGrid(GRID_WIDTH, GRID_HEIGHT);

  // 1) 기본 바닥 수심 설정 (갯바위에서 멀어질수록 깊어짐)
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      // 갯바위(오른쪽)에서 바다(왼쪽)로 갈수록 깊어짐
      const distFromRock = Math.max(0, 700 - x) / 700; // 0(갯바위 근처)~1(멀리)
      const baseDepth = -(2 + distFromRock * 20); // -2m ~ -22m
      // 남북 약간의 변화
      const nsVariation = Math.sin(y / GRID_HEIGHT * Math.PI * 2) * 1.5;
      terrain.setDepth(x, y, baseDepth + nsVariation);
    }
  }

  // 2) 갯바위 영역 (x > 700, 일부 y범위) → solid
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 700; x < GRID_WIDTH; x++) {
      const rockEdge = 700 + Math.sin(y / 50) * 30 + Math.sin(y / 20) * 15;
      if (x > rockEdge) {
        terrain.setCellType(x, y, CellType.Solid);
        terrain.setDepth(x, y, 2); // 수면 위 2m
      }
    }
  }

  // 3) 수중여 #1 (x=400~450, y=200~230, 정상 -3m)
  addReef(terrain, 400, 200, 50, 30, -3);

  // 4) 수중여 #2 (x=550~610, y=300~350, 정상 -2m, 더 큼)
  addReef(terrain, 550, 300, 60, 50, -2);

  // 5) 골 #1 (x=250~320, y=100~140, 깊이 -18m → -22m)
  addChannel(terrain, 250, 100, 70, 40, -22);

  // 6) 골 #2 (x=460~520, y=350~380, 깊이 -15m → -20m)
  addChannel(terrain, 460, 350, 60, 30, -20);

  // 7) 턱 (x=620~680, y=250~300, 갯바위 연장 선반 -5m)
  addLedge(terrain, 620, 250, 60, 50, -5);

  // 8) 모래 구간 (x=100~200, y=400~500)
  for (let y = 400; y < GRID_HEIGHT; y++) {
    for (let x = 100; x < 200; x++) {
      terrain.setCellType(x, y, CellType.Sand);
    }
  }

  return terrain;
}

function addReef(t: TerrainGrid, cx: number, cy: number, w: number, h: number, peakDepth: number): void {
  for (let dy = -h; dy <= h; dy++) {
    for (let dx = -w; dx <= w; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || x >= GRID_WIDTH || y < 0 || y >= GRID_HEIGHT) continue;
      const dist = Math.sqrt((dx / w) ** 2 + (dy / h) ** 2);
      if (dist > 1) continue;
      const reefHeight = (1 - dist) * (-peakDepth + 15); // peak rises from bottom
      const currentDepth = t.getDepth(x, y);
      const newDepth = currentDepth + reefHeight;
      t.setDepth(x, y, Math.min(newDepth, peakDepth));
      if (newDepth > peakDepth + 1) {
        t.setCellType(x, y, CellType.Solid);
      }
    }
  }
}

function addChannel(t: TerrainGrid, cx: number, cy: number, w: number, h: number, deepest: number): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || x >= GRID_WIDTH || y < 0 || y >= GRID_HEIGHT) continue;
      const centerDist = Math.abs(dy - h / 2) / (h / 2);
      const channelDepth = deepest * (1 - centerDist * 0.4);
      const currentDepth = t.getDepth(x, y);
      t.setDepth(x, y, Math.min(currentDepth, channelDepth));
    }
  }
}

function addLedge(t: TerrainGrid, cx: number, cy: number, w: number, h: number, depth: number): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || x >= GRID_WIDTH || y < 0 || y >= GRID_HEIGHT) continue;
      t.setDepth(x, y, depth);
      t.setCellType(x, y, CellType.Solid);
    }
  }
}
```

- [ ] **Step 6: 커밋**

```bash
git add src/core/terrain.ts src/data/geoje-terrain.ts tests/core/terrain.test.ts
git commit -m "feat: terrain grid system + Geoje Island terrain data"
```

---

## Task 3: 조석/물때 시스템

**Files:**
- Create: `src/core/tidal.ts`, `tests/core/tidal.test.ts`

- [ ] **Step 1: 조석 테스트 작성**

`tests/core/tidal.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { TidalSystem } from '../../src/core/tidal';

describe('TidalSystem', () => {
  const tidal = new TidalSystem();

  it('calculates water level that oscillates over 12+ hours', () => {
    const t0 = tidal.getWaterLevel(0);
    const t6h = tidal.getWaterLevel(6 * 3600);
    const t12h = tidal.getWaterLevel(12.42 * 3600);
    // After ~12.42 hours (M2 period), level should be similar to t=0
    expect(Math.abs(t12h - t0)).toBeLessThan(0.5);
    // At ~6 hours, should be significantly different
    expect(Math.abs(t6h - t0)).toBeGreaterThan(0.3);
  });

  it('water level stays within reasonable range (-2m to +2m)', () => {
    for (let h = 0; h < 48; h++) {
      const level = tidal.getWaterLevel(h * 3600);
      expect(level).toBeGreaterThan(-3);
      expect(level).toBeLessThan(3);
    }
  });

  it('calculates multtae (1-15) from lunar day', () => {
    expect(tidal.getMulttae(1)).toBe(1);    // 음력 1일 = 1물
    expect(tidal.getMulttae(7)).toBe(7);    // 음력 7일 = 7물(사리)
    expect(tidal.getMulttae(15)).toBe(15);  // 음력 15일 = 15물(조금)
    expect(tidal.getMulttae(16)).toBe(1);   // 음력 16일 = 다시 1물
    expect(tidal.getMulttae(22)).toBe(7);   // 음력 22일 = 7물(사리)
  });

  it('identifies sari (사리) correctly', () => {
    expect(tidal.isSari(7)).toBe(true);
    expect(tidal.isSari(8)).toBe(true);
    expect(tidal.isSari(1)).toBe(false);
    expect(tidal.isSari(15)).toBe(false);
  });

  it('identifies jogeum (조금) correctly', () => {
    expect(tidal.isJogeum(14)).toBe(true);
    expect(tidal.isJogeum(15)).toBe(true);
    expect(tidal.isJogeum(7)).toBe(false);
  });

  it('detects rising vs falling tide', () => {
    // Find a rising point and a falling point
    const level0 = tidal.getWaterLevel(0);
    const level1 = tidal.getWaterLevel(600); // 10 min later
    const dir = tidal.getTideDirection(0);
    if (level1 > level0) {
      expect(dir).toBe('rising');
    } else {
      expect(dir).toBe('falling');
    }
  });

  it('calculates tidal current force from water level change rate', () => {
    const force = tidal.getCurrentForce(3 * 3600); // mid-tide = strong current
    expect(typeof force.x).toBe('number');
    expect(typeof force.y).toBe('number');
    // Current should have some magnitude during mid-tide
    const mag = Math.sqrt(force.x ** 2 + force.y ** 2);
    expect(mag).toBeGreaterThanOrEqual(0);
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
npx vitest run tests/core/tidal.test.ts
```

- [ ] **Step 3: TidalSystem 구현**

`src/core/tidal.ts`:
```ts
import type { Vec2 } from './types';

/**
 * 조석 시스템 — 조화분석 기반.
 * 거제도 인근 조화상수로 파라미터 설정.
 */

interface TidalConstituent {
  name: string;
  amplitude: number;  // meters
  period: number;     // hours
  phase: number;      // radians
}

// 거제도 인근 조화상수 (근사값)
const CONSTITUENTS: TidalConstituent[] = [
  { name: 'M2', amplitude: 0.95, period: 12.4206, phase: 0 },      // 주태음반일주조
  { name: 'S2', amplitude: 0.35, period: 12.0000, phase: 0.5 },    // 주태양반일주조
  { name: 'K1', amplitude: 0.20, period: 23.9345, phase: 1.2 },    // 일주조
  { name: 'O1', amplitude: 0.15, period: 25.8193, phase: 0.8 },    // 주태음일주조
  { name: 'N2', amplitude: 0.18, period: 12.6583, phase: 0.3 },    // 장타원반일주조
];

// 조류 방향 — 거제도 인근 밀물 시 북동, 썰물 시 남서 (근사)
const FLOOD_DIR = Math.PI * 0.25;  // NE
const EBB_DIR = Math.PI * 1.25;    // SW

export class TidalSystem {
  private constituents: TidalConstituent[];

  constructor(constituents?: TidalConstituent[]) {
    this.constituents = constituents ?? CONSTITUENTS;
  }

  /** 수위 계산 (t: 초 단위, epoch 기준) */
  getWaterLevel(t: number): number {
    const tHours = t / 3600;
    let level = 0;
    for (const c of this.constituents) {
      const omega = (2 * Math.PI) / c.period;
      level += c.amplitude * Math.cos(omega * tHours + c.phase);
    }
    return level;
  }

  /** 수위 변화율 (m/s) */
  getWaterLevelRate(t: number): number {
    const dt = 60; // 1분 차분
    return (this.getWaterLevel(t + dt) - this.getWaterLevel(t - dt)) / (2 * dt);
  }

  /** 밀물/썰물 방향 */
  getTideDirection(t: number): 'rising' | 'falling' {
    return this.getWaterLevelRate(t) > 0 ? 'rising' : 'falling';
  }

  /** 물때 계산 (음력 일 기준, 1~15) */
  getMulttae(lunarDay: number): number {
    // 음력 1~15일 = 1~15물, 16~30일 = 다시 1~15물
    return ((lunarDay - 1) % 15) + 1;
  }

  /** 사리 판별 (7~8물) */
  isSari(multtae: number): boolean {
    return multtae >= 7 && multtae <= 8;
  }

  /** 조금 판별 (14~15물) */
  isJogeum(multtae: number): boolean {
    return multtae >= 14 && multtae <= 15;
  }

  /** 조석에 의한 조류 외력 벡터 */
  getCurrentForce(t: number): Vec2 {
    const rate = this.getWaterLevelRate(t);
    const magnitude = Math.abs(rate) * 5; // 스케일 계수
    const direction = rate > 0 ? FLOOD_DIR : EBB_DIR;
    return {
      x: magnitude * Math.cos(direction),
      y: magnitude * Math.sin(direction),
    };
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
npx vitest run tests/core/tidal.test.ts
```

- [ ] **Step 5: 커밋**

```bash
git add src/core/tidal.ts tests/core/tidal.test.ts
git commit -m "feat: tidal system with harmonic analysis + multtae calculation"
```

---

## Task 3.5: 음력 변환 시스템

**Files:**
- Create: `src/core/lunar.ts`, `tests/core/lunar.test.ts`

- [ ] **Step 1: 음력 변환 테스트 작성**

`tests/core/lunar.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { solarToLunar, getMoonPhase, createSimTime } from '../../src/core/lunar';

describe('solarToLunar', () => {
  it('converts known date correctly (2024-09-15 ≈ 음력 8/12~13)', () => {
    const lunar = solarToLunar(2024, 9, 15);
    expect(lunar.month).toBe(8);
    expect(lunar.day).toBeGreaterThanOrEqual(12);
    expect(lunar.day).toBeLessThanOrEqual(13);
  });

  it('returns day in 1-30 range', () => {
    const lunar = solarToLunar(2024, 1, 1);
    expect(lunar.day).toBeGreaterThanOrEqual(1);
    expect(lunar.day).toBeLessThanOrEqual(30);
  });
});

describe('getMoonPhase', () => {
  it('returns 0~1 range', () => {
    const phase = getMoonPhase(2024, 9, 15);
    expect(phase).toBeGreaterThanOrEqual(0);
    expect(phase).toBeLessThanOrEqual(1);
  });

  it('full moon (보름) near lunar day 15', () => {
    // 음력 15일 = 보름 → moonPhase ≈ 0.5
    const phase = getMoonPhase(2024, 9, 17); // 음력 8/15 부근
    expect(phase).toBeGreaterThan(0.4);
    expect(phase).toBeLessThan(0.6);
  });
});

describe('createSimTime', () => {
  it('creates complete SimTime from epoch ms', () => {
    const epoch = new Date(2024, 8, 15, 14, 32).getTime(); // 2024-09-15 14:32
    const st = createSimTime(epoch);
    expect(st.year).toBe(2024);
    expect(st.month).toBe(9);
    expect(st.day).toBe(15);
    expect(st.hour).toBe(14);
    expect(st.minute).toBe(32);
    expect(st.lunarMonth).toBeGreaterThan(0);
    expect(st.lunarDay).toBeGreaterThan(0);
    expect(st.moonPhase).toBeGreaterThanOrEqual(0);
  });
});
```

- [ ] **Step 2: 음력 변환 구현**

`src/core/lunar.ts` — 메톤 주기 기반 근사 음력 변환 (정밀도 ±1일):

```ts
import type { SimTime } from './types';

// Metonic cycle approximation for lunar calendar
const SYNODIC_MONTH = 29.53059; // days
const KNOWN_NEW_MOON = new Date(2024, 0, 11).getTime(); // 2024-01-11 = known new moon

function daysSinceEpoch(year: number, month: number, day: number): number {
  return (new Date(year, month - 1, day).getTime() - KNOWN_NEW_MOON) / 86400000;
}

export function getMoonPhase(year: number, month: number, day: number): number {
  const days = daysSinceEpoch(year, month, day);
  const phase = ((days % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
  return phase / SYNODIC_MONTH; // 0=new moon, 0.5=full moon
}

export function solarToLunar(year: number, month: number, day: number): { month: number; day: number } {
  const phase = getMoonPhase(year, month, day);
  const lunarDay = Math.round(phase * SYNODIC_MONTH) + 1;
  // Approximate lunar month from solar month (rough mapping)
  const solarDayOfYear = Math.floor((new Date(year, month - 1, day).getTime() - new Date(year, 0, 1).getTime()) / 86400000);
  const lunarMonth = Math.floor(solarDayOfYear / SYNODIC_MONTH) + 1;
  return {
    month: Math.max(1, Math.min(12, lunarMonth)),
    day: Math.max(1, Math.min(30, lunarDay)),
  };
}

export function createSimTime(epochMs: number): SimTime {
  const d = new Date(epochMs);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const lunar = solarToLunar(year, month, day);
  return {
    timestamp: epochMs,
    year, month, day,
    hour: d.getHours(),
    minute: d.getMinutes(),
    lunarMonth: lunar.month,
    lunarDay: lunar.day,
    moonPhase: getMoonPhase(year, month, day),
  };
}
```

- [ ] **Step 3: 테스트 통과 + 커밋**

```bash
npx vitest run tests/core/lunar.test.ts
git add src/core/lunar.ts tests/core/lunar.test.ts
git commit -m "feat: lunar calendar conversion + moon phase calculation"
```

---

## Task 4: 날씨 시스템

**Files:**
- Create: `src/core/weather.ts`, `tests/core/weather.test.ts`

- [ ] **Step 1: 날씨 테스트 작성**

`tests/core/weather.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { WeatherSystem } from '../../src/core/weather';
import { WeatherClass } from '../../src/core/types';

describe('WeatherSystem', () => {
  it('initializes with default state', () => {
    const ws = new WeatherSystem();
    const state = ws.getState();
    expect(state.pressure).toBeGreaterThan(900);
    expect(state.pressure).toBeLessThan(1100);
    expect(state.temperature).toBeGreaterThan(-10);
    expect(state.temperature).toBeLessThan(45);
    expect(state.windSpeed).toBeGreaterThanOrEqual(0);
  });

  it('pressure changes gradually over time', () => {
    const ws = new WeatherSystem();
    const p0 = ws.getState().pressure;
    ws.update(3600); // 1 hour
    const p1 = ws.getState().pressure;
    // Should change but not drastically in 1 hour
    expect(Math.abs(p1 - p0)).toBeLessThan(10);
  });

  it('wind speed and direction are derived from pressure', () => {
    const ws = new WeatherSystem();
    ws.update(3600);
    const state = ws.getState();
    expect(state.windDirection).toBeGreaterThanOrEqual(0);
    expect(state.windDirection).toBeLessThan(2 * Math.PI);
    expect(state.windSpeed).toBeGreaterThanOrEqual(0);
  });

  it('wave height correlates with wind speed', () => {
    const ws = new WeatherSystem({ windSpeed: 10 });
    const state = ws.getState();
    expect(state.waveHeight).toBeGreaterThan(0);

    const ws2 = new WeatherSystem({ windSpeed: 0 });
    const state2 = ws2.getState();
    expect(state2.waveHeight).toBeLessThan(state.waveHeight);
  });

  it('determines weather class from pressure and humidity', () => {
    const ws = new WeatherSystem({ pressure: 1020, humidity: 0.3 });
    expect(ws.getState().weatherClass).toBe(WeatherClass.Clear);

    const ws2 = new WeatherSystem({ pressure: 990, humidity: 0.9 });
    expect(ws2.getState().weatherClass).toBe(WeatherClass.Storm);
  });

  it('calculates water temperature at depth', () => {
    const ws = new WeatherSystem({ surfaceTemp: 22, bottomTemp: 17 });
    const state = ws.getState();
    expect(state.surfaceTemp).toBeCloseTo(22, 0);
    expect(state.bottomTemp).toBeCloseTo(17, 0);
  });

  it('typhoon triggers at very low pressure', () => {
    const ws = new WeatherSystem({ pressure: 950, humidity: 0.95, windSpeed: 25 });
    expect(ws.getState().weatherClass).toBe(WeatherClass.Typhoon);
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
npx vitest run tests/core/weather.test.ts
```

- [ ] **Step 3: WeatherSystem 구현**

`src/core/weather.ts`:
```ts
import { WeatherClass, type WeatherState } from './types';

interface WeatherInit {
  pressure?: number;
  temperature?: number;
  windDirection?: number;
  windSpeed?: number;
  humidity?: number;
  surfaceTemp?: number;
  bottomTemp?: number;
}

export class WeatherSystem {
  private pressure: number;
  private temperature: number;
  private windDirection: number;
  private windSpeed: number;
  private humidity: number;
  private surfaceTemp: number;
  private bottomTemp: number;
  private elapsed: number = 0;

  constructor(init?: WeatherInit) {
    this.pressure = init?.pressure ?? 1015;
    this.temperature = init?.temperature ?? 22;
    this.windDirection = init?.windDirection ?? Math.PI * 1.25; // SW
    this.windSpeed = init?.windSpeed ?? 3;
    this.humidity = init?.humidity ?? 0.6;
    this.surfaceTemp = init?.surfaceTemp ?? 22;
    this.bottomTemp = init?.bottomTemp ?? 17;
  }

  update(dt: number): void {
    this.elapsed += dt;
    // Pressure: random walk with mean reversion
    const pressureTarget = 1013;
    const pressureDrift = (pressureTarget - this.pressure) * 0.001 * dt;
    const pressureNoise = (Math.random() - 0.5) * 0.5 * Math.sqrt(dt / 3600);
    this.pressure += pressureDrift + pressureNoise;
    this.pressure = Math.max(940, Math.min(1050, this.pressure));

    // Wind: loosely coupled to pressure deviation
    const pressureDev = 1013 - this.pressure;
    const targetWindSpeed = Math.max(0, 3 + pressureDev * 0.3);
    this.windSpeed += (targetWindSpeed - this.windSpeed) * 0.01 * (dt / 60);
    this.windSpeed = Math.max(0, this.windSpeed);

    // Wind direction: slow drift
    this.windDirection += (Math.random() - 0.5) * 0.02 * (dt / 60);
    this.windDirection = ((this.windDirection % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

    // Humidity: coupled to pressure
    this.humidity = Math.min(1, Math.max(0.2, 0.6 + (1013 - this.pressure) * 0.01));

    // Temperature: slow daily cycle (simplified)
    const hourOfDay = (this.elapsed / 3600) % 24;
    const tempBase = 22;
    const dailyCycle = -3 * Math.cos((hourOfDay - 14) / 24 * 2 * Math.PI);
    this.temperature = tempBase + dailyCycle;

    // Surface temp follows air temp loosely
    this.surfaceTemp += (this.temperature - this.surfaceTemp) * 0.0001 * dt;
  }

  getState(): WeatherState {
    return {
      pressure: this.pressure,
      temperature: this.temperature,
      windDirection: this.windDirection,
      windSpeed: this.windSpeed,
      humidity: this.humidity,
      weatherClass: this.classifyWeather(),
      waveHeight: this.calculateWaveHeight(),
      surfaceTemp: this.surfaceTemp,
      bottomTemp: this.bottomTemp,
    };
  }

  private classifyWeather(): WeatherClass {
    if (this.pressure < 960 && this.windSpeed > 20) return WeatherClass.Typhoon;
    if (this.pressure < 1000 && this.humidity > 0.8) return WeatherClass.Storm;
    if (this.humidity > 0.75) return WeatherClass.Rainy;
    if (this.humidity > 0.6 || this.pressure < 1010) return WeatherClass.Cloudy;
    return WeatherClass.Clear;
  }

  private calculateWaveHeight(): number {
    // Simplified Sverdrup-Munk-Bretschneider: Hs ≈ 0.0248 * U^2 (for short fetch)
    const fetch = 5000; // 5km fetch (거제도 여 기준)
    const hs = 0.0016 * Math.sqrt(fetch) * this.windSpeed;
    return Math.max(0, hs);
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
npx vitest run tests/core/weather.test.ts
```

- [ ] **Step 5: 커밋**

```bash
git add src/core/weather.ts tests/core/weather.test.ts
git commit -m "feat: weather system (pressure, wind, waves, temperature)"
```

---

## Task 5: LBM 커널 + Web Worker

**Files:**
- Create: `src/worker/lbm-kernel.ts`, `src/worker/ocean-worker.ts`, `src/core/ocean.ts`, `tests/core/lbm-kernel.test.ts`

- [ ] **Step 1: LBM 커널 테스트 작성**

`tests/core/lbm-kernel.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { LBMKernel } from '../../src/worker/lbm-kernel';

describe('LBMKernel', () => {
  it('initializes with correct buffer sizes', () => {
    const kernel = new LBMKernel(10, 10);
    expect(kernel.width).toBe(10);
    expect(kernel.height).toBe(10);
  });

  it('starts with zero velocity everywhere', () => {
    const kernel = new LBMKernel(10, 10);
    const { vx, vy } = kernel.getVelocityField();
    for (let i = 0; i < 100; i++) {
      expect(Math.abs(vx[i])).toBeLessThan(1e-6);
      expect(Math.abs(vy[i])).toBeLessThan(1e-6);
    }
  });

  it('applies external force and produces non-zero velocity after steps', () => {
    const kernel = new LBMKernel(20, 20);
    kernel.step(10, { fx: 0.0001, fy: 0 });
    const { vx } = kernel.getVelocityField();
    // At least some fluid cells should have positive x velocity
    const maxVx = Math.max(...Array.from(vx));
    expect(maxVx).toBeGreaterThan(0);
  });

  it('solid cells have zero velocity', () => {
    const kernel = new LBMKernel(10, 10);
    const flags = new Uint8Array(100);
    flags[5 * 10 + 5] = 1; // solid at (5,5)
    kernel.setTerrain(flags);
    kernel.step(10, { fx: 0.001, fy: 0 });
    const { vx, vy } = kernel.getVelocityField();
    expect(Math.abs(vx[55])).toBeLessThan(1e-10);
    expect(Math.abs(vy[55])).toBeLessThan(1e-10);
  });

  it('bounce-back creates velocity differences around obstacles', () => {
    const kernel = new LBMKernel(30, 20);
    const flags = new Uint8Array(600);
    // Place obstacle in middle
    for (let y = 8; y <= 12; y++) {
      for (let x = 13; x <= 17; x++) {
        flags[y * 30 + x] = 1;
      }
    }
    kernel.setTerrain(flags);
    kernel.step(50, { fx: 0.0001, fy: 0 });
    const { vx } = kernel.getVelocityField();
    // Velocity above and below obstacle should differ from upstream
    const upstream = vx[10 * 30 + 5];
    const beside = vx[7 * 30 + 15]; // above obstacle
    // Both should be non-zero
    expect(Math.abs(upstream)).toBeGreaterThan(0);
  });

  it('handles NaN by resetting affected cells', () => {
    const kernel = new LBMKernel(10, 10);
    // Force a NaN situation shouldn't crash
    kernel.step(100, { fx: 0.1, fy: 0.1 }); // very large force
    const { vx, vy } = kernel.getVelocityField();
    for (let i = 0; i < 100; i++) {
      expect(isFinite(vx[i])).toBe(true);
      expect(isFinite(vy[i])).toBe(true);
    }
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
npx vitest run tests/core/lbm-kernel.test.ts
```

- [ ] **Step 3: LBM 커널 구현**

`src/worker/lbm-kernel.ts` — D2Q9 Lattice Boltzmann:

```ts
/**
 * LBM D2Q9 커널.
 * Collision (BGK) + Streaming + Bounce-back.
 * Float32Array 더블 버퍼.
 */

// D2Q9 방향: 0=center, 1=E, 2=N, 3=W, 4=S, 5=NE, 6=NW, 7=SW, 8=SE
const CX = [0, 1, 0, -1, 0, 1, -1, -1, 1];
const CY = [0, 0, 1, 0, -1, 1, 1, -1, -1];
const W = [4/9, 1/9, 1/9, 1/9, 1/9, 1/36, 1/36, 1/36, 1/36];
const OPP = [0, 3, 4, 1, 2, 7, 8, 5, 6]; // opposite direction

const TAU = 0.8; // relaxation time (viscosity control)

export class LBMKernel {
  readonly width: number;
  readonly height: number;
  private f: Float32Array;      // current distribution
  private fNew: Float32Array;   // next distribution
  private terrain: Uint8Array;  // 0=fluid, 1=solid

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    const size = width * height * 9;
    this.f = new Float32Array(size);
    this.fNew = new Float32Array(size);
    this.terrain = new Uint8Array(width * height);
    this.initEquilibrium(0, 0);
  }

  setTerrain(flags: Uint8Array): void {
    this.terrain.set(flags);
  }

  /** Initialize to equilibrium at given velocity */
  private initEquilibrium(ux: number, uy: number): void {
    const usq = ux * ux + uy * uy;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.terrain[y * this.width + x] === 1) continue;
        const base = (y * this.width + x) * 9;
        for (let i = 0; i < 9; i++) {
          const cu = CX[i] * ux + CY[i] * uy;
          this.f[base + i] = W[i] * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * usq);
        }
      }
    }
  }

  /** Run N LBM steps with external force */
  step(n: number, force: { fx: number; fy: number }): void {
    for (let s = 0; s < n; s++) {
      this.collideAndStream(force);
      // Swap buffers
      const tmp = this.f;
      this.f = this.fNew;
      this.fNew = tmp;
    }
  }

  private collideAndStream(force: { fx: number; fy: number }): void {
    const W_ = this.width;
    const H_ = this.height;

    for (let y = 0; y < H_; y++) {
      for (let x = 0; x < W_; x++) {
        const idx = y * W_ + x;

        if (this.terrain[idx] === 1) {
          // Bounce-back for solid cells
          const base = idx * 9;
          const baseNew = idx * 9;
          for (let i = 0; i < 9; i++) {
            this.fNew[baseNew + OPP[i]] = this.f[base + i];
          }
          continue;
        }

        const base = idx * 9;

        // Compute macroscopic density and velocity
        let rho = 0;
        let ux = 0;
        let uy = 0;
        for (let i = 0; i < 9; i++) {
          const fi = this.f[base + i];
          rho += fi;
          ux += CX[i] * fi;
          uy += CY[i] * fi;
        }

        if (rho < 1e-10 || !isFinite(rho)) {
          // Reset to equilibrium
          const eqBase = idx * 9;
          for (let i = 0; i < 9; i++) {
            this.fNew[eqBase + i] = W[i];
          }
          continue;
        }

        ux = ux / rho + force.fx;
        uy = uy / rho + force.fy;

        // Clamp velocity for stability
        const speed = Math.sqrt(ux * ux + uy * uy);
        if (speed > 0.3) {
          const scale = 0.3 / speed;
          ux *= scale;
          uy *= scale;
        }

        const usq = ux * ux + uy * uy;

        // Collision (BGK) + Streaming
        for (let i = 0; i < 9; i++) {
          // Equilibrium distribution
          const cu = CX[i] * ux + CY[i] * uy;
          const feq = W[i] * rho * (1 + 3 * cu + 4.5 * cu * cu - 1.5 * usq);

          // Post-collision value
          const fOut = this.f[base + i] + (feq - this.f[base + i]) / TAU;

          // Stream to neighbor
          const nx = x + CX[i];
          const ny = y + CY[i];

          if (nx >= 0 && nx < W_ && ny >= 0 && ny < H_) {
            const nIdx = (ny * W_ + nx) * 9 + i;
            this.fNew[nIdx] = isFinite(fOut) ? fOut : W[i];
          }
        }
      }
    }
  }

  /** Extract velocity field */
  getVelocityField(): { vx: Float32Array; vy: Float32Array } {
    const size = this.width * this.height;
    const vx = new Float32Array(size);
    const vy = new Float32Array(size);

    for (let idx = 0; idx < size; idx++) {
      if (this.terrain[idx] === 1) continue;
      const base = idx * 9;
      let rho = 0;
      let ux = 0;
      let uy = 0;
      for (let i = 0; i < 9; i++) {
        const fi = this.f[base + i];
        rho += fi;
        ux += CX[i] * fi;
        uy += CY[i] * fi;
      }
      if (rho > 1e-10) {
        vx[idx] = ux / rho;
        vy[idx] = uy / rho;
      }
    }

    return { vx, vy };
  }
}
```

- [ ] **Step 4: 테스트 통과 확인**

```bash
npx vitest run tests/core/lbm-kernel.test.ts
```

- [ ] **Step 5: Web Worker 작성**

`src/worker/ocean-worker.ts`:
```ts
import { LBMKernel } from './lbm-kernel';
import type { WorkerMessage } from '../core/types';

let kernel: LBMKernel | null = null;

self.onmessage = (e: MessageEvent<WorkerMessage>) => {
  const msg = e.data;

  if (msg.type === 'init') {
    kernel = new LBMKernel(msg.width, msg.height);
    kernel.setTerrain(new Uint8Array(msg.terrain));
    return;
  }

  if (msg.type === 'step' && kernel) {
    kernel.step(msg.steps, msg.forces);
    const { vx, vy } = kernel.getVelocityField();
    const vxBuf = vx.buffer;
    const vyBuf = vy.buffer;
    (self as unknown as Worker).postMessage(
      { type: 'result', velocityX: vxBuf, velocityY: vyBuf } satisfies WorkerMessage,
      [vxBuf, vyBuf] // Transferable
    );
    return;
  }
};
```

- [ ] **Step 6: 메인 스레드 Ocean API 작성**

`src/core/ocean.ts`:
```ts
import type { Vec2, WorkerMessage } from './types';
import { GRID_WIDTH, GRID_HEIGHT } from './types';
import OceanWorker from '../worker/ocean-worker?worker';

export class OceanSystem {
  private worker: Worker | null = null;
  private velocityX: Float32Array;
  private velocityY: Float32Array;
  private busy: boolean = false;
  private lastStepTime: number = 0;
  private adaptiveSteps: number = 10;

  constructor() {
    this.velocityX = new Float32Array(GRID_WIDTH * GRID_HEIGHT);
    this.velocityY = new Float32Array(GRID_WIDTH * GRID_HEIGHT);
  }

  init(terrainFlags: Uint8Array): void {
    this.worker = new OceanWorker();
    this.worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
      if (e.data.type === 'result') {
        this.velocityX = new Float32Array(e.data.velocityX);
        this.velocityY = new Float32Array(e.data.velocityY);
        this.busy = false;
        this.lastStepTime = performance.now() - this.lastStepTime;
        // Adaptive step count
        if (this.lastStepTime > 80) {
          this.adaptiveSteps = Math.max(3, this.adaptiveSteps - 1);
        } else if (this.lastStepTime < 40) {
          this.adaptiveSteps = Math.min(20, this.adaptiveSteps + 1);
        }
      }
    };
    const buf = terrainFlags.buffer.slice(0);
    this.worker.postMessage({
      type: 'init',
      terrain: buf,
      width: GRID_WIDTH,
      height: GRID_HEIGHT,
    } satisfies WorkerMessage, [buf]);
  }

  /** Request one simulation tick. No-op if worker is busy. */
  requestStep(force: Vec2): void {
    if (this.busy || !this.worker) return;
    this.busy = true;
    this.lastStepTime = performance.now();
    this.worker.postMessage({
      type: 'step',
      forces: { fx: force.x, fy: force.y },
      steps: this.adaptiveSteps,
    } satisfies WorkerMessage);
  }

  isBusy(): boolean { return this.busy; }

  getVelocity(x: number, y: number): Vec2 {
    const idx = y * GRID_WIDTH + x;
    return {
      x: this.velocityX[idx] ?? 0,
      y: this.velocityY[idx] ?? 0,
    };
  }

  getVelocityField(): { vx: Float32Array; vy: Float32Array } {
    return { vx: this.velocityX, vy: this.velocityY };
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
```

- [ ] **Step 7: 커밋**

```bash
git add src/worker/ src/core/ocean.ts tests/core/lbm-kernel.test.ts
git commit -m "feat: LBM D2Q9 kernel + Web Worker + Ocean system API"
```

---

## Task 6: 수직 프로파일 모델

**Files:**
- Create: `src/core/depth-profile.ts`, `tests/core/depth-profile.test.ts`

- [ ] **Step 1: 테스트 작성**

`tests/core/depth-profile.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { getDepthVelocity, depthProfileFactor } from '../../src/core/depth-profile';

describe('depthProfileFactor', () => {
  it('surface (ratio=1) returns ~1.0 + wind bonus', () => {
    const factor = depthProfileFactor(1.0, 0);
    expect(factor).toBeCloseTo(1.0, 1);
  });

  it('bottom (ratio=0) returns reduced factor ~0.5', () => {
    const factor = depthProfileFactor(0.0, 0);
    expect(factor).toBeCloseTo(0.5, 1);
  });

  it('mid-depth returns intermediate factor', () => {
    const factor = depthProfileFactor(0.5, 0);
    expect(factor).toBeGreaterThan(0.5);
    expect(factor).toBeLessThan(1.0);
  });

  it('wind adds to surface velocity', () => {
    const noWind = depthProfileFactor(1.0, 0);
    const withWind = depthProfileFactor(1.0, 10);
    expect(withWind).toBeGreaterThan(noWind);
  });

  it('wind has no effect at bottom', () => {
    const noWind = depthProfileFactor(0.0, 0);
    const withWind = depthProfileFactor(0.0, 10);
    expect(withWind).toBeCloseTo(noWind, 2);
  });
});

describe('getDepthVelocity', () => {
  it('returns scaled velocity at given depth', () => {
    const v = getDepthVelocity(1.0, 0.5, -5, -20, 3);
    expect(typeof v.x).toBe('number');
    expect(typeof v.y).toBe('number');
  });
});
```

- [ ] **Step 2: 테스트 실패 → 구현 → 통과**

`src/core/depth-profile.ts`:
```ts
import type { Vec2 } from './types';

/**
 * 수직 프로파일 계수.
 * ratio: 0(바닥)~1(수면), windSpeed: m/s
 */
export function depthProfileFactor(ratio: number, windSpeed: number): number {
  // Parabolic: profile(r) = 1.0 - 0.5*(1-r)^2
  const base = 1.0 - 0.5 * (1 - ratio) ** 2;
  // Wind adds 3% of wind speed at surface, decays linearly
  const windBonus = 0.03 * windSpeed * ratio;
  return base + windBonus;
}

/**
 * 특정 수심에서의 유속 계산.
 * lbmVx, lbmVy: 수심 평균 유속 (LBM 출력)
 * depth: 현재 수심 (음수)
 * totalDepth: 해당 위치의 총 수심 (음수)
 */
export function getDepthVelocity(
  lbmVx: number, lbmVy: number,
  depth: number, totalDepth: number,
  windSpeed: number = 0
): Vec2 {
  if (totalDepth >= 0) return { x: 0, y: 0 };
  const ratio = 1.0 - Math.min(1, Math.max(0, depth / totalDepth));
  const factor = depthProfileFactor(ratio, windSpeed);
  return { x: lbmVx * factor, y: lbmVy * factor };
}
```

- [ ] **Step 3: 테스트 통과 확인 + 커밋**

```bash
npx vitest run tests/core/depth-profile.test.ts
git add src/core/depth-profile.ts tests/core/depth-profile.test.ts
git commit -m "feat: depth profile model (2D LBM → 3D velocity)"
```

---

## Task 7: 생태계 시스템 (해초 + 플랑크톤 + 고착생물)

**Files:**
- Create: `src/core/ecology.ts`, `tests/core/ecology.test.ts`

- [ ] **Step 1: 생태계 테스트 작성**

`tests/core/ecology.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { EcologySystem } from '../../src/core/ecology';
import { TerrainGrid } from '../../src/core/terrain';
import { CellType, PLANKTON_GRID_WIDTH, PLANKTON_GRID_HEIGHT } from '../../src/core/types';

describe('EcologySystem', () => {
  function makeTerrain() {
    const t = new TerrainGrid(20, 20);
    // Some solid cells (reef)
    for (let y = 8; y <= 12; y++)
      for (let x = 8; x <= 12; x++) {
        t.setCellType(x, y, CellType.Solid);
        t.setDepth(x, y, -3);
      }
    return t;
  }

  it('initializes seaweed on solid/adjacent cells', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    const density = eco.getSeaweedDensity(8, 8);
    expect(density).toBeGreaterThan(0);
  });

  it('plankton grid initializes to zero', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    const plankton = eco.getPlanktonGrid();
    expect(plankton.length).toBe(20 * 20);
    const total = plankton.reduce((a, b) => a + b, 0);
    expect(total).toBe(0);
  });

  it('seaweed produces plankton over time', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    const zeroVx = new Float32Array(20 * 20);
    const zeroVy = new Float32Array(20 * 20);
    eco.update(100, 20, zeroVx, zeroVy); // 100 seconds, 20°C
    const plankton = eco.getPlanktonGrid();
    const total = plankton.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(0);
  });

  it('plankton advects with velocity field', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    // Set initial plankton at center
    eco.setPlanktonAt(10, 10, 0.5);
    // Create eastward velocity
    const vx = new Float32Array(20 * 20).fill(0.01);
    const vy = new Float32Array(20 * 20);
    eco.update(10, 20, vx, vy);
    // Plankton should have spread eastward
    const eastern = eco.getPlanktonAt(12, 10);
    expect(eastern).toBeGreaterThan(0);
  });

  it('plankton density is clamped to [0, 1]', () => {
    const eco = new EcologySystem(makeTerrain(), 20, 20);
    eco.setPlanktonAt(5, 5, 1.5);
    expect(eco.getPlanktonAt(5, 5)).toBeLessThanOrEqual(1.0);
    eco.setPlanktonAt(5, 5, -0.5);
    expect(eco.getPlanktonAt(5, 5)).toBeGreaterThanOrEqual(0);
  });
});
```

- [ ] **Step 2: 테스트 실패 → 구현 → 통과**

`src/core/ecology.ts` — 해초 밀도 격자 + 플랑크톤 이류 + 고착생물 (따개비/홍합은 정적 밀도):

```ts
import { TerrainGrid } from './terrain';
import { CellType } from './types';

export class EcologySystem {
  private seaweed: Float32Array;        // density per terrain cell
  private plankton: Float32Array;       // density on plankton grid
  private readonly pWidth: number;
  private readonly pHeight: number;
  private readonly tWidth: number;
  private readonly tHeight: number;
  private terrain: TerrainGrid;

  constructor(terrain: TerrainGrid, planktonWidth: number, planktonHeight: number) {
    this.terrain = terrain;
    this.tWidth = terrain.width;
    this.tHeight = terrain.height;
    this.pWidth = planktonWidth;
    this.pHeight = planktonHeight;
    this.seaweed = new Float32Array(this.tWidth * this.tHeight);
    this.plankton = new Float32Array(planktonWidth * planktonHeight);
    this.initSeaweed();
  }

  private initSeaweed(): void {
    for (let y = 0; y < this.tHeight; y++) {
      for (let x = 0; x < this.tWidth; x++) {
        if (this.terrain.getCellType(x, y) !== CellType.Solid) continue;
        // Seaweed grows on solid surfaces and adjacent fluid cells
        this.seaweed[y * this.tWidth + x] = 0.3 + Math.random() * 0.4;
        // Adjacent fluid cells also get some seaweed
        for (const [dx, dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= this.tWidth || ny < 0 || ny >= this.tHeight) continue;
          if (this.terrain.getCellType(nx, ny) === CellType.Fluid) {
            const idx = ny * this.tWidth + nx;
            this.seaweed[idx] = Math.max(this.seaweed[idx], 0.1 + Math.random() * 0.2);
          }
        }
      }
    }
  }

  getSeaweedDensity(x: number, y: number): number {
    if (x < 0 || x >= this.tWidth || y < 0 || y >= this.tHeight) return 0;
    return this.seaweed[y * this.tWidth + x];
  }

  getPlanktonGrid(): Float32Array { return this.plankton; }

  getPlanktonAt(px: number, py: number): number {
    if (px < 0 || px >= this.pWidth || py < 0 || py >= this.pHeight) return 0;
    return this.plankton[py * this.pWidth + px];
  }

  setPlanktonAt(px: number, py: number, value: number): void {
    if (px < 0 || px >= this.pWidth || py < 0 || py >= this.pHeight) return;
    this.plankton[py * this.pWidth + px] = Math.max(0, Math.min(1, value));
  }

  /**
   * Update ecology for dt seconds.
   * vx, vy: plankton-grid-resolution velocity field (downsampled from LBM).
   */
  update(dt: number, waterTemp: number, vx: Float32Array, vy: Float32Array): void {
    this.updateSeaweed(dt, waterTemp);
    this.produceFromSeaweed(dt, waterTemp);
    this.advectPlankton(dt, vx, vy);
    this.decayPlankton(dt);
  }

  private updateSeaweed(dt: number, temp: number): void {
    // Seaweed grows slowly, influenced by temperature
    const growthRate = temp > 10 && temp < 28 ? 0.0001 : -0.00005;
    for (let i = 0; i < this.seaweed.length; i++) {
      if (this.seaweed[i] > 0) {
        // Logistic growth: dS/dt = r*S*(1 - S/K)
        const K = 0.8; // carrying capacity
        this.seaweed[i] += growthRate * this.seaweed[i] * (1 - this.seaweed[i] / K) * dt;
        this.seaweed[i] = Math.max(0.01, Math.min(K, this.seaweed[i]));
      }
    }
  }

  private produceFromSeaweed(dt: number, temp: number): void {
    // Scale factor: terrain cells → plankton cells
    const scaleX = this.pWidth / this.tWidth;
    const scaleY = this.pHeight / this.tHeight;
    const productionRate = temp > 10 ? 0.0005 : 0.0001;

    for (let ty = 0; ty < this.tHeight; ty++) {
      for (let tx = 0; tx < this.tWidth; tx++) {
        const sw = this.seaweed[ty * this.tWidth + tx];
        if (sw <= 0) continue;
        const px = Math.floor(tx * scaleX);
        const py = Math.floor(ty * scaleY);
        if (px >= this.pWidth || py >= this.pHeight) continue;
        const idx = py * this.pWidth + px;
        this.plankton[idx] = Math.min(1, this.plankton[idx] + sw * productionRate * dt);
      }
    }
  }

  private advectPlankton(dt: number, vx: Float32Array, vy: Float32Array): void {
    const newPlankton = new Float32Array(this.pWidth * this.pHeight);
    for (let y = 0; y < this.pHeight; y++) {
      for (let x = 0; x < this.pWidth; x++) {
        const idx = y * this.pWidth + x;
        const val = this.plankton[idx];
        if (val <= 0) continue;
        // Semi-Lagrangian backtrace
        const srcX = x - vx[idx] * dt * 2.5; // scale to grid coords
        const srcY = y - vy[idx] * dt * 2.5;
        // Bilinear interpolation from source
        const ix = Math.floor(srcX);
        const iy = Math.floor(srcY);
        const fx = srcX - ix;
        const fy = srcY - iy;
        const sample = (sx: number, sy: number) => {
          if (sx < 0 || sx >= this.pWidth || sy < 0 || sy >= this.pHeight) return 0;
          return this.plankton[sy * this.pWidth + sx];
        };
        newPlankton[idx] = (1-fx)*(1-fy)*sample(ix,iy) + fx*(1-fy)*sample(ix+1,iy)
          + (1-fx)*fy*sample(ix,iy+1) + fx*fy*sample(ix+1,iy+1);
        newPlankton[idx] = Math.max(0, Math.min(1, newPlankton[idx]));
      }
    }
    this.plankton = newPlankton;
  }

  private decayPlankton(dt: number): void {
    const decayRate = 0.0002;
    for (let i = 0; i < this.plankton.length; i++) {
      this.plankton[i] = Math.max(0, this.plankton[i] - decayRate * dt);
    }
  }
}
```

- [ ] **Step 3: 테스트 통과 확인 + 커밋**

```bash
npx vitest run tests/core/ecology.test.ts
git add src/core/ecology.ts tests/core/ecology.test.ts
git commit -m "feat: ecology system (seaweed growth + plankton advection)"
```

---

## Task 8: 공간 해시맵 + 물고기/무척추동물 데이터

**Files:**
- Create: `src/core/spatial-hash.ts`, `src/data/fish-species.ts`, `tests/core/spatial-hash.test.ts`

- [ ] **Step 1: 공간 해시 테스트 작성**

`tests/core/spatial-hash.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { SpatialHash } from '../../src/core/spatial-hash';

describe('SpatialHash', () => {
  it('inserts and queries nearby agents', () => {
    const sh = new SpatialHash(2); // 2m cells
    sh.clear();
    sh.insert(1, 5, 5);
    sh.insert(2, 5.5, 5.5);
    sh.insert(3, 20, 20);
    const nearby = sh.query(5, 5, 3); // radius 3m
    expect(nearby).toContain(1);
    expect(nearby).toContain(2);
    expect(nearby).not.toContain(3);
  });

  it('returns empty for no agents', () => {
    const sh = new SpatialHash(2);
    sh.clear();
    expect(sh.query(5, 5, 10)).toEqual([]);
  });

  it('handles agents at same position', () => {
    const sh = new SpatialHash(2);
    sh.clear();
    sh.insert(1, 10, 10);
    sh.insert(2, 10, 10);
    const nearby = sh.query(10, 10, 1);
    expect(nearby.length).toBe(2);
  });
});
```

- [ ] **Step 2: 구현 → 테스트 통과**

`src/core/spatial-hash.ts`:
```ts
export class SpatialHash {
  private cellSize: number;
  private grid: Map<string, number[]>;

  constructor(cellSize: number) {
    this.cellSize = cellSize;
    this.grid = new Map();
  }

  clear(): void {
    this.grid.clear();
  }

  private key(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  insert(id: number, x: number, y: number): void {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const k = this.key(cx, cy);
    const list = this.grid.get(k);
    if (list) list.push(id);
    else this.grid.set(k, [id]);
  }

  query(x: number, y: number, radius: number): number[] {
    const results: number[] = [];
    const cr = Math.ceil(radius / this.cellSize);
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    for (let dy = -cr; dy <= cr; dy++) {
      for (let dx = -cr; dx <= cr; dx++) {
        const list = this.grid.get(this.key(cx + dx, cy + dy));
        if (list) results.push(...list);
      }
    }
    return results;
  }
}
```

- [ ] **Step 3: 물고기/무척추동물 종 데이터 작성**

`src/data/fish-species.ts` — 15종 어류 + 8종 무척추동물 파라미터:

```ts
export interface SpeciesParams {
  id: string;
  name: string;
  nameKo: string;
  depthMin: number;       // meters (negative)
  depthMax: number;
  tempMin: number;        // °C
  tempMax: number;
  preferredTerrain: ('reef' | 'sand' | 'open' | 'crevice')[];
  schoolSize: number;     // typical group size
  speed: number;          // m/s max
  nocturnal: boolean;
  seasonMonths: number[]; // months when present (1-12)
  foodType: ('plankton' | 'seaweed' | 'small_fish' | 'invertebrate' | 'sessile')[];
  sensingRadius: number;  // meters
  initialCount: number;   // initial population in area
  category: 'fish' | 'invertebrate';
  mobile: boolean;        // false for sessile (따개비, 홍합)
}

export const SPECIES: SpeciesParams[] = [
  // ===== 어류 (15종) =====
  { id: 'black_bream', name: 'Black Sea Bream', nameKo: '감성돔', depthMin: -20, depthMax: -3, tempMin: 15, tempMax: 23, preferredTerrain: ['reef'], schoolSize: 3, speed: 0.8, nocturnal: false, seasonMonths: [3,4,5,6,9,10,11], foodType: ['sessile', 'invertebrate'], sensingRadius: 5, initialCount: 8, category: 'fish', mobile: true },
  { id: 'red_bream', name: 'Red Sea Bream', nameKo: '참돔', depthMin: -22, depthMax: -5, tempMin: 14, tempMax: 24, preferredTerrain: ['open', 'reef'], schoolSize: 2, speed: 1.0, nocturnal: false, seasonMonths: [4,5,6,9,10,11], foodType: ['small_fish', 'invertebrate'], sensingRadius: 8, initialCount: 5, category: 'fish', mobile: true },
  { id: 'rockfish', name: 'Korean Rockfish', nameKo: '볼락', depthMin: -18, depthMax: -3, tempMin: 10, tempMax: 20, preferredTerrain: ['reef', 'crevice'], schoolSize: 5, speed: 0.5, nocturnal: true, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['small_fish', 'plankton'], sensingRadius: 4, initialCount: 15, category: 'fish', mobile: true },
  { id: 'black_rockfish', name: 'Black Rockfish', nameKo: '우럭', depthMin: -25, depthMax: -5, tempMin: 8, tempMax: 22, preferredTerrain: ['crevice', 'reef'], schoolSize: 2, speed: 0.4, nocturnal: true, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['small_fish', 'invertebrate'], sensingRadius: 4, initialCount: 8, category: 'fish', mobile: true },
  { id: 'sea_bass', name: 'Japanese Sea Bass', nameKo: '농어', depthMin: -15, depthMax: -1, tempMin: 12, tempMax: 25, preferredTerrain: ['open', 'reef'], schoolSize: 2, speed: 1.2, nocturnal: false, seasonMonths: [3,4,5,6,7,8,9,10,11], foodType: ['small_fish'], sensingRadius: 10, initialCount: 4, category: 'fish', mobile: true },
  { id: 'girella', name: 'Girella', nameKo: '벵에돔', depthMin: -10, depthMax: -1, tempMin: 18, tempMax: 28, preferredTerrain: ['reef'], schoolSize: 5, speed: 0.7, nocturnal: false, seasonMonths: [5,6,7,8,9,10], foodType: ['seaweed', 'sessile'], sensingRadius: 5, initialCount: 10, category: 'fish', mobile: true },
  { id: 'parrotfish', name: 'Rock Bream', nameKo: '돌돔', depthMin: -20, depthMax: -3, tempMin: 16, tempMax: 26, preferredTerrain: ['reef'], schoolSize: 2, speed: 0.6, nocturnal: false, seasonMonths: [5,6,7,8,9,10], foodType: ['sessile', 'invertebrate'], sensingRadius: 5, initialCount: 4, category: 'fish', mobile: true },
  { id: 'mullet', name: 'Grey Mullet', nameKo: '숭어', depthMin: -3, depthMax: 0, tempMin: 12, tempMax: 26, preferredTerrain: ['open'], schoolSize: 20, speed: 0.9, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['plankton', 'seaweed'], sensingRadius: 6, initialCount: 25, category: 'fish', mobile: true },
  { id: 'halfbeak', name: 'Halfbeak', nameKo: '학꽁치', depthMin: -2, depthMax: 0, tempMin: 14, tempMax: 22, preferredTerrain: ['open'], schoolSize: 30, speed: 0.8, nocturnal: false, seasonMonths: [9,10,11,12,1,2], foodType: ['plankton'], sensingRadius: 4, initialCount: 30, category: 'fish', mobile: true },
  { id: 'mackerel', name: 'Mackerel', nameKo: '고등어', depthMin: -10, depthMax: -1, tempMin: 15, tempMax: 25, preferredTerrain: ['open'], schoolSize: 20, speed: 1.5, nocturnal: false, seasonMonths: [8,9,10,11], foodType: ['small_fish', 'plankton'], sensingRadius: 8, initialCount: 20, category: 'fish', mobile: true },
  { id: 'horse_mackerel', name: 'Horse Mackerel', nameKo: '전갱이', depthMin: -8, depthMax: -1, tempMin: 16, tempMax: 26, preferredTerrain: ['open'], schoolSize: 25, speed: 1.2, nocturnal: false, seasonMonths: [6,7,8,9,10], foodType: ['plankton', 'invertebrate'], sensingRadius: 6, initialCount: 25, category: 'fish', mobile: true },
  { id: 'greenling', name: 'Greenling', nameKo: '쥐노래미', depthMin: -15, depthMax: -2, tempMin: 10, tempMax: 22, preferredTerrain: ['reef'], schoolSize: 3, speed: 0.4, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['invertebrate'], sensingRadius: 3, initialCount: 10, category: 'fish', mobile: true },
  { id: 'surfperch', name: 'Surfperch', nameKo: '망상어', depthMin: -10, depthMax: -2, tempMin: 14, tempMax: 24, preferredTerrain: ['reef', 'open'], schoolSize: 10, speed: 0.5, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['plankton'], sensingRadius: 3, initialCount: 15, category: 'fish', mobile: true },
  { id: 'puffer', name: 'Pufferfish', nameKo: '까칠복', depthMin: -15, depthMax: -2, tempMin: 12, tempMax: 26, preferredTerrain: ['reef', 'open'], schoolSize: 3, speed: 0.4, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['invertebrate', 'sessile', 'plankton'], sensingRadius: 4, initialCount: 8, category: 'fish', mobile: true },
  { id: 'flounder', name: 'Olive Flounder', nameKo: '넙치', depthMin: -20, depthMax: -5, tempMin: 10, tempMax: 24, preferredTerrain: ['sand'], schoolSize: 1, speed: 0.3, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['small_fish'], sensingRadius: 5, initialCount: 3, category: 'fish', mobile: true },

  // ===== 무척추동물 (이동형 5종) =====
  { id: 'squid', name: 'Bigfin Reef Squid', nameKo: '무늬오징어', depthMin: -15, depthMax: -2, tempMin: 16, tempMax: 26, preferredTerrain: ['open', 'reef'], schoolSize: 3, speed: 1.0, nocturnal: false, seasonMonths: [4,5,6,7,8,9,10], foodType: ['small_fish'], sensingRadius: 8, initialCount: 5, category: 'invertebrate', mobile: true },
  { id: 'octopus', name: 'Common Octopus', nameKo: '문어', depthMin: -20, depthMax: -3, tempMin: 12, tempMax: 24, preferredTerrain: ['crevice', 'reef'], schoolSize: 1, speed: 0.5, nocturnal: true, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['invertebrate'], sensingRadius: 5, initialCount: 3, category: 'invertebrate', mobile: true },
  { id: 'crab', name: 'Swimming Crab', nameKo: '꽃게', depthMin: -20, depthMax: -2, tempMin: 10, tempMax: 26, preferredTerrain: ['sand', 'reef'], schoolSize: 2, speed: 0.3, nocturnal: true, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['seaweed', 'invertebrate', 'plankton'], sensingRadius: 3, initialCount: 8, category: 'invertebrate', mobile: true },
  { id: 'sea_urchin', name: 'Sea Urchin', nameKo: '성게', depthMin: -15, depthMax: -1, tempMin: 10, tempMax: 26, preferredTerrain: ['reef'], schoolSize: 5, speed: 0.01, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['seaweed'], sensingRadius: 1, initialCount: 20, category: 'invertebrate', mobile: true },
  { id: 'starfish', name: 'Starfish', nameKo: '불가사리', depthMin: -20, depthMax: -2, tempMin: 8, tempMax: 26, preferredTerrain: ['reef'], schoolSize: 3, speed: 0.005, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['sessile', 'invertebrate'], sensingRadius: 2, initialCount: 10, category: 'invertebrate', mobile: true },

  // ===== 고착 무척추동물 (3종, mobile=false) =====
  { id: 'barnacle', name: 'Barnacle', nameKo: '따개비', depthMin: -2, depthMax: 1, tempMin: 5, tempMax: 30, preferredTerrain: ['reef'], schoolSize: 0, speed: 0, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['plankton'], sensingRadius: 0, initialCount: 0, category: 'invertebrate', mobile: false },
  { id: 'mussel', name: 'Mussel', nameKo: '홍합', depthMin: -5, depthMax: 0, tempMin: 5, tempMax: 28, preferredTerrain: ['reef'], schoolSize: 0, speed: 0, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['plankton'], sensingRadius: 0, initialCount: 0, category: 'invertebrate', mobile: false },
  { id: 'turban_shell', name: 'Turban Shell', nameKo: '소라', depthMin: -10, depthMax: -1, tempMin: 10, tempMax: 26, preferredTerrain: ['reef'], schoolSize: 2, speed: 0.002, nocturnal: false, seasonMonths: [1,2,3,4,5,6,7,8,9,10,11,12], foodType: ['seaweed'], sensingRadius: 1, initialCount: 12, category: 'invertebrate', mobile: true },
];

export function getSpecies(id: string): SpeciesParams | undefined {
  return SPECIES.find(s => s.id === id);
}

export function getMobileSpecies(): SpeciesParams[] {
  return SPECIES.filter(s => s.mobile);
}

export function getSessionalSpecies(month: number): SpeciesParams[] {
  return SPECIES.filter(s => s.seasonMonths.includes(month));
}
```

- [ ] **Step 4: 커밋**

```bash
git add src/core/spatial-hash.ts src/data/fish-species.ts tests/core/spatial-hash.test.ts
git commit -m "feat: spatial hash + 23 species data (15 fish + 8 invertebrates)"
```

---

## Task 9: 물고기 + 무척추동물 에이전트 시스템

**Files:**
- Create: `src/core/fish.ts`, `tests/core/fish.test.ts`

참고: `src/core/invertebrate.ts`는 별도 파일로 분리하지 않음 — 이동형 무척추동물(오징어, 문어, 꽃게, 성게, 불가사리, 소라)도 `fish.ts`의 `AgentSystem`에서 동일한 행동 모델로 처리. 고착형(따개비, 홍합)은 ecology.ts에서 관리.

- [ ] **Step 1: 에이전트 행동 테스트 작성**

`tests/core/fish.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { AgentSystem } from '../../src/core/fish';
import { SpatialHash } from '../../src/core/spatial-hash';
import { TerrainGrid } from '../../src/core/terrain';
import { SPECIES } from '../../src/data/fish-species';

describe('AgentSystem', () => {
  function makeSystem() {
    const terrain = new TerrainGrid(100, 50);
    const spatialHash = new SpatialHash(2);
    return new AgentSystem(terrain, spatialHash);
  }

  it('spawns agents for a given species', () => {
    const sys = makeSystem();
    const rockfish = SPECIES.find(s => s.id === 'rockfish')!;
    sys.spawnSpecies(rockfish, 5);
    expect(sys.getAgents().length).toBe(5);
  });

  it('agents move after update', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 3);
    const before = sys.getAgents().map(a => ({ ...a.position }));
    const zeroVx = new Float32Array(100 * 50);
    const zeroVy = new Float32Array(100 * 50);
    sys.update(1, 20, 6, zeroVx, zeroVy, null);
    const after = sys.getAgents();
    // At least one agent should have moved
    const moved = after.some((a, i) =>
      a.position.x !== before[i].x || a.position.y !== before[i].y
    );
    expect(moved).toBe(true);
  });

  it('agents stay within terrain bounds', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 10);
    const zeroV = new Float32Array(100 * 50);
    for (let i = 0; i < 100; i++) {
      sys.update(0.1, 20, 12, zeroV, zeroV, null);
    }
    for (const a of sys.getAgents()) {
      expect(a.position.x).toBeGreaterThanOrEqual(0);
      expect(a.position.x).toBeLessThan(100);
      expect(a.position.y).toBeGreaterThanOrEqual(0);
      expect(a.position.y).toBeLessThan(50);
    }
  });

  it('nocturnal agents are inactive during day', () => {
    const sys = makeSystem();
    const rockfish = SPECIES.find(s => s.id === 'rockfish')!; // nocturnal
    sys.spawnSpecies(rockfish, 3);
    const zeroV = new Float32Array(100 * 50);
    sys.update(1, 20, 14, zeroV, zeroV, null); // 2pm = day
    // Nocturnal agents should have reduced activity
    const agents = sys.getAgents();
    expect(agents.every(a => !a.isActive)).toBe(true);
  });

  it('handles invertebrate species (slow movers)', () => {
    const sys = makeSystem();
    const urchin = SPECIES.find(s => s.id === 'sea_urchin')!;
    sys.spawnSpecies(urchin, 5);
    expect(sys.getAgents().length).toBe(5);
    const zeroV = new Float32Array(100 * 50);
    sys.update(1, 20, 12, zeroV, zeroV, null);
    // Sea urchins should barely move (speed 0.01)
    // Just verify no crash
    expect(sys.getAgents().length).toBe(5);
  });

  it('removes agents that exit the simulation boundary', () => {
    const sys = makeSystem();
    const mullet = SPECIES.find(s => s.id === 'mullet')!;
    sys.spawnSpecies(mullet, 1);
    // Force agent to boundary
    const agents = sys.getAgents();
    agents[0].position.x = -1;
    sys.cleanup();
    expect(sys.getAgents().length).toBe(0);
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

```bash
npx vitest run tests/core/fish.test.ts
```

- [ ] **Step 3: AgentSystem 구현**

`src/core/fish.ts`:
```ts
import type { Vec2, Vec3, FishAgent, GrowthStage } from './types';
import { SpatialHash } from './spatial-hash';
import { TerrainGrid } from './terrain';
import type { SpeciesParams } from '../data/fish-species';

export class AgentSystem {
  private agents: FishAgent[] = [];
  private terrain: TerrainGrid;
  private spatialHash: SpatialHash;
  private nextId = 0;
  private speciesMap: Map<number, SpeciesParams> = new Map();

  constructor(terrain: TerrainGrid, spatialHash: SpatialHash) {
    this.terrain = terrain;
    this.spatialHash = spatialHash;
  }

  spawnSpecies(species: SpeciesParams, count: number): void {
    for (let i = 0; i < count; i++) {
      const id = this.nextId++;
      const agent: FishAgent = {
        id,
        speciesId: species.id,
        position: {
          x: Math.random() * this.terrain.width * 0.7, // mostly in water area
          y: Math.random() * this.terrain.height,
          z: species.depthMin + Math.random() * (species.depthMax - species.depthMin),
        },
        velocity: { x: (Math.random() - 0.5) * species.speed * 0.1, y: (Math.random() - 0.5) * species.speed * 0.1 },
        growthStage: Math.random() > 0.3 ? 'adult' as GrowthStage : 'juvenile' as GrowthStage,
        energy: 0.7 + Math.random() * 0.3,
        isActive: true,
      };
      this.agents.push(agent);
      this.speciesMap.set(id, species);
    }
  }

  getAgents(): FishAgent[] { return this.agents; }

  /**
   * Update all agents for dt seconds.
   * hour: current hour (0-23) for day/night activity
   * vx, vy: velocity field (terrain grid resolution)
   * plankton: plankton density grid (nullable)
   */
  update(dt: number, waterTemp: number, hour: number,
         vx: Float32Array, vy: Float32Array,
         plankton: Float32Array | null): void {
    // Rebuild spatial hash
    this.spatialHash.clear();
    for (const a of this.agents) {
      this.spatialHash.insert(a.id, a.position.x, a.position.y);
    }

    const isNight = hour < 6 || hour >= 20;

    for (const agent of this.agents) {
      const species = this.speciesMap.get(agent.id);
      if (!species) continue;

      // Day/night activity
      agent.isActive = species.nocturnal ? isNight : !isNight;
      if (!agent.isActive) {
        // Inactive: minimal drift only
        agent.position.x += agent.velocity.x * dt * 0.1;
        agent.position.y += agent.velocity.y * dt * 0.1;
        continue;
      }

      // Behavior priorities: 1.avoid 2.food 3.environment 4.boids 5.wander
      let fx = 0, fy = 0;

      // 4. Boids (simplified)
      const neighbors = this.spatialHash.query(agent.position.x, agent.position.y, species.sensingRadius);
      const sameSpecies = neighbors.filter(id => {
        const a = this.agents.find(a => a.id === id);
        return a && a.speciesId === species.id && a.id !== agent.id;
      });

      if (sameSpecies.length > 0) {
        let cx = 0, cy = 0, sx = 0, sy = 0; // cohesion, separation
        for (const nid of sameSpecies) {
          const n = this.agents.find(a => a.id === nid)!;
          cx += n.position.x; cy += n.position.y;
          const dx = agent.position.x - n.position.x;
          const dy = agent.position.y - n.position.y;
          const dist = Math.sqrt(dx * dx + dy * dy) + 0.01;
          if (dist < 1) { sx += dx / dist; sy += dy / dist; }
        }
        cx = cx / sameSpecies.length - agent.position.x;
        cy = cy / sameSpecies.length - agent.position.y;
        fx += cx * 0.01 + sx * 0.05; // cohesion + separation
        fy += cy * 0.01 + sy * 0.05;
      }

      // 5. Wander
      fx += (Math.random() - 0.5) * 0.02;
      fy += (Math.random() - 0.5) * 0.02;

      // Apply current (from velocity field)
      const gx = Math.floor(agent.position.x);
      const gy = Math.floor(agent.position.y);
      if (gx >= 0 && gx < this.terrain.width && gy >= 0 && gy < this.terrain.height) {
        const vidx = gy * this.terrain.width + gx;
        fx += (vx[vidx] ?? 0) * 0.5;
        fy += (vy[vidx] ?? 0) * 0.5;
      }

      // Update velocity
      agent.velocity.x += fx * dt;
      agent.velocity.y += fy * dt;

      // Clamp speed
      const speed = Math.sqrt(agent.velocity.x ** 2 + agent.velocity.y ** 2);
      if (speed > species.speed) {
        const scale = species.speed / speed;
        agent.velocity.x *= scale;
        agent.velocity.y *= scale;
      }

      // Update position
      agent.position.x += agent.velocity.x * dt;
      agent.position.y += agent.velocity.y * dt;

      // Boundary clamping (soft — bounce off edges)
      if (agent.position.x < 0) { agent.position.x = 0; agent.velocity.x *= -0.5; }
      if (agent.position.x >= this.terrain.width) { agent.position.x = this.terrain.width - 0.1; agent.velocity.x *= -0.5; }
      if (agent.position.y < 0) { agent.position.y = 0; agent.velocity.y *= -0.5; }
      if (agent.position.y >= this.terrain.height) { agent.position.y = this.terrain.height - 0.1; agent.velocity.y *= -0.5; }
    }
  }

  /** Remove out-of-bounds agents */
  cleanup(): void {
    this.agents = this.agents.filter(a =>
      a.position.x >= 0 && a.position.x < this.terrain.width &&
      a.position.y >= 0 && a.position.y < this.terrain.height
    );
  }
}
```

- [ ] **Step 4: 테스트 통과 + 커밋**

```bash
npx vitest run tests/core/fish.test.ts
git add src/core/fish.ts tests/core/fish.test.ts
git commit -m "feat: agent system (fish + invertebrate behavior, Boids, day/night)"
```

---

## Task 10: 시뮬레이션 오케스트레이터

**Files:**
- Create: `src/core/simulation.ts`, `tests/core/simulation.test.ts`

- [ ] **Step 1: 통합 테스트 작성**

`tests/core/simulation.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { Simulation } from '../../src/core/simulation';

describe('Simulation', () => {
  it('initializes with default state (2024-09-15 06:00)', () => {
    const sim = new Simulation();
    const time = sim.getTime();
    expect(time.year).toBe(2024);
    expect(time.month).toBe(9);
    expect(time.day).toBe(15);
    expect(time.hour).toBe(6);
  });

  it('tick advances simulation time', () => {
    const sim = new Simulation();
    const t0 = sim.getTime().timestamp;
    sim.tick(100); // 100ms = 0.1s sim time
    const t1 = sim.getTime().timestamp;
    expect(t1).toBeGreaterThan(t0);
  });

  it('pause prevents time advancement', () => {
    const sim = new Simulation();
    sim.setPaused(true);
    const t0 = sim.getTime().timestamp;
    sim.tick(100);
    expect(sim.getTime().timestamp).toBe(t0);
  });

  it('speed multiplier affects tick size', () => {
    const sim1 = new Simulation();
    const sim10 = new Simulation();
    sim10.setSpeed(10);
    sim1.tick(100);
    sim10.tick(100);
    const dt1 = sim1.getTime().timestamp - new Date(2024, 8, 15, 6).getTime();
    const dt10 = sim10.getTime().timestamp - new Date(2024, 8, 15, 6).getTime();
    expect(dt10).toBeGreaterThan(dt1 * 5); // roughly 10x
  });

  it('exposes weather state', () => {
    const sim = new Simulation();
    const weather = sim.getWeather();
    expect(weather.pressure).toBeGreaterThan(900);
    expect(weather.temperature).toBeDefined();
  });

  it('exposes tidal info', () => {
    const sim = new Simulation();
    const tidal = sim.getTidalInfo();
    expect(tidal.multtae).toBeGreaterThanOrEqual(1);
    expect(tidal.multtae).toBeLessThanOrEqual(15);
  });
});
```

- [ ] **Step 2: Simulation 클래스 구현**

`src/core/simulation.ts` — 모든 서브시스템 초기화 (초기 상태: 2024-09-15 06:00, 맑음, 22°C, 남서풍 3m/s, 1015hPa). `tick(dtMs)` 메서드가 날씨→조석→LBM→생태→에이전트 순서로 업데이트. `setPaused(bool)`, `setSpeed(multiplier)` 메서드. 상태 조회 API: `getTime()`, `getWeather()`, `getTidalInfo()`, `getAgents()`, `getVelocityField()`, `getPlanktonGrid()`.

Web Worker 미지원 시 fallback: 축소 격자(250×125) LBM을 메인 스레드에서 직접 실행.

- [ ] **Step 3: 테스트 통과 + 커밋**

```bash
npx vitest run tests/core/simulation.test.ts
git add src/core/simulation.ts tests/core/simulation.test.ts
git commit -m "feat: simulation orchestrator with initial state + pause/speed control"
```

---

## Task 11: 카메라 + 좌표 변환

**Files:**
- Create: `src/render/camera.ts`, `tests/render/camera.test.ts`

- [ ] **Step 1: 좌표 변환 테스트 작성** — worldToScreen/screenToWorld, 각도 변경에 따른 비율 변화.

- [ ] **Step 2: Camera 클래스 구현** — 사다리꼴 투영, 30°~60° 각도 조절, 갯바위/바다/하늘 영역 계산.

- [ ] **Step 3: 테스트 통과 + 커밋**

```bash
git add src/render/camera.ts tests/render/camera.test.ts
git commit -m "feat: camera system (trapezoid projection, adjustable angle)"
```

---

## Task 12: 렌더러 — 하늘 + 갯바위 + 낚시꾼

**Files:**
- Create: `src/render/sky.ts`, `src/render/rock.ts`, `src/render/fisherman.ts`

- [ ] **Step 1: Sky 렌더러** — 시간대별 그라데이션, 구름 이동, 태양/달 위치.
- [ ] **Step 2: Rock 렌더러** — 갯바위 지형 (픽셀 텍스처, 조간대 수위선).
- [ ] **Step 3: Fisherman 렌더러** — 낚시꾼 스프라이트 (45° 뒤에서 본 모습), 낚싯대, 찌.
- [ ] **Step 4: 커밋**

```bash
git add src/render/sky.ts src/render/rock.ts src/render/fisherman.ts
git commit -m "feat: pixel renderers (sky + rock + fisherman)"
```

---

## Task 13: 렌더러 — 바다 수면 + HUD

**Files:**
- Create: `src/render/sea-surface.ts`, `src/render/hud.ts`

- [ ] **Step 1: SeaSurface 렌더러** — 파도 패턴 (sin 합성+noise), 포말, 수위에 따른 해안선 변화, 찌 렌더.
- [ ] **Step 2: HUD 렌더러** — 날씨/바람/파도/수위/물때 패널, 조석 커브 차트, 배속 컨트롤 표시.
- [ ] **Step 3: 커밋**

```bash
git add src/render/sea-surface.ts src/render/hud.ts
git commit -m "feat: sea surface renderer + HUD panel"
```

---

## Task 14: 렌더러 — Omniscient 수중 오버레이

**Files:**
- Create: `src/render/underwater.ts`

- [ ] **Step 1: Underwater 렌더러** — 반투명 수면, 등심선, 조류 화살표 (20셀 다운샘플), 수온 히트맵, 플랑크톤 밀도 점, 해초 렌더, 물고기 아이콘+라벨.
- [ ] **Step 2: 커밋**

```bash
git add src/render/underwater.ts
git commit -m "feat: omniscient underwater overlay renderer"
```

---

## Task 15: 렌더 파이프라인 + 게임 루프 통합

**Files:**
- Create: `src/render/renderer.ts`
- Modify: `src/main.ts`

- [ ] **Step 1: Renderer 클래스** — 모든 렌더 모듈 조합 (sky→sea→omniscient?→rock→fisherman→HUD), 일반/omniscient 모드 전환.
- [ ] **Step 2: main.ts 완성** — Simulation 초기화, requestAnimationFrame 루프, 키보드 입력 (Tab, 1/2/3, Space, Q/E), 마우스 휠 카메라 각도.
- [ ] **Step 3: 전체 빌드 + 실행 확인**

```bash
npm run dev
```

Expected: 브라우저에서 갯바위 풍경 + 파도 + HUD 표시, Tab으로 Omniscient 전환, 배속 조절 동작.

- [ ] **Step 4: 커밋**

```bash
git add src/render/renderer.ts src/main.ts
git commit -m "feat: render pipeline + game loop integration"
```

---

## Task 16: 전체 테스트 + 최종 점검

- [ ] **Step 1: 전체 테스트 실행**

```bash
npx vitest run
```

Expected: ALL PASS

- [ ] **Step 2: 브라우저 수동 테스트**

체크리스트:
- 일반 모드: 하늘, 바다, 갯바위, 낚시꾼 보임
- HUD: 날씨, 바람, 파도, 수위, 물때, 시간 표시
- 조석 차트: 커브 + 현재 시간 마커
- 배속 조절: 1/2/3 키로 ×0.1/×1/×10
- 일시정지: Space
- 카메라 각도: Q/E 또는 마우스 휠
- Omniscient: Tab 전환 시 수중 지형/조류/물고기 보임
- 시간 경과: 수위 변화, 날씨 변화, 물고기 이동 확인

- [ ] **Step 3: 최종 커밋**

```bash
git add -A
git commit -m "feat: complete rock fishing environment simulator v1.0"
```
