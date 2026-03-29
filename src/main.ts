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
import { HUDOverlay, LegendEntry } from './render3d/hud-overlay';
import { CompassOverlay } from './render3d/compass';
import { SoundSystem } from './audio/sound-system';
import { SurfaceActivity } from './render3d/surface-activity';
import { getSpecies } from './data/fish-species';
import { findFishermanPosition } from './data/locations';
import { StrategyAnalyzer } from './core/strategy';
import type { FishForecast, Forecast24h } from './core/strategy';
import { FishingSystem } from './core/fishing';
import { CatchLog } from './core/catch-log';
import { Encyclopedia } from './ui/encyclopedia';
import { SessionStats } from './core/session-stats';
import { FishingVisuals } from './render3d/fishing-visuals';
import { EcologyOverlay } from './render3d/ecology-overlay';
import { TerrainLabels } from './render3d/terrain-labels';
import { ForecastPanel } from './render3d/forecast-panel';
import { CurrentParticles } from './render3d/current-particles';
import { HarmonicTidalSystem, RealTidalSystem, type TidalProvider } from './core/tidal';
import { fetchTidePredictions, fetchWaterTemp } from './data/khoa-client';
import { KHOA_STATION_MAP } from './data/khoa-stations';
import { ScreenshotCapture } from './ui/screenshot';
import { DateCompare, computeCompareData } from './ui/date-compare';

// =============================================================================
// DOM Setup
// =============================================================================

const wrapper = document.getElementById('game-wrapper')!;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const datePicker = document.getElementById('date-picker') as HTMLInputElement;

// =============================================================================
// Three.js Scene
// =============================================================================

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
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

// =============================================================================
// Simulation (must be created before FM calculation)
// =============================================================================

const simulation = new Simulation();

// Fisherman world position: calculated from terrain
function computeFishermanPos(): THREE.Vector3 {
  const pos = findFishermanPosition(simulation.getTerrain(), simulation.getLocation());
  return new THREE.Vector3(pos.worldX, pos.worldY, pos.worldZ);
}
let FM = computeFishermanPos();

// Initial camera: behind fisherman looking toward sea
camera.position.set(FM.x + 8, FM.y + 8, FM.z + 15);

const controls = new OrbitControls(camera, renderer.domElement);
// Fixed target: slightly toward sea from fisherman (stable orbit pivot)
controls.target.set(FM.x - 5, FM.y - 2, FM.z);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 8;
controls.maxDistance = 120;
controls.maxPolarAngle = Math.PI * 0.85; // can look down steeply
controls.minPolarAngle = 0.01; // can look almost straight up at sky
controls.update();

// =============================================================================
// 3D World: terrain + water + fisherman + fish
// =============================================================================

// Terrain
const terrainBuilder = new TerrainBuilder();
let terrainGroup = terrainBuilder.build(simulation.getTerrain(), simulation.getLocation().rockColor);
scene.add(terrainGroup);

// Water (animated, weather-responsive)
const waterSystem = new WaterSystem(scene);

// Surface activity (splashes from near-surface fish)
const surfaceActivity = new SurfaceActivity(scene);

// Ecology overlay (seaweed + plankton visualization in omniscient mode)
const ecologyOverlay = new EcologyOverlay(scene);

// Current particles (tidal current streamlines, omniscient mode)
const currentParticles = new CurrentParticles(scene);

// Fisherman + equipment
const fishermanBuilder = new FishermanBuilder();
const { group: fishermanGroup, bobber, parts: fishermanParts } = fishermanBuilder.build();
fishermanGroup.position.copy(FM);
scene.add(fishermanGroup);

const equipmentGroup = fishermanBuilder.buildEquipment();
equipmentGroup.position.copy(FM);
scene.add(equipmentGroup);

// Lantern (placed beside fisherman, activated at night)
const { group: lanternGroup, light: lanternLight } = fishermanBuilder.buildLantern();
lanternGroup.position.set(FM.x + 1.2, FM.y + 0, FM.z - 0.5);
scene.add(lanternGroup);

