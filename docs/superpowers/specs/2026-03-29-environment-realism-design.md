# Environment Realism — Design Spec

**날짜**: 2026-03-29
**목표**: 낚시 예측 정확도 향상을 위한 환경 시뮬레이션 정밀화
**접근법**: 하이브리드 (조류=그리드, 수온/기압=해석적 함수)
**제약**: 60fps 유지 필수

---

## 1. 환경 변수 분류 + 업데이트 전략

| 변수 | 방식 | 업데이트 주기 | 근거 |
|------|------|-------------|------|
| 수온 (수심·지형별) | 해석적 함수 | 30초 | 분 단위 변화, 지형 계수 init 시 precompute |
| 기압 트렌드 | 해석적 함수 | 60초 | 수일 단위 변화, 전역 스칼라 |
| 계절 기온/수온 | 해석적 함수 | 날짜 변경 시 | 월별 테이블 코사인 보간 |
| 조류 벡터장 | 그리드 (50×25) | 1초 | 밀물/썰물 반전 + 지형 가속/감속 |
| 일출/일몰 | 해석적 함수 | 날짜 변경 시 | 위도+날짜 기반 천문 계산 |
| 해조류 성장 | 기존 그리드 | 매 프레임 | 수온 연동 성장률만 추가 |

### 통합 인터페이스

```typescript
interface EnvironmentQuery {
  getWaterTemp(x: number, z: number, depthM: number): number;
  getCurrentVector(x: number, z: number): { vx: number, vz: number };
  getPressureTrend(): { current: number, delta24h: number };
  getSunTimes(): { rise: number, set: number, dawn: number, dusk: number };
}
```

fish.ts와 strategy.ts는 이 인터페이스만 바라봄. 내부 구현(그리드/함수) 은닉.

---

## 2. 수온 시스템 (`water-temp.ts`)

### 2A. 계절 기반 표층 수온

각 location에 월별 평균 표층 수온 테이블 추가 (해양수산부 데이터 기반):

```
거제: [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11]   // 1~12월 (℃)
제주: [14, 13, 14, 16, 19, 22, 26, 28, 26, 22, 18, 15]
포항: [8, 8, 10, 13, 17, 20, 24, 26, 23, 19, 14, 10]
통영: [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11]
여수: [10, 10, 12, 15, 18, 22, 25, 27, 25, 21, 16, 12]
울릉도: [8, 7, 9, 12, 16, 20, 24, 26, 24, 19, 14, 10]
```

현재 날짜의 월과 다음 달 사이를 코사인 보간으로 부드럽게 연결.
기존 `surfaceTemp` 고정값을 대체.

### 2B. 수심별 수온 프로파일 (수온약층)

```
getWaterTemp(x, z, depthM):
  surface = 계절 표층 수온
  mixLayerDepth = 5 + windSpeed * 0.3   // 강풍 시 혼합층 확장 (5~12m)

  if depth <= mixLayerDepth:
    temp = surface                       // 혼합층: 균일
  else if depth <= mixLayerDepth + 10:
    t = (depth - mixLayerDepth) / 10
    temp = lerp(surface, surface - 8, t) // 수온약층: 선형 감소
  else:
    temp = surface - 8                   // 저층: 거의 일정

  temp += terrainTempModifier[x][z]      // 지형 보정
  return temp
```

### 2C. 지형 보정 (init 시 precompute)

terrain grid를 스캔하여 `terrainTempModifier` 배열 생성:

| 지형 조건 | 보정값 | 이유 |
|----------|--------|------|
| 수중여 상류 (얕은 암초) | -1℃ ~ -2℃ | 용승류로 냉수 올라옴 |
| 좁은 골 (채널) | -0.5℃ | 깊은 곳의 냉수 유입 |
| 얕은 암반 (5m 이내) | +1℃ | 태양열 흡수 |
| 기타 | 0℃ | 보정 없음 |

판별 기준: terrain depth grid에서 주변 셀 대비 급격한 수심 변화(암초), 양옆이 얕고 가운데 깊은 패턴(골) 등을 자동 감지.

### 2D. 어종 전략 반영

