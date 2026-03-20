import type { Vec2 } from './types';

export function depthProfileFactor(ratio: number, windSpeed: number): number {
  const base = 1.0 - 0.5 * (1 - ratio) ** 2;
  const windBonus = 0.03 * windSpeed * ratio;
  return base + windBonus;
}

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
