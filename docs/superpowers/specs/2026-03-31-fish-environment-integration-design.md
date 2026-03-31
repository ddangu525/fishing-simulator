# Fish Environment Integration Design

물고기 개체가 수온, 조류, 기압에 실시간 반응하고 에너지 시스템으로 행동이 조절되는 환경 연동.

## 접근법

**행동 모디파이어 방식** — 기존 fish.ts의 update 루프 위에 4개 독립 모디파이어 레이어를 추가.
기존 행동(boids + 먹이 + 지형) → 수온 → 조류 → 기압 → 에너지. 각 모디파이어는 독립 테스트 가능.

## 1. 수온 반응

### 깊이 탐색
- 현재 깊이의 수온이 종의 `tempMin`~`tempMax` 밖이면 더 적합한 깊이로 수직 steering
- `EnvironmentSystem.getWaterTemp(gridX, gridZ, depthM)` 으로 현재 + 위/아래 2m 온도 샘플링
- 더 편한 쪽(|temp - midPreferred| 최소)으로 vertical velocity 적용
- 이미 편안 범위이면 기존 depth wander 유지

### 활성도 스케일링

| 구간 | 속도 배율 (`tempScale`) |
|------|------------------------|
| tempMin~tempMax (편안) | 1.0 |
| ±3°C (경계) | 0.6 |
| ±3°C 초과 (스트레스) | 0.3 |

## 2. 조류 반응

`EnvironmentSystem.getCurrentVector(gridX, gridZ)` 에서 조류 벡터 조회.
조류 magnitude = `sqrt(vx^2 + vz^2)`.

### 종 speed 기준 분기

| speed | 행동 | 드리프트 배율 |
|-------|------|-------------|
| ≤ 4 (약한 물고기) | 강한 조류(mag > 0.3) 감지 시 약한 쪽으로 steering | 1.5 (떠밀림) |
| 5-6 (보통) | 기존 0.5 드리프트 유지 | 1.0 |
| ≥ 7 (빠른 물고기) | 조류 방향 이동 시 속도 보너스, 다운스트림 사냥 선호 | 0.7 (저항력) |

### 약한 물고기 피신 로직
- 4방향 조류 magnitude 샘플링 (현재 terrain attraction 패턴 재사용)
- magnitude 가장 낮은 방향으로 steering (강도 0.3)

### 빠른 물고기 활용 로직
- 조류 방향과 이동 방향의 dot product > 0 이면 속도 ×1.3 보너스
- 먹이 추적 시 다운스트림 쪽 먹이 우선 (dot product 가중)

## 3. 기압 반응

`EnvironmentSystem.getPressureTrend(epochSec)` 의 `delta24h` 사용.
simulation.ts에서 30초마다 갱신 (기존 pressure update 주기 활용).

| 기압 변화 (delta24h) | 활성도 배율 (`pressureScale`) | 깊이 오프셋 |
|---------------------|------------------------------|------------|
| < -8 hPa (급락) | 1.5 | +2m (얕은 쪽) |
| < -3 hPa (하강) | 1.3 | +1m |
| -3 ~ +3 hPa (안정) | 1.0 | 0 |
| > +3 hPa (상승) | 0.6 | -2m (깊은 쪽) |

깊이 오프셋은 종의 depthMin/depthMax 범위 내로 clamp.

## 4. 에너지 시스템

FishAgent의 기존 `energy` 필드 (0~1) 활성화. 초기값 0.7.

### 소모 (per second)
| 원인 | 소모량 |
|------|--------|
| 기본 대사 | -0.001 |
| 역류 수영 (velocity · current < 0) | -0.003 |
| 수온 스트레스 (편안 범위 밖) | -0.002 |
| 사냥/추적 (carnivore 추적 중) | -0.002 |

### 회복
| 원인 | 회복량 |
|------|--------|
| 먹이 섭취 (seaweed/plankton 셀 도달) | +0.05/event |
| 수온 편안 구간 휴식 (speed < 2) | +0.001/s |
| 포식 성공 (carnivore가 prey 근접) | +0.10/event |

### 에너지→행동 효과

| 에너지 | 속도 배율 (`energyScale`) | 행동 변화 |
|--------|--------------------------|----------|
| 0.5~1.0 | 1.0 | 정상 행동 |
| 0.2~0.5 | 0.7 | 먹이 탐색 steering 강도 ×2, 사냥/추적 약화 |
| < 0.2 | 0.3 | 비활성화 (isActive = false), 바닥 근처 정지 |

## 5. 모디파이어 적용 순서

```
1. 기존 행동 계산 (boids + 먹이 + 지형)
2. 수온 깊이 steering 추가 (vertical velocity)
3. 조류 반응 steering 추가/변경 (기존 0.5 드리프트 교체)
4. 기압 깊이 오프셋 적용
5. 최종 속도 = base × tempScale × pressureScale × energyScale
6. 속도 clamp (기존 maxSpeed 유지)
7. 에너지 업데이트 (소모/회복 계산)
```

## 6. 낚시 시스템 연동

fishing.ts `checkForBite` 수정:
- 가까운 물고기의 `energy < 0.2` → 입질 확률 ×0.3
- 가까운 물고기가 수온 편안 구간 → 입질 확률 ×1.5
- 이 두 요소는 기존 tidal/weather/time 보정과 곱셈 적용

## 7. 데이터 흐름

```
Simulation.tick()
├─ EnvironmentSystem
│  ├─ getWaterTemp(x, z, depth) → fish 수온 모디파이어
│  ├─ getCurrentVector(x, z) → fish 조류 모디파이어
│  └─ getPressureTrend(epoch) → fish 기압 모디파이어 (30초 캐시)
└─ AgentSystem.update(dt, ..., pressureDelta, getWaterTempFn)
   └─ 각 agent:
      ├─ tempScale = computeTempScale(waterTemp, species)
      ├─ pressureScale = computePressureScale(pressureDelta)
      ├─ 수온 깊이 steering
      ├─ 조류 반응 steering
      ├─ 기압 깊이 오프셋
      ├─ velocity *= tempScale * pressureScale * energyScale
      └─ updateEnergy(dt, isAgainstCurrent, isTempStress, ...)
```

## 8. 영향 파일

| 파일 | 변경 |
|------|------|
| `src/core/fish.ts` | 환경 모디파이어 4종 + 에너지 시스템 + update 시그니처 확장 |
| `src/core/fishing.ts` | checkForBite에 energy/temp 보정 추가 |
| `src/core/simulation.ts` | AgentSystem에 pressureDelta, getWaterTemp 전달 |
| `src/core/types.ts` | AgentSystem.update 시그니처 (pressureDelta, getWaterTempFn 추가) |
| `tests/fish-environment.test.ts` | 모디파이어별 단위 테스트 + 에너지 사이클 + 통합 테스트 |

## 9. 설계 원칙

- **모디파이어 독립성**: 각 모디파이어는 다른 모디파이어 없이도 동작. ON/OFF 가능.
- **기존 행동 보존**: 환경 데이터 없으면 (scale = 1.0) 기존과 동일하게 동작.
- **극단 방지**: 모든 배율은 0.1~3.0 범위로 clamp. 복합 적용 시 최종 속도도 maxSpeed 이내.
- **성능**: 수온 샘플링은 getWaterTemp 호출 3회/agent/frame (현재, 위, 아래). 조류는 기존 velocity array 재사용.
