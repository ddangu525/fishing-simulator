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
    const maxVx = Math.max(...Array.from(vx));
    expect(maxVx).toBeGreaterThan(0);
  });

  it('solid cells have zero velocity', () => {
    const kernel = new LBMKernel(10, 10);
    const flags = new Uint8Array(100);
    flags[5 * 10 + 5] = 1;
    kernel.setTerrain(flags);
    kernel.step(10, { fx: 0.001, fy: 0 });
    const { vx, vy } = kernel.getVelocityField();
    expect(Math.abs(vx[55])).toBeLessThan(1e-10);
    expect(Math.abs(vy[55])).toBeLessThan(1e-10);
  });

  it('bounce-back creates velocity differences around obstacles', () => {
    const kernel = new LBMKernel(30, 20);
    const flags = new Uint8Array(600);
    for (let y = 8; y <= 12; y++) {
      for (let x = 13; x <= 17; x++) {
        flags[y * 30 + x] = 1;
      }
    }
    kernel.setTerrain(flags);
    kernel.step(50, { fx: 0.0001, fy: 0 });
    const { vx } = kernel.getVelocityField();
    const upstream = vx[10 * 30 + 5];
    expect(Math.abs(upstream)).toBeGreaterThan(0);
  });

  it('handles NaN by resetting affected cells', () => {
    const kernel = new LBMKernel(10, 10);
    kernel.step(100, { fx: 0.1, fy: 0.1 });
    const { vx, vy } = kernel.getVelocityField();
    for (let i = 0; i < 100; i++) {
      expect(isFinite(vx[i])).toBe(true);
      expect(isFinite(vy[i])).toBe(true);
    }
  });
});
