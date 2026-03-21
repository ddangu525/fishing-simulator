import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { TICK_MS, GRID_WIDTH, GRID_HEIGHT } from './core/types';
import type { ViewMode, SpeedMultiplier, FishAgent } from './core/types';
import { Simulation } from './core/simulation';
import { TerrainBuilder } from './render3d/terrain-builder';
import { WaterSystem } from './render3d/water-system';
import { FishBuilder } from './render3d/fish-builder';
import { FishermanBuilder } from './render3d/fisherman-builder';
import { SkySystem } from './render3d/sky-system';
import { WeatherFX } from './render3d/weather-fx';
import { HUDOverlay } from './render3d/hud-overlay';
import { CompassOverlay } from './render3d/compass';
import { getSpecies } from './data/fish-species';

// =============================================================================
// DOM Setup
// =============================================================================

const wrapper = document.getElementById('game-wrapper')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const datePicker = document.getElementById('date-picker') as HTMLInputElement;

// =============================================================================
// Three.js Scene
// =============================================================================

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x4488cc);
scene.fog = new THREE.Fog(0x4488cc, 60, 150);

const camera = new THREE.PerspectiveCamera(
  50,
  window.innerWidth / window.innerHeight,
  0.1,
  500,
);

// Fisherman world position: grid x=73 → world x=23, rock surface y≈3
const FM = new THREE.Vector3(23, 3, 0);

// Initial camera: behind fisherman looking toward sea
camera.position.set(FM.x + 8, FM.y + 8, FM.z + 15);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(FM.x - 5, 0, FM.z); // initial target
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 8;
controls.maxDistance = 120;
controls.maxPolarAngle = Math.PI * 0.48;
controls.update();

/**
 * Dynamic camera target: push the look-at point PAST the fisherman
 * so the fisherman appears at the screen edge, not center.
 * - From behind: fisherman at bottom, sea fills top
 * - From side: fisherman at one edge, sea fills rest
 * - Zoomed out: fisherman pushed further to edge
 */
const _dirVec = new THREE.Vector3();
function updateDynamicTarget(): void {
  _dirVec.subVectors(FM, camera.position);
  _dirVec.y = 0;
  _dirVec.normalize();

  const dist = camera.position.distanceTo(FM);
  const lookAhead = Math.max(8, dist * 0.35);

  controls.target.copy(FM).addScaledVector(_dirVec, lookAhead);
  controls.target.y = Math.max(-3, controls.target.y);
}

// =============================================================================
// Simulation
// =============================================================================

const simulation = new Simulation();

// =============================================================================
// 3D World: terrain + water + fisherman + fish
// =============================================================================

// Terrain
const terrainBuilder = new TerrainBuilder();
const terrainGroup = terrainBuilder.build(simulation.getTerrain());
scene.add(terrainGroup);

// Water (animated, weather-responsive)
const waterSystem = new WaterSystem(scene);

// Fisherman + equipment
const fishermanBuilder = new FishermanBuilder();
const { group: fishermanGroup, bobber } = fishermanBuilder.build();
fishermanGroup.position.copy(FM);
scene.add(fishermanGroup);

const equipmentGroup = fishermanBuilder.buildEquipment();
equipmentGroup.position.copy(FM);
scene.add(equipmentGroup);

// Fish (created from simulation agents)
const fishBuilder = new FishBuilder();
const FISH_PALETTE: Record<string, number> = {
  black_bream: 0x8899AA, red_bream: 0xDD5555, rockfish: 0xA06040,
  black_rockfish: 0x556677, sea_bass: 0xBBCCDD, girella: 0x44886A,
  parrotfish: 0x8888A0, mullet: 0x66AA66, halfbeak: 0x99CCDD,
  mackerel: 0x3388BB, horse_mackerel: 0xCCBB55, greenling: 0x509050,
  surf_perch: 0xD0A870, puffer: 0xE0D080, flounder: 0x907050,
  spear_squid: 0xAA77CC, octopus: 0xBB4444, blue_crab: 0x4488BB,
  sea_urchin: 0x775599, starfish: 0xDD8833, top_shell: 0x806040,
};

interface FishEntry {
  mesh: THREE.Group;
  agent: FishAgent;
}
const fishMeshes: FishEntry[] = [];

function rebuildFish(): void {
  // Remove old meshes
  for (const f of fishMeshes) scene.remove(f.mesh);
  fishMeshes.length = 0;

  const agents = simulation.getAgents();
  // Limit to 300 meshes for performance
  const subset = agents.filter(a => a.isActive).slice(0, 300);
  for (const agent of subset) {
    const species = getSpecies(agent.speciesId);
    if (!species || !species.mobile) continue;
    const color = FISH_PALETTE[agent.speciesId] ?? 0x6688AA;
    const size = 0.8 + (species.speed / 10) * 1.2;
    const mesh = fishBuilder.createFish(color, size);
    scene.add(mesh);
    fishMeshes.push({ mesh, agent });
  }
}
rebuildFish();

