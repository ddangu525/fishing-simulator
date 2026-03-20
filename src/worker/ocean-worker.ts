import { LBMKernel } from './lbm-kernel';
import type { WorkerMessage } from '../core/types';

let kernel: LBMKernel | null = null;

self.onmessage = (e: MessageEvent<WorkerMessage>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    kernel = new LBMKernel(msg.width, msg.height);
    kernel.setTerrain(new Uint8Array(msg.terrain));
    return;
  }
  if (msg.type === 'step' && kernel) {
    kernel.step(msg.steps, msg.forces);
    const { vx, vy } = kernel.getVelocityField();
    const vxBuf = vx.buffer as ArrayBuffer;
    const vyBuf = vy.buffer as ArrayBuffer;
    (self as unknown as Worker).postMessage(
      { type: 'result', velocityX: vxBuf, velocityY: vyBuf } satisfies WorkerMessage,
      [vxBuf, vyBuf]
    );
  }
};