// Environment props (lighthouse, tetrapods, platform, bollard)
let envGroup = fishermanBuilder.buildEnvironment(simulation.getLocation().envProps);
envGroup.position.copy(FM);
scene.add(envGroup);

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
  // Don't filter by isActive — create meshes for ALL mobile agents
  // Visibility is controlled per-frame in the game loop
  const active = agents.filter(a => getSpecies(a.speciesId)?.mobile);

  // Group by species, then sample proportionally (max 400 total)
  const MAX_MESHES = 400;
  const bySpecies = new Map<string, FishAgent[]>();
  for (const a of active) {
    const arr = bySpecies.get(a.speciesId) ?? [];
    arr.push(a);
    bySpecies.set(a.speciesId, arr);
  }

  // Each species gets at least 2 representatives, rest distributed proportionally
  const speciesCount = bySpecies.size;
  const minPerSpecies = Math.min(2, Math.floor(MAX_MESHES / speciesCount));
  let remaining = MAX_MESHES - minPerSpecies * speciesCount;
  const subset: FishAgent[] = [];

  for (const [, agents] of bySpecies) {
    // Shuffle then take min + proportional share
    const shuffled = agents.sort(() => Math.random() - 0.5);
    const proportional = Math.floor((agents.length / active.length) * remaining);
    const take = Math.min(shuffled.length, minPerSpecies + proportional);
    subset.push(...shuffled.slice(0, take));
  }

  for (const agent of subset) {
    const species = getSpecies(agent.speciesId);
    if (!species) continue;
    const color = FISH_PALETTE[agent.speciesId] ?? 0x6688AA;
    const baseSize = 0.8 + (species.speed / 10) * 1.2;
    // Individual size variation: ±30% using agent ID as seed
    const sizeVariation = 0.7 + ((agent.id * 7919) % 100) / 100 * 0.6;
    const size = baseSize * sizeVariation;
    const mesh = fishBuilder.createCreature(agent.speciesId, color, size);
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
const soundSystem = new SoundSystem();

// =============================================================================
// Fishing system
// =============================================================================

const catchLog = new CatchLog();
const encyclopedia = new Encyclopedia(wrapper, catchLog);

const fishingSystem = new FishingSystem();
const fishingVisuals = new FishingVisuals(scene);
const sessionStats = new SessionStats();
fishingSystem.setLocationId(simulation.getLocation().id);
fishingSystem.onNibble = () => { soundSystem.playBite(); sessionStats.recordBite(); };
fishingSystem.onCatch = (fish) => {
  soundSystem.playCatch();
  catchLog.add(fish);
  sessionStats.recordCatch(fish);
};
fishingSystem.onEscape = () => { soundSystem.playSplash(); sessionStats.recordEscape(); };
fishingSystem.onReel = () => soundSystem.playReel();
hudOverlay.setSpeedChangeCallback((speed) => {
  simulation.setSpeed(speed);
});
hudOverlay.setWeatherChangeCallback((wc) => {
  simulation.forceWeather(wc);
});
hudOverlay.onTimeChange = (date) => {
  simulation.setDate(date);
  rebuildFish();
  reloadSimulation(date, simulation.getLocation().id);
};

// =============================================================================
// KHOA data reload (date/location change → fetch → rebuild simulation)
// =============================================================================

let reloadAbort: AbortController | null = null;
let reloadSeq = 0;

/**
 * Reload simulation with KHOA real data for the given date and location.
 * AbortController + sequence number prevents race conditions from rapid changes.
 */
async function reloadSimulation(date: Date, locationId: string): Promise<void> {
  // Cancel any in-flight request
  if (reloadAbort) reloadAbort.abort();
  reloadAbort = new AbortController();
  const seq = ++reloadSeq;
  const signal = reloadAbort.signal;

  hudOverlay.setDataSource('fallback', true); // show loading

  const station = KHOA_STATION_MAP[locationId];
  let usedSource: 'khoa' | 'fallback' = 'fallback';

  try {
    // Fetch tidal predictions + water temperature in parallel
    const [tideResult, tempResult] = await Promise.all([
      station ? fetchTidePredictions(station.tideCode, date, signal) : null,
      station ? fetchWaterTemp(station.tideCode, date, signal) : null,
    ]);

    // Check if this request is still the latest (race condition guard)
    if (seq !== reloadSeq) return;

    // Apply tidal provider
    if (tideResult && tideResult.predictions.length >= 2) {
      currentTidalProvider = new RealTidalSystem(tideResult.predictions);
      usedSource = 'khoa';
    } else {
      currentTidalProvider = new HarmonicTidalSystem(locationId);
    }
    simulation.setTidalProvider(currentTidalProvider);

    // Apply water temperature
    if (tempResult) {
      simulation.setWaterTemp(tempResult.temp);
    }
  } catch (err) {
    if (signal.aborted) return; // Expected — newer request superseded
    console.warn('KHOA fetch failed, using fallback:', err);
    simulation.setTidalProvider(new HarmonicTidalSystem(locationId));
  }

  if (seq !== reloadSeq) return;
  hudOverlay.setDataSource(usedSource);
}

/** Switch to a different fishing location — rebuilds terrain, fish, and repositions fisherman. */
function switchLocation(locationId: string): void {
  simulation.setLocation(locationId);
  fishingSystem.setLocationId(locationId);
  fishingSystem.cancel();
  // Rebuild terrain mesh
  scene.remove(terrainGroup);
  terrainGroup = terrainBuilder.build(simulation.getTerrain(), simulation.getLocation().rockColor);
  scene.add(terrainGroup);
  // Reposition fisherman + equipment + lantern + environment on new terrain
  FM = computeFishermanPos();
  fishermanGroup.position.copy(FM);
  equipmentGroup.position.copy(FM);
  lanternGroup.position.set(FM.x + 1.2, FM.y, FM.z - 0.5);
  scene.remove(envGroup);
  envGroup = fishermanBuilder.buildEnvironment(simulation.getLocation().envProps);
  envGroup.position.copy(FM);
  scene.add(envGroup);
  // Reset camera to new fisherman position
  camera.position.set(FM.x + 8, FM.y + 8, FM.z + 15);
  controls.target.set(FM.x - 5, FM.y - 2, FM.z);
  controls.update();
  // Rebuild terrain labels for new location
  terrainLabels.setFeatures(simulation.getLocation().terrainFeatures ?? []);
  // Rebuild fish
  rebuildFish();
  // Reload KHOA data for current date + new location
  reloadSimulation(new Date(simulation.getTime().timestamp), locationId);
}

hudOverlay.setLocationChangeCallback((id) => {
  switchLocation(id);
  hudOverlay.setActiveLocation(id);
});
hudOverlay.setActiveLocation(simulation.getLocation().id);
hudOverlay.setDataSource('fallback'); // Initial: offline mode until KHOA API is configured
reloadSimulation(new Date(), simulation.getLocation().id);
const forecastPanel = new ForecastPanel(wrapper);
const compassOverlay = new CompassOverlay(wrapper);
const terrainLabels = new TerrainLabels(wrapper);
terrainLabels.setFeatures(simulation.getLocation().terrainFeatures ?? []);
const screenshotCapture = new ScreenshotCapture(renderer);
const dateCompare = new DateCompare(wrapper);

// Wire date compare: recompute when date inputs change
dateCompare.setDateChangeCallback(() => {
  updateDateCompare();
});

function updateDateCompare(): void {
  if (!dateCompare.isVisible()) return;
  const dA = dateCompare.getDateA();
  const dB = dateCompare.getDateB();
  if (!dA || !dB) return;
  const loc = simulation.getLocation();
  const weather = simulation.getWeather();
  const dataA = computeCompareData(dA, weather, currentTidalProvider, loc.id, loc.lat, loc.lng);
  const dataB = computeCompareData(dB, weather, currentTidalProvider, loc.id, loc.lat, loc.lng);
  dateCompare.update(dataA, dataB);
}

// =============================================================================
// State
// =============================================================================

let viewMode: ViewMode = 'normal';
let lastTime = performance.now();
let tickAccumulator = 0;
let legendFrameCounter = 0;
const LANTERN_LEVELS = [0, 1.0, 2.5, 5.0]; // off, low, medium, high
let lanternLevel = 0; // index into LANTERN_LEVELS

const strategy = new StrategyAnalyzer();
let showStrategy = false;
let showStats = false;
let strategyForecasts: FishForecast[] = [];
let forecast24h: Forecast24h | null = null;
let currentTidalProvider: TidalProvider = new HarmonicTidalSystem(simulation.getLocation().id);

// =============================================================================
// Date picker initialization
// =============================================================================

const pad = (n: number) => String(n).padStart(2, '0');
// Sync picker to simulation start time (06:00 today)
const simStart = simulation.getTime();
datePicker.value = `${simStart.year}-${pad(simStart.month)}-${pad(simStart.day)}T${pad(simStart.hour)}:${pad(simStart.minute)}`;
datePicker.addEventListener('change', () => {
  if (!datePicker.value) return;
  const date = new Date(datePicker.value);
  simulation.setDate(date);
  rebuildFish();
  reloadSimulation(date, simulation.getLocation().id);
});

// =============================================================================
// Input handling
// =============================================================================

document.addEventListener('keydown', (e: KeyboardEvent) => {
  // Lazy-init AudioContext on first user gesture
  soundSystem.init();

  // Skip game keys while editing time in HUD (except Escape to dismiss)
  if (hudOverlay.isEditingTime()) {
    if (e.key === 'Escape') hudOverlay.dismissTimeEditor();
    return;
  }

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
    case ' ': {
      e.preventDefault();
      const fState = fishingSystem.getState();
      if (fState === 'nibble') {
        fishingSystem.strike();
      } else if (fState === 'fighting') {
        fishingSystem.setReeling(true);
      } else if (fState === 'idle') {
        simulation.setPaused(!simulation.isPaused());
      }
      break;
    }
    case 'c':
    case 'C':
      if (fishingSystem.getState() === 'idle') {
        fishingSystem.cast(FM.x - 10, FM.z, GRID_WIDTH, GRID_HEIGHT);
        sessionStats.recordCast();
        soundSystem.playSplash();
      }
      break;
    case 'Escape':
      fishingSystem.cancel();
      break;
    case 'r':
    case 'R':
      camera.position.set(FM.x + 8, FM.y + 8, FM.z + 15);
      controls.target.set(FM.x - 5, FM.y - 2, FM.z);
      controls.update();
      break;
    case 'l':
    case 'L':
      lanternLevel = (lanternLevel + 1) % LANTERN_LEVELS.length;
      break;
    case 'm':
    case 'M':
      soundSystem.toggle();
      break;
    case 'f':
    case 'F':
      showStrategy = !showStrategy;
      break;
    case 'e':
    case 'E':
      encyclopedia.toggle();
      break;
    case 'i':
    case 'I':
      showStats = !showStats;
      break;
    case 'p':
    case 'P':
      forecastPanel.toggle();
      break;
    case 'S': {
      // Shift+S: screenshot capture (lowercase 's' is not handled here)
      const st = simulation.getTime();
      const w = simulation.getWeather();
      const ti = simulation.getTidalInfo();
      const loc = simulation.getLocation();
      const topForecasts = strategy.analyze(st, w, ti, loc.id).slice(0, 3);
      screenshotCapture.capture({
        date: `${st.year}-${pad(st.month)}-${pad(st.day)} ${pad(st.hour)}:${pad(st.minute)}`,
        location: loc.nameKo,
        multtae: `${ti.multtae}\uBB3C${ti.isSari ? ' (\uC0AC\uB9AC)' : ti.isJogeum ? ' (\uC870\uAE08)' : ''}`,
        waterTemp: `${w.surfaceTemp.toFixed(1)}\u00B0C`,
        topSpecies: topForecasts.map(f => `${f.nameKo} (${f.score}\uC810)`),
      });
      break;
    }
    case 'k':
    case 'K': {
      dateCompare.toggle();
      if (dateCompare.isVisible()) {
        // Initialize dates: A = current sim date, B = tomorrow
        const simDate = new Date(simulation.getTime().timestamp);
        const tomorrow = new Date(simDate.getTime() + 86_400_000);
        dateCompare.setDateA(simDate);
        dateCompare.setDateB(tomorrow);
        updateDateCompare();
      }
      break;
    }
  }
});

