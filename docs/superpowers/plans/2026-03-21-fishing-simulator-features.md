# 갯바위 시뮬레이터 기능 확장 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 낚시 시뮬레이터를 "관찰 전용"에서 "실제 낚시 가능한 시뮬레이터"로 확장. 캐스팅→입질→챔질→파이팅→랜딩 플로우, 사운드, 조석 시각화, 물고기 활성도, 전략 도구, 어종 도감을 구현.

**Architecture:** 기존 Simulation 엔진 위에 FishingMechanics 상태 머신 추가. Web Audio API로 사운드, HUD 확장으로 전략/도감 UI. 모든 신규 기능은 기존 시스템의 public API만 사용하여 결합도 최소화.

**Tech Stack:** TypeScript, Three.js, Web Audio API, Vitest

---

## 기능 목록 (7개 태스크)

| # | 기능 | 핵심 내용 |
|---|------|----------|
| 1 | 조석 수면 시각화 | 수면 높이가 실제 조석에 따라 오르내림 |
| 2 | 물고기 수면 활동 | 물고기 점프/물보라, 입질 징후 |
| 3 | 낚시 메카닉 | 캐스팅→대기→입질→챔질→파이팅→랜딩 전체 플로우 |
| 4 | 사운드 시스템 | 파도/바람/새/릴/입질 효과음 (Web Audio) |
| 5 | 전략 도구 | 물때표, 최적 시간대, 미끼 추천 |
| 6 | 어종 도감 | 23종 정보, 잡은 기록, 수집률 |
| 7 | 낚시 기록 | 세션 통계, 잡은 물고기 로그 |

---

## Task 1: 조석 수면 시각화

**목표:** `TidalInfo.waterLevel` 값에 따라 3D 수면(WaterSystem)의 Y 위치가 ±2m 범위에서 실제로 오르내림. 갯바위 해안선이 물에 잠기거나 드러남.

**Files:**
- Modify: `src/render3d/water-system.ts` — 수면 Y 오프셋 추가
- Modify: `src/main.ts` — waterLevel 전달
- Test: `tests/water-tidal.test.ts` (신규)

- [ ] **Step 1: water-system에 setWaterLevel(level) 메서드 추가**

`water-system.ts`의 `update()` 메서드에서 mesh의 Y position을 `waterLevel`에 따라 조정.

```typescript
// water-system.ts에 추가
private waterLevel = 0;
setWaterLevel(level: number): void { this.waterLevel = level; }
// update() 내부에서:
this.mesh.position.y = this.waterLevel;
```

- [ ] **Step 2: main.ts에서 매 프레임 waterLevel 전달**

```typescript
// game loop에서 tidal 정보 가져온 후:
waterSystem.setWaterLevel(tidal.waterLevel);
```

- [ ] **Step 3: 테스트 작성 — 수면 높이가 조석에 연동되는지**

```typescript
// tests/water-tidal.test.ts
describe('Water tidal visualization', () => {
  it('should track water level from tidal system', () => {
    // waterLevel이 ±2m 범위 내인지 확인
  });
});
```

- [ ] **Step 4: 테스트 실행 확인**
Run: `npx vitest run`

- [ ] **Step 5: 커밋**
```bash
git commit -m "feat: tidal water level visualization"
```

---

## Task 2: 물고기 수면 활동 (점프/물보라)

**목표:** 활성 물고기가 간헐적으로 수면으로 점프 → 물보라 파티클. 투시 모드가 아닌 일반 모드에서도 물고기 존재를 간접적으로 알 수 있음.

**Files:**
- Create: `src/render3d/surface-activity.ts` — 수면 활동 매니저
- Modify: `src/main.ts` — 활동 시스템 통합
- Test: `tests/surface-activity.test.ts`

- [ ] **Step 1: SurfaceActivity 클래스 설계**

```typescript
// src/render3d/surface-activity.ts
interface SplashEvent {
  position: THREE.Vector3;
  startTime: number;
  duration: number;
  scale: number;
}

export class SurfaceActivity {
  private splashes: SplashEvent[] = [];
  private splashMeshPool: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene) { /* 풀 초기화, 최대 10개 */ }

  /** 물고기 에이전트 중 활성인 것을 기반으로 확률적 점프 생성 */
  update(dt: number, agents: FishAgent[], waterLevel: number): void { }

  /** 스플래시 파티클 애니메이션 */
  private animateSplash(splash: SplashEvent, now: number): void { }
}
```

