import { CANVAS_WIDTH, CANVAS_HEIGHT, TICK_MS } from './core/types';
import type { ViewMode, SpeedMultiplier } from './core/types';
import { Simulation } from './core/simulation';
import { Renderer } from './render/renderer';

// Canvas setup
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const scale = Math.min(window.innerWidth / CANVAS_WIDTH, window.innerHeight / CANVAS_HEIGHT);
canvas.style.width = `${CANVAS_WIDTH * scale}px`;
canvas.style.height = `${CANVAS_HEIGHT * scale}px`;

// Initialize
const simulation = new Simulation();
const renderer = new Renderer();
let viewMode: ViewMode = 'normal';
let lastTime = performance.now();
let tickAccumulator = 0;

// Game loop
function gameLoop(now: number): void {
  const dt = now - lastTime;
  lastTime = now;

  // Accumulate time for simulation ticks
  if (!simulation.isPaused()) {
    tickAccumulator += dt;
    while (tickAccumulator >= TICK_MS) {
      simulation.tick(TICK_MS);
      tickAccumulator -= TICK_MS;
    }
  }

  // Render at 60fps regardless
  renderer.render(ctx, simulation, viewMode, now);

  requestAnimationFrame(gameLoop);
}

// Keyboard input
document.addEventListener('keydown', (e: KeyboardEvent) => {
  switch (e.key) {
    case 'Tab':
      e.preventDefault();
      viewMode = viewMode === 'normal' ? 'omniscient' : 'normal';
      break;
    case '1':
      simulation.setSpeed(0.1 as SpeedMultiplier);
      break;
    case '2':
      simulation.setSpeed(1 as SpeedMultiplier);
      break;
    case '3':
      simulation.setSpeed(10 as SpeedMultiplier);
      break;
    case ' ':
      e.preventDefault();
      simulation.setPaused(!simulation.isPaused());
      break;
    case 'q':
    case 'Q':
      renderer.getCamera().setAngle(renderer.getCamera().getAngle() - 5);
      break;
    case 'e':
    case 'E':
      renderer.getCamera().setAngle(renderer.getCamera().getAngle() + 5);
      break;
  }
});

// Mouse wheel for camera angle
canvas.addEventListener('wheel', (e: WheelEvent) => {
  e.preventDefault();
  const delta = e.deltaY > 0 ? 5 : -5;
  renderer.getCamera().setAngle(renderer.getCamera().getAngle() + delta);
}, { passive: false });

// Start
requestAnimationFrame(gameLoop);