strategy.ts의 온도 점수 계산을 전역 수온 → **캐스팅 지점의 수심별 수온**으로 변경.
같은 시간이라도 표층 노리는 어종과 저층 어종의 온도 점수가 달라짐.

---

## 3. 조류 벡터장 (`current-field.ts`)

### 3A. 밀물/썰물 방향 반전

각 location에 `floodDirection` (밀물 기본 방향, 라디안) 정의.
- 밀물: `floodDirection` 방향
- 썰물: `floodDirection + PI` (180° 반전)
- 밀/썰 판별: tidal rate of change 부호 (양수=밀물, 음수=썰물)
- 전류(정조): rate ≈ 0 → flow ≈ 0

### 3B. 지형 기반 조류 계수 (init 시 precompute)

저해상도 그리드 (50×25)에 `terrainCurrentCoeff` 배열:

| 지형 조건 | 계수 | 이유 |
|----------|------|------|
| 좁은 골 (양옆 얕음) | 1.5~2.0 | 벤투리 효과 (가속) |
| 수중여 하류 | 0.3~0.5 | 와류/감속 |
| 턱 (급격한 수심 변화) | 하강 성분 추가 | 하강류 |
| 개활지 | 1.0 | 기본 |

판별: depth grid에서 cross-section 폭, upstream 장애물 등 자동 감지.

### 3C. 런타임 업데이트 (1초마다)

```
for each cell(x, z):
  baseFlow = tidalCurrentForce * direction(밀/썰)
  flow[x][z] = baseFlow * terrainCurrentCoeff[x][z]
```

`terrainCurrentCoeff`가 precomputed이므로 50×25 = 1,250셀 곱셈만. < 0.1ms.

### 3D. 기존 시스템 연결

- `ecology.ts` plankton advection: 0 velocity → 실제 조류장 연결
- `current-particles.ts`: 실제 벡터장에서 파티클 속도 참조
- `fish.ts`: 조류 영향으로 위치 보정

---

## 4. 기압 시나리오 시스템 (`pressure.ts`)

### 4A. 시나리오 생성

날짜 seed 기반으로 3~5일 단위 기압 패턴 체인 생성:

```
시나리오 타입:
  HIGH_STABLE:    1018 → 1020 → 1018       (3일, 맑음)
  LOW_PASSING:    1015 → 1005 → 998 → 1010  (4일, 비→폭풍→회복)
  FRONT_STALLED:  1008 ± 3                  (5일, 흐림/비 지속)
  GRADUAL_DROP:   1016 → 1008               (3일, 점진 하강)
  RAPID_RECOVERY: 1000 → 1015               (2일, 급회복)
```

- 날짜 seed로 시나리오 시퀀스 결정 → 같은 날짜 = 같은 기압 패턴 (리허설 재현성)
- 시나리오 간 코사인 보간으로 부드러운 전환
- `delta24h` (24시간 기압 변화량) 자동 산출

### 4B. 전략 반영 (strategy.ts)

| 기압 트렌드 | 점수 | 근거 |
|------------|------|------|
| 하강 중 (delta24h < -3hPa) | +15 | 부레 팽창, 활성도 증가 |
| 급락 중 (delta24h < -8hPa) | +5 | 활발하지만 불안정 |
| 안정 (±2hPa) | 0 | 기본 |
| 상승 중 (delta24h > +3hPa) | -10 | 부레 수축, 저활성 |

### 4C. Weather 연결

기압 시나리오가 `weather.ts`에 기압값 공급 → `classifyWeather()`로 weatherClass 결정 → 풍속·습도·파고 자연스럽게 따라감. 기존 랜덤 워크 로직 제거.

---

## 5. 일출/일몰 실제 계산

### 5A. 천문 계산

location의 위도 + 현재 날짜로 실제 일출/일몰/박명 계산.
기존 `astronomy.ts` 모듈 활용 가능 여부 확인 후:
- 있으면: 기존 함수에서 `getSunTimes()` 래핑
- 없으면: 태양 적위 + 시간각 공식으로 구현

겨울 07:30 일출 vs 여름 05:20 일출 → 새벽 입질 타이밍 계절차 1~2시간 반영.