- [ ] **Step 2: 점프 확률 로직**

활성 물고기가 수면 근처(depth > -2m)에 있을 때:
- 기본 확률: 0.001/초/마리
- 군집(schoolSize > 10): 확률 2배
- 먹이활동 시간(dawn/dusk): 확률 3배
- 결과: 스플래시 이벤트 생성, 위치 = 물고기 위치의 수면 투영

- [ ] **Step 3: 스플래시 시각화 (파티클)**

흰색 반투명 구체 + 크기 애니메이션(커졌다 사라짐). pool 방식으로 GC 방지.

- [ ] **Step 4: main.ts 통합**

```typescript
const surfaceActivity = new SurfaceActivity(scene);
// game loop에서:
surfaceActivity.update(dtSec, simulation.getAgents(), tidal.waterLevel);
```

- [ ] **Step 5: 테스트 + 커밋**

---

## Task 3: 낚시 메카닉 (핵심 기능)

**목표:** 클릭으로 찌를 던지고, 입질을 기다리고, 챔질하고, 파이팅 후 물고기를 잡는 전체 플로우.

**Files:**
- Create: `src/core/fishing.ts` — 낚시 상태 머신
- Create: `src/render3d/fishing-visuals.ts` — 캐스팅/파이팅 시각화
- Modify: `src/main.ts` — 낚시 시스템 통합
- Modify: `src/render3d/hud-overlay.ts` — 낚시 상태 HUD
- Test: `tests/fishing.test.ts`

### 상태 머신

```
IDLE → CASTING → WAITING → NIBBLE → HOOKED → FIGHTING → LANDING → CAUGHT → IDLE
                    ↑                                      ↓
                    └──────────── (물고기 도주) ──────────────┘
```

- [ ] **Step 1: FishingState 타입 정의**

```typescript
// src/core/fishing.ts
export type FishingState =
  | 'idle'       // 대기 (캐스트 가능)
  | 'casting'    // 찌 날아가는 중 (0.5초)
  | 'waiting'    // 입질 대기
  | 'nibble'     // 입질 감지 (찌가 움직임, 1-3초 내 챔질 필요)
  | 'hooked'     // 챔질 성공, 파이팅 시작
  | 'fighting'   // 물고기와 줄다리기
  | 'landing'    // 랜딩 중 (1초)
  | 'caught'     // 잡음! 결과 표시 (3초)
  | 'escaped';   // 놓침 (2초)

export interface CaughtFish {
  speciesId: string;
  nameKo: string;
  weight: number;    // kg
  length: number;    // cm
  timestamp: number;
  locationId: string;
}
```

- [ ] **Step 2: FishingSystem 클래스 구현**

```typescript
export class FishingSystem {
  private state: FishingState = 'idle';
  private stateTimer = 0;
  private targetAgent: FishAgent | null = null;
  private hookPosition: Vec3 = { x: 0, y: 0, z: 0 };
  private tensionLevel = 0;      // 0-1, 줄 장력
  private fightProgress = 0;     // 0-1, 1이면 랜딩 성공
  private caughtFish: CaughtFish | null = null;

  /** 캐스트 시작 (클릭 시) */
  cast(targetWorldPos: THREE.Vector3): void { }

  /** 챔질 (Space 또는 클릭) */
  strike(): void { }

  /** 릴링 (마우스 드래그 또는 키 입력) */
  reel(dt: number): void { }

  /** 줄 풀기 (장력 조절) */
  slackLine(): void { }

  /** 매 프레임 업데이트 */
  update(dt: number, agents: FishAgent[], terrain: TerrainGrid): void { }

  getState(): FishingState { return this.state; }
  getTension(): number { return this.tensionLevel; }
  getFightProgress(): number { return this.fightProgress; }
  getCaughtFish(): CaughtFish | null { return this.caughtFish; }
}
```

- [ ] **Step 3: 입질 판정 로직**

