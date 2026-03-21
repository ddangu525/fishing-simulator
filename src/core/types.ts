/** 시뮬레이션 상수 */
export const GRID_WIDTH = 1000;
export const GRID_HEIGHT = 500;
export const CELL_SIZE = 0.1;
export const MAX_DEPTH = 25;
export const TICK_MS = 100;

export const PLANKTON_GRID_WIDTH = 250;
export const PLANKTON_GRID_HEIGHT = 125;
export const PLANKTON_CELL_SIZE = 0.4;

export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 500;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export enum CellType {
  Fluid = 0,
  Solid = 1,
  Sand = 2,
}

export enum WeatherClass {
  Clear = 'clear',
  Cloudy = 'cloudy',
  Rainy = 'rainy',
  Storm = 'storm',
  Typhoon = 'typhoon',
}

export interface TidalInfo {
  waterLevel: number;
  multtae: number;
  isSari: boolean;
  isJogeum: boolean;
  direction: 'rising' | 'falling';
  currentForce: Vec2;
}

export interface WeatherState {
  pressure: number;
  temperature: number;
  windDirection: number;
  windSpeed: number;
  humidity: number;
  weatherClass: WeatherClass;
  waveHeight: number;
  surfaceTemp: number;
  bottomTemp: number;
}

export interface SimTime {
  timestamp: number;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  lunarMonth: number;
  lunarDay: number;
  moonPhase: number;
}

export type SpeedMultiplier = 0.1 | 1 | 10 | 100;
export type ViewMode = 'normal' | 'omniscient' | 'cross-section';

export enum GrowthStage {
  Juvenile = 'juvenile',
  Adult = 'adult',
}

export interface FishAgent {
  id: number;
  speciesId: string;
  position: Vec3;
  velocity: Vec2;
  growthStage: GrowthStage;
  energy: number;
  isActive: boolean;
}

export type WorkerMessage =
  | { type: 'init'; terrain: ArrayBuffer; width: number; height: number; }
  | { type: 'step'; forces: { fx: number; fy: number }; steps: number; }
  | { type: 'result'; velocityX: ArrayBuffer; velocityY: ArrayBuffer; };
