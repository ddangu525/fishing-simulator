import { SimTime } from './types';

/** 삭망월 (평균 음력 한 달) */
const SYNODIC_MONTH = 29.53059;

/**
 * 알려진 삭(새달) 날짜: 2024-01-11
 * Julian Day Number 기준으로 계산에 활용
 */
const KNOWN_NEW_MOON_EPOCH = Date.UTC(2024, 0, 11); // 2024-01-11 00:00 UTC

/**
 * 날짜를 UTC epoch ms 로 변환 (시간 없이)
 */
function dateToEpochMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day);
}

/**
 * 알려진 삭 기준으로 경과한 삭망월 수 및 위상(0=삭, 0.5=망) 반환
 * @returns 0 이상 1 미만 (0=삭/New Moon, 0.5=망/Full Moon)
 */
export function getMoonPhase(year: number, month: number, day: number): number {
  const targetMs = dateToEpochMs(year, month, day);
  const daysSinceKnownNewMoon = (targetMs - KNOWN_NEW_MOON_EPOCH) / 86_400_000;
  const phase = ((daysSinceKnownNewMoon % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH / SYNODIC_MONTH;
  return phase;
}

/**
 * 양력 날짜를 음력으로 근사 변환
 * - 음력 일(day): 삭망월 내 경과 일수로 계산 (1~30)
 * - 음력 월(month): KNOWN_NEW_MOON(2024-01-11 = 음력 2023년 12월 1일) 기준
 *   completedCycles=0 → 음력 12월, completedCycles=1 → 음력 1월, ...
 */
export function solarToLunar(year: number, month: number, day: number): { month: number; day: number } {
  const targetMs = dateToEpochMs(year, month, day);
  const daysSinceKnownNewMoon = (targetMs - KNOWN_NEW_MOON_EPOCH) / 86_400_000;

  // 완료된 삭망월 수 (0-based: 0이면 아직 첫 번째 달 안에 있음)
  const completedCycles = Math.floor(daysSinceKnownNewMoon / SYNODIC_MONTH);

  // KNOWN_NEW_MOON = 음력 2023년 12월 1일
  // cycle 0 → 음력 12월, cycle 1 → 음력 1월, cycle 2 → 음력 2월, ...
  let lunarMonth: number;
  if (completedCycles === 0) {
    lunarMonth = 12;
  } else {
    lunarMonth = ((completedCycles - 1) % 12) + 1;
  }

  // 음력 일: 해당 삭망월 시작으로부터 경과 일수 (1-based)
  const dayInCycle = ((daysSinceKnownNewMoon % SYNODIC_MONTH) + SYNODIC_MONTH) % SYNODIC_MONTH;
  const lunarDay = Math.floor(dayInCycle) + 1;

  return {
    month: lunarMonth,
    day: Math.min(lunarDay, 30),
  };
}

/**
 * epoch milliseconds 로부터 완전한 SimTime 객체 생성
 */
export function createSimTime(epochMs: number): SimTime {
  const d = new Date(epochMs);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hour = d.getHours();
  const minute = d.getMinutes();

  const lunar = solarToLunar(year, month, day);
  const moonPhase = getMoonPhase(year, month, day);

  return {
    timestamp: epochMs,
    year,
    month,
    day,
    hour,
    minute,
    lunarMonth: lunar.month,
    lunarDay: lunar.day,
    moonPhase,
  };
}