waiting 상태에서:
- 찌 위치 주변 (반경 5m) 활성 물고기 스캔
- 물고기가 접근하면 입질 확률 계산:
  - 기본: 0.02/초
  - 조류 합류점(수중여 근처): ×2
  - 사리(spring tide): ×1.5
  - 적정 수온: ×1.3
  - 야행성+야간: ×2
- nibble 발생 시 1-3초 내 strike() 호출 필요

- [ ] **Step 4: 파이팅 시스템**

hooked 상태에서:
- 물고기 크기(weight)에 비례한 저항력
- 텐션 게이지: 0-1 범위
  - 릴링 시 텐션 상승 + fightProgress 증가
  - 텐션 > 0.9: 줄 끊김 → escaped
  - 텐션 < 0.2: 물고기가 멀리 도주 → fightProgress 감소
  - 적정 텐션 (0.4-0.7): fightProgress 안정적 증가
- fightProgress >= 1.0: landing 상태 전이
- 물고기 체력: speed×2 기반, 시간이 지나면 서서히 감소

- [ ] **Step 5: 물고기 크기 생성**

```typescript
// 종별 크기 범위 (실제 기준)
const FISH_SIZE: Record<string, { minCm: number; maxCm: number; minKg: number; maxKg: number }> = {
  black_bream: { minCm: 20, maxCm: 55, minKg: 0.3, maxKg: 3.5 },
  red_bream: { minCm: 25, maxCm: 70, minKg: 0.5, maxKg: 7.0 },
  rockfish: { minCm: 15, maxCm: 35, minKg: 0.1, maxKg: 1.2 },
  // ... 전 종 정의
};
// 정규분포 기반 랜덤 크기 생성 (대부분 작고, 가끔 대물)
```

- [ ] **Step 6: HUD 낚시 상태 표시**

```
[IDLE]     → "클릭하여 캐스트"
[WAITING]  → "입질 대기 중..." + 경과 시간
[NIBBLE]   → "입질!! Space로 챔질!" (빨간 깜빡임)
[FIGHTING] → 텐션 바 + 진행률 바 + 물고기 정보
[CAUGHT]   → 물고기 카드 (종, 크기, 무게)
[ESCAPED]  → "놓쳤습니다..."
```

- [ ] **Step 7: 시각화 (찌 궤적, 줄 긴장)**

casting: 찌가 포물선으로 날아감
waiting: 찌가 수면에서 살짝 흔들림
nibble: 찌가 아래로 끌려감 + 물보라
fighting: 줄이 팽팽해짐, 낚싯대가 휨

- [ ] **Step 8: 입력 바인딩**

```
클릭(수면)  → cast (idle 상태에서)
Space/클릭  → strike (nibble 상태에서)
마우스 홀드  → reel (fighting 상태에서)
R키         → 줄 풀기 (fighting 상태에서)
Esc         → 취소/리셋 (any 상태)
```

- [ ] **Step 9: 테스트**

```typescript
describe('FishingSystem', () => {
  it('idle → casting → waiting 전이');
  it('waiting에서 물고기 접근 시 nibble');
  it('nibble에서 strike() → hooked');
  it('nibble 시간 초과 → idle');
  it('fighting 텐션 과다 → escaped');
  it('fighting 완료 → landing → caught');
  it('caught fish에 종/크기/무게 포함');
});
```

- [ ] **Step 10: 커밋**

---

## Task 4: 사운드 시스템

**목표:** Web Audio API로 환경음 + 효과음. 파도, 바람, 새소리, 릴 소리, 입질 알림.

**Files:**
- Create: `src/audio/sound-system.ts` — 메인 오디오 매니저
- Create: `src/audio/synth.ts` — 프로시저럴 사운드 생성기
- Modify: `src/main.ts` — 사운드 통합
- Create: `public/sounds/` — 필요 시 샘플 파일

- [ ] **Step 1: SoundSystem 클래스**

```typescript
export class SoundSystem {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private muted = false;

  // 환경음 (루프)
  private waveOsc: OscillatorNode;  // 저주파 파도
  private windNoise: AudioBufferSourceNode; // 화이트노이즈 필터링

  // 효과음 (원샷)
  playBite(): void { }      // 입질 (짧은 딩동)
  playSplash(): void { }    // 물보라
  playReel(): void { }      // 릴 감기
  playCatch(): void { }     // 잡았을 때 효과

  // 환경음 업데이트
  updateAmbient(windSpeed: number, waveHeight: number, hour: number): void { }

  toggle(): void { this.muted = !this.muted; }
}
```