### 5B. Strategy 연결

strategy.ts의 고정 dawn/dusk 시간(6시/18시) → `getSunTimes()` 동적 값으로 교체.

---

## 6. 해조류 계절성

### 6A. 수온 연동 성장률

ecology.ts의 seaweed 성장률에 `tempMultiplier` 적용:

| 수온 범위 | 배수 | 계절 |
|----------|------|------|
| 5~10℃ | ×0.3 | 한겨울 (감소) |
| 10~15℃ | ×0.7 | 초봄/늦가을 |
| 15~22℃ | ×1.0 | 최적 성장 |
| 22~26℃ | ×0.6 | 한여름 (고수온 스트레스) |
| 26℃+ | ×0.2 | 백화 현상 |

기존 `SEAWEED_R * dt`를 `SEAWEED_R * tempMultiplier * dt`로 변경. 한 줄 수정.

### 6B. 연쇄 효과 (코드 변경 없이 자동)

겨울 해조류 감소 → 플랑크톤 생산 감소 → 초식/여과섭식 어종 먹이 부족 → strategy 점수에 자연 반영.

---

## 7. 파일 구조

### 새 파일

| 파일 | 역할 |
|------|------|
| `src/core/environment.ts` | `EnvironmentQuery` facade + 업데이트 스케줄러 |
| `src/core/water-temp.ts` | 수온 시스템 (계절 테이블, 수온약층, 지형 보정) |
| `src/core/current-field.ts` | 조류 벡터장 (50×25 그리드, 지형 계수) |
| `src/core/pressure.ts` | 기압 시나리오 시스템 |

### 수정 파일

| 파일 | 변경 내용 |
|------|----------|
| `src/data/locations.ts` | 월별 수온 테이블, `floodDirection` 추가 |
| `src/core/weather.ts` | 기압 랜덤워크 제거 → pressure.ts 참조 |
| `src/core/ecology.ts` | 성장률 `tempMultiplier` 적용, 조류장 연결 |
| `src/core/fish.ts` | 수온·조류를 `EnvironmentQuery`에서 조회 |
| `src/core/strategy.ts` | 좌표+수심별 수온 점수, 기압 트렌드 점수, 실제 일출/일몰 |
| `src/core/simulation.ts` | `EnvironmentQuery` 생성·업데이트 오케스트레이션 |
| `src/render3d/current-particles.ts` | 실제 벡터장 참조 |
| `src/render3d/hud-overlay.ts` | 기압 트렌드 표시 (↑↓ 화살표 + delta24h) |

---

## 8. 업데이트 타이밍 (60fps 유지)

```
매 프레임 (16ms):   ecology advection, fish movement, 파티클
1초마다:           조류 벡터장 갱신 (baseFlow × terrainCoeff)
30초마다:          수온 프로파일 재계산 (풍속→혼합층 깊이)
60초마다:          기압 시나리오 보간
날짜 변경 시:       계절 수온, 일출/일몰, 해조류 성장률 배수
init 시 1회:       지형 수온 보정맵, 조류 지형 계수맵
```

---

## 9. 의존 관계

```
locations (데이터) → water-temp, current-field, pressure
pressure → weather (기압 공급)
weather → water-temp (풍속→혼합층)
water-temp → ecology (성장률 배수)
current-field → ecology (plankton advection), fish (조류 영향)
environment (facade) → fish, strategy
```

---

## 10. 테스트 전략

| 대상 | 테스트 내용 |
|------|----------|
| `water-temp.ts` | 계절 보간, 수온약층 프로파일, 지형 보정, 풍속→혼합층 |
| `current-field.ts` | 밀/썰 방향 반전, 지형 가속/감속 계수, 전류(정조) |
| `pressure.ts` | 시나리오 생성, seed 재현성, delta24h 계산, 코사인 보간 |
| `strategy.ts` | 수심별 수온 점수, 기압 트렌드 점수, 동적 일출/일몰 |
| `ecology.ts` | 수온 연동 성장률, 계절별 해조류 밀도 변화 |
| `environment.ts` | facade 통합, 업데이트 스케줄러 호출 주기 |
