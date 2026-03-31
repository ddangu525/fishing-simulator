/**
 * Pure functions for computing how environmental conditions affect fish behavior.
 * No side effects, deterministic, testable.
 */

// ========== Task 1: Temperature Modifier ==========

/**
 * Temperature comfort scale: 1.0 = comfortable, 0.6 = marginal, 0.3 = stress
 * @param waterTemp Current water temperature (°C)
 * @param tempMin Minimum preferred temperature (°C)
 * @param tempMax Maximum preferred temperature (°C)
 * @returns Comfort scale [0.3, 0.6, 1.0]
 */
export function computeTempScale(waterTemp: number, tempMin: number, tempMax: number): number {
  if (waterTemp >= tempMin && waterTemp <= tempMax) return 1.0;
  const distFromRange = waterTemp < tempMin ? tempMin - waterTemp : waterTemp - tempMax;
  if (distFromRange <= 3) return 0.6;
  return 0.3;
}

/**
 * Compute vertical steering based on temperature preference.
 * Returns vertical velocity adjustment: positive = up (shallower), negative = down (deeper).
 * @param tempCurrent Temperature at current depth (°C)
 * @param tempAbove Temperature at shallower depth (°C)
 * @param tempBelow Temperature at deeper depth (°C)
 * @param tempMin Minimum preferred temperature (°C)
 * @param tempMax Maximum preferred temperature (°C)
 * @returns Steering strength: positive = rise, negative = sink, 0 = stay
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

  // If current is already best or equal to best, stay
  if (distCurrent < distAbove && distCurrent < distBelow) return 0;
  if (distCurrent === distAbove && distCurrent === distBelow) return 0;

  const STEERING_STRENGTH = 0.5;
  if (distAbove < distBelow) return STEERING_STRENGTH;
  return -STEERING_STRENGTH;
}

// ========== Task 2: Current Modifier ==========

export interface CurrentResponse {
  steerX: number;
  steerY: number;
  driftScale: number;
  speedBonus: number;
}

/**
 * Compute fish response to water current based on swimming speed.
 * Weak fish flee from currents, fast fish ride them.
 * @param cvx Current velocity X component
 * @param cvy Current velocity Y component
 * @param speed Fish swimming speed [0, 10+]
 * @param velX Fish velocity X component
 * @param velY Fish velocity Y component
 * @returns Steering, drift, and speed adjustments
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
    // Weak fish: flee from strong currents, drift with mild ones
    result.driftScale = 1.5;
    if (magnitude > 0.3) {
      const FLEE_STRENGTH = 0.3;
      const normX = cvx / (magnitude + 1e-6);
      const normY = cvy / (magnitude + 1e-6);
      result.steerX = -normX * FLEE_STRENGTH;
      result.steerY = -normY * FLEE_STRENGTH;
    }
  } else if (speed >= 7) {
    // Fast fish: resist drift, ride favorable currents for speed boost
    result.driftScale = 0.7;
    const dot = velX * cvx + velY * cvy;
    if (dot > 0 && magnitude > 0.1) {
      result.speedBonus = 1.3;
    }
  }

  return result;
}

// ========== Task 3: Pressure Modifier ==========

/**
 * Compute activity scale modifier from 24-hour pressure change.
 * Falling pressure (low pressure system) = more active.
 * Rising pressure = less active.
 * @param delta24h Change in pressure over 24 hours (hPa)
 * @returns Activity multiplier [0.6, 1.0, 1.3, 1.5]
 */
export function computePressureScale(delta24h: number): number {
  if (delta24h < -8) return 1.5;
  if (delta24h < -3) return 1.3;
  if (delta24h > 3) return 0.6;
  return 1.0;
}

/**
 * Compute depth preference change from pressure trend.
 * Falling pressure = move shallower. Rising pressure = move deeper.
 * @param delta24h Change in pressure over 24 hours (hPa)
 * @returns Depth offset (positive = shallower, negative = deeper)
 */
export function computePressureDepthOffset(delta24h: number): number {
  if (delta24h < -8) return 2;
  if (delta24h < -3) return 1;
  if (delta24h > 3) return -2;
  return 0;
}

// ========== Task 4: Energy System ==========

const BASE_DRAIN = 0.001;
const CURRENT_DRAIN = 0.003;
const TEMP_STRESS_DRAIN = 0.002;
const HUNTING_DRAIN = 0.002;
const FEEDING_RECOVERY = 0.05;
const REST_RECOVERY = 0.001;

export interface EnergyFactors {
  isAgainstCurrent: boolean;
  isTempStress: boolean;
  isHunting: boolean;
  isFeeding: boolean;
  isResting: boolean;
}

/**
 * Update fish energy based on activity factors and elapsed time.
 * @param energy Current energy [0, 1]
 * @param dt Time delta (seconds)
 * @param factors Activity state flags
 * @returns New energy clamped to [0, 1]
 */
export function updateEnergy(energy: number, dt: number, factors: EnergyFactors): number {
  let delta = -BASE_DRAIN * dt;
  if (factors.isAgainstCurrent) delta -= CURRENT_DRAIN * dt;
  if (factors.isTempStress) delta -= TEMP_STRESS_DRAIN * dt;
  if (factors.isHunting) delta -= HUNTING_DRAIN * dt;
  if (factors.isFeeding) delta += FEEDING_RECOVERY * dt;
  if (factors.isResting) delta += REST_RECOVERY * dt;
  return Math.max(0, Math.min(1, energy + delta));
}

/**
 * Compute speed/activity scale based on current energy level.
 * Low energy = reduced activity.
 * @param energy Current energy [0, 1]
 * @returns Activity scale [0.3, 0.7, 1.0]
 */
export function computeEnergyScale(energy: number): number {
  if (energy >= 0.5) return 1.0;
  if (energy >= 0.2) return 0.7;
  return 0.3;
}