- [ ] **Step 2: 프로시저럴 파도 소리**

저주파 노이즈(100-300Hz) + LPF + 주기적 볼륨 변화 (파도 리듬)
```typescript
// White noise → BiquadFilter(lowpass, 200Hz) → Gain(oscillating)
```

- [ ] **Step 3: 바람 소리**

화이트 노이즈 → 밴드패스 필터(800-2000Hz) → windSpeed에 비례한 볼륨

- [ ] **Step 4: 효과음 (합성)**

입질: 짧은 사인파 (880Hz, 0.1초)
스플래시: 노이즈 버스트 (0.2초)
릴: 주기적 클릭음
잡음: 상승 아르페지오

- [ ] **Step 5: HUD 음소거 버튼 (M키)**

키보드 도움말에 `M 음소거` 추가

- [ ] **Step 6: main.ts 통합**

```typescript
const soundSystem = new SoundSystem();
// game loop:
soundSystem.updateAmbient(weather.windSpeed, weather.waveHeight, hour);
// fishing events:
fishing.on('nibble', () => soundSystem.playBite());
```

- [ ] **Step 7: 커밋**

---

## Task 5: 전략 도구

**목표:** 현재 조건에서 어떤 물고기가 잘 잡히는지, 최적 시간대는 언제인지 분석해서 표시.

**Files:**
- Create: `src/core/strategy.ts` — 낚시 전략 분석 엔진
- Modify: `src/render3d/hud-overlay.ts` — 전략 패널
- Test: `tests/strategy.test.ts`

- [ ] **Step 1: StrategyAnalyzer 클래스**

```typescript
export interface FishForecast {
  speciesId: string;
  nameKo: string;
  score: number;        // 0-100 낚시 적합도
  factors: string[];    // ["사리 조류", "적정 수온", "야간 활성"]
}

export class StrategyAnalyzer {
  /** 현재 조건에서 각 종의 낚시 적합도 분석 */
  analyze(
    simTime: SimTime,
    weather: WeatherState,
    tidal: TidalInfo,
    locationId: string,
  ): FishForecast[] { }

  /** 향후 24시간 최적 시간대 계산 */
  getBestTimes(currentTime: number, locationId: string): Array<{
    hour: number;
    score: number;
    reason: string;
  }> { }
}
```

- [ ] **Step 2: 적합도 점수 계산**

각 종별:
- 시즌 체크 (현재 월이 seasonMonths에 포함): 0 or 기본 50점
- 수온 적합도: tempMin~tempMax 범위 내 +20, 경계 ±3℃ +10
- 조류 조건: 사리 +15, 물때 변환기(1~3물, 12~14물) +10
- 시간대: 주행성+낮 or 야행성+밤 +15
- 날씨: 맑음/흐림 +0, 비 -10, 폭풍 -30

- [ ] **Step 3: HUD 전략 패널 (F키 토글)**

좌측 패널 아래에 표시:
```
🎣 낚시 전략
━━━━━━━━━━━━
⭐⭐⭐ 감성돔 (85점)
  사리 조류 · 적정 수온
⭐⭐  볼락 (62점)
  야간 활성 · 암초 서식
⭐    숭어 (45점)
  수면 활동
```

- [ ] **Step 4: 테스트**

```typescript
describe('StrategyAnalyzer', () => {
  it('시즌 외 종은 score 0');
  it('사리 때 조류 보너스');
  it('야행성 종은 밤에 점수 높음');
  it('폭풍 시 전체 점수 하락');
});
```

- [ ] **Step 5: 커밋**

---

## Task 6: 어종 도감

**목표:** 23종의 상세 정보 + 잡은 기록을 관리하는 도감 UI.

**Files:**
- Create: `src/ui/encyclopedia.ts` — 도감 UI 컴포넌트
- Create: `src/core/catch-log.ts` — 잡은 물고기 기록 (localStorage)
- Modify: `src/render3d/hud-overlay.ts` — 도감 열기 버튼
- Modify: `src/main.ts` — 통합

- [ ] **Step 1: CatchLog 클래스 (localStorage 연동)**

