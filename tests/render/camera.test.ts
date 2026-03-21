import { describe, it, expect } from 'vitest';
import { Camera } from '../../src/render/camera';

describe('Camera', () => {
  it('initializes with default 45 degree angle', () => {
    const cam = new Camera();
    expect(cam.getAngle()).toBe(45);
  });

  it('adjusts angle within 30-60 range', () => {
    const cam = new Camera();
    cam.setAngle(30);
    expect(cam.getAngle()).toBe(30);
    cam.setAngle(60);
    expect(cam.getAngle()).toBe(60);
    cam.setAngle(20); // clamped
    expect(cam.getAngle()).toBe(30);
    cam.setAngle(70); // clamped
    expect(cam.getAngle()).toBe(60);
  });

  it('worldToScreen converts world coords to screen coords', () => {
    const cam = new Camera();
    // Near (high worldY = close to fisherman) should be at bottom of screen
    const near = cam.worldToScreen(50, 5);
    const far = cam.worldToScreen(50, 45);
    expect(near.y).toBeGreaterThan(far.y); // near is lower on screen
  });

  it('higher angle shows more sea area', () => {
    const cam30 = new Camera();
    cam30.setAngle(30);
    const cam60 = new Camera();
    cam60.setAngle(60);
    const regions30 = cam30.getRegions();
    const regions60 = cam60.getRegions();
    // At 60 degrees, horizon is higher (less sky, more sea)
    expect(regions60.horizonY).toBeLessThan(regions30.horizonY);
  });

  it('getRegions returns sky/sea/rock boundaries', () => {
    const cam = new Camera();
    const r = cam.getRegions();
    expect(r.horizonY).toBeGreaterThan(0);
    expect(r.horizonY).toBeLessThan(r.rockStartY);
    expect(r.rockStartY).toBeLessThan(500); // CANVAS_HEIGHT
  });

  it('perspective: near objects are wider than far objects', () => {
    const cam = new Camera();
    const nearLeft = cam.worldToScreen(0, 5);
    const nearRight = cam.worldToScreen(100, 5);
    const farLeft = cam.worldToScreen(0, 45);
    const farRight = cam.worldToScreen(100, 45);
    const nearWidth = nearRight.x - nearLeft.x;
    const farWidth = farRight.x - farLeft.x;
    expect(nearWidth).toBeGreaterThan(farWidth);
  });

  // ── Yaw tests ─────────────────────────────────────────────────────────────

  it('initializes with default 0 degree yaw', () => {
    const cam = new Camera();
    expect(cam.getYaw()).toBe(0);
  });

  it('adjusts yaw within -45 to 45 range', () => {
    const cam = new Camera();
    cam.setYaw(30);
    expect(cam.getYaw()).toBe(30);
    cam.setYaw(-45);
    expect(cam.getYaw()).toBe(-45);
    cam.setYaw(-60); // clamped
    expect(cam.getYaw()).toBe(-45);
    cam.setYaw(60); // clamped
    expect(cam.getYaw()).toBe(45);
  });

  it('yaw=0 does not affect worldToScreen', () => {
    const cam = new Camera();
    cam.setYaw(0);
    const p = cam.worldToScreen(50, 25);
    const cam2 = new Camera();
    const p2 = cam2.worldToScreen(50, 25);
    expect(p.x).toBeCloseTo(p2.x, 5);
    expect(p.y).toBeCloseTo(p2.y, 5);
  });

  it('yaw shifts far objects more than near objects (parallax)', () => {
    const cam0 = new Camera();
    const nearNoYaw = cam0.worldToScreen(50, 5);
    const farNoYaw = cam0.worldToScreen(50, 45);

    const camYaw = new Camera();
    camYaw.setYaw(20);
    const nearWithYaw = camYaw.worldToScreen(50, 5);
    const farWithYaw = camYaw.worldToScreen(50, 45);

    const nearShift = Math.abs(nearWithYaw.x - nearNoYaw.x);
    const farShift = Math.abs(farWithYaw.x - farNoYaw.x);
    expect(farShift).toBeGreaterThan(nearShift);
  });

  it('positive yaw shifts objects to the left (looking right)', () => {
    const cam0 = new Camera();
    const p0 = cam0.worldToScreen(50, 30);

    const camR = new Camera();
    camR.setYaw(20);
    const pR = camR.worldToScreen(50, 30);

    // Positive yaw = looking right → objects shift left on screen
    expect(pR.x).toBeLessThan(p0.x);
  });
});
