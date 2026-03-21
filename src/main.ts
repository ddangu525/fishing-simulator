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
      if (viewMode === 'normal') viewMode = 'omniscient';
      else if (viewMode === 'omniscient') viewMode = 'cross-section';
      else viewMode = 'normal';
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
    case '4':
      simulation.setSpeed(100 as SpeedMultiplier);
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
    case 'a':
    case 'A':
      renderer.getCamera().setYaw(renderer.getCamera().getYaw() - 5);
      break;
    case 'd':
    case 'D':
      renderer.getCamera().setYaw(renderer.getCamera().getYaw() + 5);
      break;
    case 'r':
    case 'R':
      renderer.getCamera().setYaw(0);
      renderer.getCamera().setAngle(45);
      break;
  }
});

// Mouse wheel for camera angle
canvas.addEventListener('wheel', (e: WheelEvent) => {
  e.preventDefault();
  const delta = e.deltaY > 0 ? 5 : -5;
  renderer.getCamera().setAngle(renderer.getCamera().getAngle() + delta);
}, { passive: false });

// Mouse drag for camera orbit (horizontal = yaw, vertical = pitch)
let isDragging = false;
let dragStartX = 0;
let dragStartY = 0;
let dragStartYaw = 0;
let dragStartAngle = 0;

canvas.addEventListener('mousedown', (e: MouseEvent) => {
  isDragging = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragStartYaw = renderer.getCamera().getYaw();
  dragStartAngle = renderer.getCamera().getAngle();
  canvas.style.cursor = 'grabbing';
});

document.addEventListener('mousemove', (e: MouseEvent) => {
  if (!isDragging) return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;

  // Horizontal drag → yaw (90° across full canvas width)
  const yawSensitivity = 90 / CANVAS_WIDTH;
  renderer.getCamera().setYaw(dragStartYaw - dx * yawSensitivity);

  // Vertical drag → pitch (30° across full canvas height)
  const pitchSensitivity = 30 / CANVAS_HEIGHT;
  renderer.getCamera().setAngle(dragStartAngle + dy * pitchSensitivity);
});

document.addEventListener('mouseup', () => {
  if (isDragging) {
    isDragging = false;
    canvas.style.cursor = 'grab';
  }
});

canvas.style.cursor = 'grab';

// Date-time picker
const datePicker = document.getElementById('date-picker') as HTMLInputElement;
const now = new Date();
const pad = (n: number) => String(n).padStart(2, '0');
datePicker.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
datePicker.addEventListener('change', () => {
  if (!datePicker.value) return;
  simulation.setDate(new Date(datePicker.value));
});

// Start
requestAnimationFrame(gameLoop);