```typescript
export class CatchLog {
  private catches: CaughtFish[] = [];

  add(fish: CaughtFish): void { /* localStorage 저장 */ }
  getAll(): CaughtFish[] { }
  getBySpecies(speciesId: string): CaughtFish[] { }
  getStats(): {
    totalCaught: number;
    speciesCount: number;    // 잡은 종 수 / 23
    biggestFish: CaughtFish | null;
    totalWeight: number;
  } { }

  private save(): void { localStorage.setItem('fishing-catches', JSON.stringify(this.catches)); }
  private load(): void { /* localStorage에서 복원 */ }
}
```

- [ ] **Step 2: 도감 UI (HTML 오버레이)**

E키로 토글. 전체 화면 오버레이:
```
┌─────────────────────────────────────────────┐
│  어종 도감                    수집률: 5/23  │
├─────────────────────────────────────────────┤
│ [🐟] 감성돔        ★★★                     │
│   학명: Acanthopagrus schlegelii            │
│   서식: 암초, 바위  수심: 2-50m             │
│   시즌: 3-6월, 9-12월  야행성: ✗           │
│   최대 기록: 45cm / 2.3kg (2026-03-21)     │
│   총 잡은 수: 3마리                         │
├─────────────────────────────────────────────┤
│ [🔒] 참돔          (아직 잡지 못함)         │
│ [🔒] 볼락          (아직 잡지 못함)         │
│ [🐟] 숭어          ★                        │
│   ...                                       │
└─────────────────────────────────────────────┘
```

- [ ] **Step 3: 물고기 잡을 때 도감 자동 업데이트**

FishingSystem.caught 이벤트 → CatchLog.add() → 도감 갱신

- [ ] **Step 4: 커밋**

---

## Task 7: 낚시 기록 (세션 통계)

**목표:** 현재 세션의 낚시 통계를 실시간으로 표시.

**Files:**
- Modify: `src/core/catch-log.ts` — 세션 통계 추가
- Modify: `src/render3d/hud-overlay.ts` — 통계 패널

- [ ] **Step 1: 세션 통계 추적**

```typescript
export interface SessionStats {
  startTime: number;
  duration: number;       // 초
  castCount: number;
  biteCount: number;
  catchCount: number;
  escapeCount: number;
  biggestFish: CaughtFish | null;
  totalWeight: number;
  hitRate: number;        // catchCount / castCount
}
```

- [ ] **Step 2: HUD 통계 표시 (I키 토글)**

우상단에 간단한 세션 요약:
```
🎣 세션 통계
━━━━━━━━
캐스트: 12회
입질: 5회
잡음: 3마리 (1.8kg)
놓침: 2회
적중률: 25%
최대어: 감성돔 35cm
```

- [ ] **Step 3: 커밋**

---

## 구현 순서 (의존성 기반)

```
Task 1 (조석 수면)     ← 독립, 가장 간단
Task 2 (수면 활동)     ← 독립
Task 4 (사운드)        ← 독립
Task 5 (전략 도구)     ← 독립
Task 3 (낚시 메카닉)   ← Task 1, 2 선행 권장
Task 6 (도감)          ← Task 3 (CaughtFish 타입)
Task 7 (기록)          ← Task 3, 6 (CatchLog)
```

**병렬화 가능:** Task 1, 2, 4, 5는 모두 독립적이므로 동시 진행 가능.

---

## 테스트 전략

각 태스크 완료 후:
1. `npx vitest run` — 기존 71개 + 신규 테스트 전체 통과
2. `npx tsc --noEmit` — 타입 체크
3. 브라우저 확인 — 각 기능 동작 검증
4. 성능 확인 — 60fps 유지 (물고기 400마리 + 파티클 + 사운드)

## 리얼리즘 검증 기준

- 조석: 수면이 6시간 주기로 ±2m 변동, 사리/조금 차이 체감
- 물고기: 야행성 종은 밤에만 활성, 수온 범위 밖이면 비활성
- 입질: 사리+적정수온+새벽/저녁 = 입질 확률 최대, 폭풍 = 거의 0
- 파이팅: 대물(3kg+)은 5분+, 소형어(0.5kg 이하)는 30초 이내
- 사운드: 폭풍 시 바람+파도 볼륨 최대, 맑은 날 새소리