// =============================================================================
// Sky system, weather FX
// =============================================================================

const skySystem = new SkySystem(scene);
const weatherFX = new WeatherFX(scene);

// =============================================================================
// HUD + Compass
// =============================================================================

const hudOverlay = new HUDOverlay(wrapper);
const compassOverlay = new CompassOverlay(wrapper);

// =============================================================================
// State
// =============================================================================

let viewMode: ViewMode = 'normal';
let lastTime = performance.now();
let tickAccumulator = 0;

// =============================================================================
// Date picker initialization
// =============================================================================

const pad = (n: number) => String(n).padStart(2, '0');
// Sync picker to simulation start time (06:00 today)
const simStart = simulation.getTime();
datePicker.value = `${simStart.year}-${pad(simStart.month)}-${pad(simStart.day)}T${pad(simStart.hour)}:${pad(simStart.minute)}`;
datePicker.addEventListener('change', () => {
  if (!datePicker.value) return;
  simulation.setDate(new Date(datePicker.value));
});

// =============================================================================
// Input handling
// =============================================================================

document.addEventListener('keydown', (e: KeyboardEvent) => {
  switch (e.key) {
    case 'Tab':
      e.preventDefault();
      // Cycle: normal -> omniscient -> normal (no cross-section in 3D)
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
    case '4':
      simulation.setSpeed(100 as SpeedMultiplier);
      break;
    case ' ':
      e.preventDefault();
      simulation.setPaused(!simulation.isPaused());
      break;
    case 'r':
    case 'R':
      camera.position.set(FM.x + 8, FM.y + 8, FM.z + 15);
      updateDynamicTarget();
      controls.update();
      break;
  }
});

// =============================================================================
// Window resize
// =============================================================================

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
});

// =============================================================================
// Game loop
// =============================================================================

function gameLoop(nowMs: number): void {
  const dt = nowMs - lastTime;
  lastTime = nowMs;
  const dtSec = dt / 1000;

  // --- Simulation tick ---
  if (!simulation.isPaused()) {
    tickAccumulator += dt;
    while (tickAccumulator >= TICK_MS) {
      simulation.tick(TICK_MS);
      tickAccumulator -= TICK_MS;
    }
  }

  // --- Get simulation state ---
  const simTime = simulation.getTime();
  const weather = simulation.getWeather();
  const tidal = simulation.getTidalInfo();
  const hour = simTime.hour + simTime.minute / 60;

  // --- Update 3D systems ---
  skySystem.update(hour, weather.weatherClass, weather.windSpeed);
  weatherFX.update(dtSec, weather.weatherClass, weather.windSpeed, weather.waveHeight);
  waterSystem.update(nowMs / 1000, weather.windSpeed, weather.waveHeight, weather.weatherClass);

  // Omniscient mode: make water more transparent
  if (viewMode === 'omniscient') {
    waterSystem.setOpacity(0.2);
  } else {
    waterSystem.setOpacity(0.32);
  }

  // Bobber animation
  bobber.position.y = -1.8 + Math.sin(nowMs * 0.002) * 0.15;

  // --- Update fish positions from simulation agents ---
  const terrain = simulation.getTerrain();
  for (const f of fishMeshes) {
    const a = f.agent;
    if (!a.isActive) { f.mesh.visible = false; continue; }
    f.mesh.visible = viewMode === 'omniscient';
    // Grid → world coordinates
    const wx = (a.position.x / GRID_WIDTH) * 100 - 50;
    const wz = (a.position.y / GRID_HEIGHT) * 50 - 25;
    // Clamp depth: fish must stay above terrain surface + 0.5m margin
    const gx = Math.min(terrain.width - 1, Math.max(0, Math.floor(a.position.x)));
    const gy = Math.min(terrain.height - 1, Math.max(0, Math.floor(a.position.y)));
    const floorDepth = terrain.getDepth(gx, gy);
    const wy = Math.max(floorDepth + 0.5, Math.min(-0.3, a.position.z));
    f.mesh.position.set(wx, wy, wz);
    // Face movement direction
    if (Math.abs(a.velocity.x) > 0.01 || Math.abs(a.velocity.y) > 0.01) {
      f.mesh.rotation.y = -Math.atan2(a.velocity.x, a.velocity.y);
    }
  }

  // --- Dynamic camera target (fisherman pushed to edge based on angle + zoom) ---
  updateDynamicTarget();
  controls.update();

  // --- Render ---
  renderer.render(scene, camera);

  // --- Update HUD ---
  hudOverlay.update(
    simTime,
    weather,
    tidal,
    simulation.getSpeed(),
    viewMode,
    simulation.isPaused(),
  );

  // --- Update compass ---
  compassOverlay.update(camera);

  requestAnimationFrame(gameLoop);
}

// Start
requestAnimationFrame(gameLoop);