document.addEventListener('keyup', (e: KeyboardEvent) => {
  if (e.key === ' ') {
    fishingSystem.setReeling(false);
  }
});

// Clicking anywhere on canvas dismisses time editor
canvas.addEventListener('mousedown', () => {
  hudOverlay.dismissTimeEditor();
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
  const simDate = new Date(simTime.timestamp);
  const loc = simulation.getLocation();
  skySystem.update(simDate, hour, weather.weatherClass, weather.windSpeed, simTime.moonPhase, loc.lat, loc.lng);
  weatherFX.update(dtSec, weather.weatherClass, weather.windSpeed, weather.waveHeight);
  waterSystem.update(nowMs / 1000, weather.windSpeed, weather.waveHeight, weather.weatherClass);
  soundSystem.updateAmbient(weather.windSpeed, weather.waveHeight);
  waterSystem.setWaterLevel(tidal.waterLevel);

  // Omniscient mode: transparent water to see fish. Normal: opaque realistic water.
  if (viewMode === 'omniscient') {
    waterSystem.setOpacity(0.25);
    currentParticles.setVisible(true);
  } else {
    currentParticles.setVisible(false);
    // Don't override — let weather-based opacity from updateMaterial apply
  }

  // Update current particles (use environment vector field for realistic tidal currents)
  const centerVec = simulation.getEnvironment().getCurrentVector(500, 250);
  const envForce = { x: centerVec.vx, y: centerVec.vz };
  currentParticles.update(dtSec, envForce, tidal.waterLevel);

  // Lantern: L key cycles brightness (off → low → medium → high)
  const lanternTarget = LANTERN_LEVELS[lanternLevel];
  lanternLight.intensity += (lanternTarget - lanternLight.intensity) * 0.1;
  // Lantern glass glow matches intensity
  const glowOpacity = lanternLevel > 0 ? 0.4 + (lanternLevel / 3) * 0.5 : 0.1;
  lanternGroup.traverse((child) => {
    if (child instanceof THREE.Mesh && (child.material as THREE.MeshBasicMaterial).color?.getHex?.() === 0xffaa33) {
      (child.material as THREE.MeshBasicMaterial).opacity = glowOpacity;
    }
  });

  // Bobber animation handled by FishingVisuals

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
    if (floorDepth >= 0) { f.mesh.visible = false; continue; }
    const wy = Math.max(floorDepth + 0.5, Math.min(-0.3, a.position.z));
    f.mesh.position.set(wx, wy, wz);
    // Face movement direction
    if (Math.abs(a.velocity.x) > 0.01 || Math.abs(a.velocity.y) > 0.01) {
      f.mesh.rotation.y = -Math.atan2(a.velocity.x, a.velocity.y);
    }
  }

  // --- Surface activity (splashes) ---
  surfaceActivity.update(dtSec, nowMs / 1000, simulation.getAgents(), tidal.waterLevel, GRID_WIDTH, GRID_HEIGHT);

  // --- Fishing system ---
  fishingSystem.update(dtSec, simulation.getAgents(), simTime, weather, tidal, GRID_WIDTH, GRID_HEIGHT);

  // --- Fishing visuals (bobber animation, hooked fish) ---
  const targetAgent = fishingSystem.getTargetAgent();
  const hookedFishColor = targetAgent ? (FISH_PALETTE[targetAgent.speciesId] ?? 0x6688AA) : 0x6688AA;
  fishingVisuals.update(
    fishingSystem.getState(),
    fishingSystem.getStateTimer(),
    fishingSystem.getTension(),
    bobber,
    FM,
    fishingSystem.getHookWorldPos(),
    hookedFishColor,
    tidal.waterLevel,
    fishingSystem.isFishPulling(),
    fishermanParts,
    targetAgent?.speciesId,
  );

  // --- Camera update ---
  controls.update();

  // --- Terrain labels (projected HTML overlays) ---
  terrainLabels.update(camera, viewMode);

  // --- Render ---
  renderer.render(scene, camera);

  // --- Sync date picker with simulation time ---
  datePicker.value = `${simTime.year}-${pad(simTime.month)}-${pad(simTime.day)}T${pad(simTime.hour)}:${pad(simTime.minute)}`;

  // --- Update HUD ---
  hudOverlay.update(
    simTime,
    weather,
    tidal,
    simulation.getSpeed(),
    viewMode,
    simulation.isPaused(),
  );

  // --- Update pressure trend on HUD ---
  const envForHud = simulation.getEnvironment();
  const hudTrend = envForHud.getPressureTrend(simTime.timestamp / 1000);
  hudOverlay.updatePressureTrend(hudTrend.delta24h);

  // --- Update fishing HUD ---
  hudOverlay.updateFishing(
    fishingSystem.getState(),
    fishingSystem.getTension(),
    fishingSystem.getFightProgress(),
    fishingSystem.getStateTimer(),
    fishingSystem.getCaughtFish(),
  );

  // --- Update compass ---
  compassOverlay.update(camera);

  // --- Update species legend and strategy (every ~60 frames for performance) ---
  legendFrameCounter++;
  if (legendFrameCounter >= 60) {
    legendFrameCounter = 0;
    const counts = new Map<string, number>();
    for (const f of fishMeshes) {
      if (!f.mesh.visible) continue;
      const sid = f.agent.speciesId;
      counts.set(sid, (counts.get(sid) ?? 0) + 1);
    }
    const legendEntries: LegendEntry[] = [];
    for (const [sid, count] of counts) {
      const sp = getSpecies(sid);
      if (!sp) continue;
      legendEntries.push({
        color: FISH_PALETTE[sid] ?? 0x6688AA,
        nameKo: sp.nameKo,
        count,
      });
    }
    legendEntries.sort((a, b) => b.count - a.count);
    hudOverlay.updateLegend(legendEntries, viewMode);

    // Compute strategy forecasts (with environment pressure + sun data)
    const env = simulation.getEnvironment();
    const epochSec = simTime.timestamp / 1000;
    const pressureTrend = env.getPressureTrend(epochSec);
    const sunTimes = env.getSunTimes();
    strategyForecasts = strategy.analyze(simTime, weather, tidal, simulation.getLocation().id, {
      pressureDelta24h: pressureTrend.delta24h,
      sunTimes,
    });

    // Compute 24h forecast (for forecast panel)
    if (forecastPanel.isVisible()) {
      forecast24h = strategy.analyze24h(simTime, weather, currentTidalProvider, simulation.getLocation().id);
    }

    // Update ecology overlay (seaweed + plankton)
    ecologyOverlay.setVisible(viewMode === 'omniscient');
    if (viewMode === 'omniscient') {
      ecologyOverlay.updateSeaweed((x, y) => simulation.getSeaweedDensity(x, y));
      ecologyOverlay.updatePlankton(simulation.getPlanktonGrid(), tidal.waterLevel);
    }
  }

  // --- Update strategy HUD ---
  hudOverlay.updateStrategy(strategyForecasts, showStrategy);

  // --- Update session stats HUD ---
  hudOverlay.updateStats(sessionStats.getData(), sessionStats.getHitRate(), showStats);

  // --- Update forecast panel ---
  if (forecast24h && forecastPanel.isVisible()) {
    const loc = simulation.getLocation();
    forecastPanel.update(forecast24h, new Date(simTime.timestamp), loc.lat, loc.lng, [], []);
  }

  requestAnimationFrame(gameLoop);
}

// Start
requestAnimationFrame(gameLoop);
