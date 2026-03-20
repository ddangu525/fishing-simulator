import type { Vec2 } from './types';
import OceanWorker from '../worker/ocean-worker?worker';

const MIN_STEPS = 3;
const MAX_STEPS = 20;
const TARGET_MS = 80;

/**
 * Main-thread API for the LBM ocean simulation.
 *
 * Manages a Web Worker running the D2Q9 LBM kernel and exposes a simple
 * interface for requesting simulation steps and reading velocity data.
 */
export class Ocean {
  private readonly width: number;
  private readonly height: number;
  private worker: Worker | null = null;

  private velocityX: Float32Array;
  private velocityY: Float32Array;

  private busy = false;
  private stepCount = 5;
  private lastStepSentAt = 0;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.velocityX = new Float32Array(width * height);
    this.velocityY = new Float32Array(width * height);
  }

  /**
   * Spin up the worker and load the terrain.
   * @param terrainFlags Uint8Array where 1 = solid cell, 0 = fluid
   */
  init(terrainFlags: Uint8Array): void {
    if (this.worker) this.worker.terminate();

    const worker = new OceanWorker();
    this.worker = worker;
    worker.onmessage = this.handleMessage.bind(this);

    // Transfer a copy of the terrain buffer to the worker
    const terrainCopy = terrainFlags.slice().buffer;
    worker.postMessage(
      { type: 'init', terrain: terrainCopy, width: this.width, height: this.height },
      [terrainCopy]
    );
  }

  /**
   * Request a simulation step. No-ops if the worker is already busy
   * (backpressure: we never queue up more than one outstanding request).
   */
  requestStep(force: Vec2): void {
    if (this.busy || !this.worker) return;

    this.busy = true;
    this.lastStepSentAt = performance.now();
    this.worker.postMessage({
      type: 'step',
      forces: { fx: force.x, fy: force.y },
      steps: this.stepCount,
    });
  }

  private handleMessage(e: MessageEvent): void {
    const msg = e.data;
    if (msg.type !== 'result') return;

    const elapsed = performance.now() - this.lastStepSentAt;
    this.adaptStepCount(elapsed);

    this.velocityX = new Float32Array(msg.velocityX);
    this.velocityY = new Float32Array(msg.velocityY);
    this.busy = false;
  }

  /**
   * Adjust the number of LBM steps per request so that worker round-trips
   * stay close to TARGET_MS.
   */
  private adaptStepCount(elapsed: number): void {
    if (elapsed < TARGET_MS * 0.7 && this.stepCount < MAX_STEPS) {
      this.stepCount = Math.min(this.stepCount + 1, MAX_STEPS);
    } else if (elapsed > TARGET_MS * 1.3 && this.stepCount > MIN_STEPS) {
      this.stepCount = Math.max(this.stepCount - 1, MIN_STEPS);
    }
  }

  /** Velocity at grid cell (x, y). Returns {x: 0, y: 0} if out-of-bounds. */
  getVelocity(x: number, y: number): Vec2 {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) {
      return { x: 0, y: 0 };
    }
    const idx = y * this.width + x;
    return { x: this.velocityX[idx], y: this.velocityY[idx] };
  }

  /** Full velocity arrays (read-only views of current buffers). */
  getVelocityField(): { vx: Float32Array; vy: Float32Array } {
    return { vx: this.velocityX, vy: this.velocityY };
  }

  /** True while a step request is in-flight. */
  isBusy(): boolean {
    return this.busy;
  }

  /** Terminate the worker and release resources. */
  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    this.busy = false;
  }
}
