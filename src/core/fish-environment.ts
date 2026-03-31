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
