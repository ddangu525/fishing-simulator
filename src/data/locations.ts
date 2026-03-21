import { TerrainGrid } from '../core/terrain';
import { CellType } from '../core/types';

/**
 * Fishing location definitions.
 *
 * Each location has geographic coordinates (for astronomy), terrain
 * generation parameters, and flavor text. The terrain generator uses
 * these parameters to build a unique underwater landscape.
 */

// ---------------------------------------------------------------------------
// Terrain helper functions (shared by all locations)
// ---------------------------------------------------------------------------

function addReef(t: TerrainGrid, cx: number, cy: number, r: number, peak: number): void {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(t.width - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(t.height - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      if (d <= r) {
        const depth = peak + (t.getDepth(x, y) - peak) * (d / r);
        if (depth > t.getDepth(x, y)) t.setDepth(x, y, depth);
      }
    }
}

function addChannel(t: TerrainGrid, cx: number, cy: number, rx: number, ry: number, depth: number): void {
  const x0 = Math.max(0, Math.floor(cx - rx));
  const x1 = Math.min(t.width - 1, Math.ceil(cx + rx));
  const y0 = Math.max(0, Math.floor(cy - ry));
  const y1 = Math.min(t.height - 1, Math.ceil(cy + ry));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const nx = (x - cx) / rx, ny = (y - cy) / ry;
      const d = Math.sqrt(nx * nx + ny * ny);
      if (d <= 1) {
        const v = t.getDepth(x, y) + (depth - t.getDepth(x, y)) * (1 - d);
        if (v < t.getDepth(x, y)) t.setDepth(x, y, v);
      }
    }
}

function addLedge(t: TerrainGrid, x0: number, y0: number, x1: number, y1: number, depth: number): void {
  for (let y = Math.max(0, y0); y <= Math.min(t.height - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(t.width - 1, x1); x++)
      t.setDepth(x, y, depth);
}

function fillRock(t: TerrainGrid, xStart: number): void {
  for (let y = 0; y < t.height; y++)
    for (let x = xStart; x < t.width; x++) {
      t.setCellType(x, y, CellType.Solid);
      t.setDepth(x, y, 2);
    }
}

function fillSand(t: TerrainGrid, x0: number, y0: number, x1: number, y1: number, depth: number): void {
  for (let y = Math.max(0, y0); y <= Math.min(t.height - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(t.width - 1, x1); x++) {
      t.setCellType(x, y, CellType.Sand);
      t.setDepth(x, y, depth);
    }
}

function baseGradient(t: TerrainGrid, rockX: number, deepDepth: number, shallowDepth: number): void {
  for (let y = 0; y < t.height; y++)
    for (let x = 0; x < rockX; x++) {
      const p = x / rockX;
      t.setDepth(x, y, deepDepth + (shallowDepth - deepDepth) * p);
    }
}

// ---------------------------------------------------------------------------
// Location interface
// ---------------------------------------------------------------------------

export interface FishingLocation {
  id: string;
  name: string;
  nameKo: string;
  description: string;
  lat: number;
  lng: number;
  /** Base water temperature (surface, °C) */
  surfaceTemp: number;
  bottomTemp: number;
  /** Create the terrain grid for this location */
  createTerrain: () => TerrainGrid;
}

// ---------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------

export const LOCATIONS: FishingLocation[] = [
  {
    id: 'geoje',
    name: 'Geoje Island',
    nameKo: '거제도 갯바위',
    description: '남해안 대표 갯바위. 암초와 수로가 발달, 감성돔 명당',
    lat: 34.88,
    lng: 128.62,
    surfaceTemp: 22,
    bottomTemp: 17,
    createTerrain: () => {
      const t = new TerrainGrid(1000, 500);
      baseGradient(t, 700, -22, -2);
      fillRock(t, 700);
      addReef(t, 400, 200, 40, -3);
      addReef(t, 550, 300, 70, -2);
      addChannel(t, 250, 100, 60, 30, -22);
      addChannel(t, 460, 350, 50, 25, -20);
      addLedge(t, 580, 200, 660, 300, -5);
      fillSand(t, 100, 400, 200, 499, -18);
      return t;
    },
  },
  {
    id: 'jeju',
    name: 'Jeju Island',
    nameKo: '제주도 서귀포',
    description: '화산 지형, 급경사 해저. 벵에돔·돌돔의 천국',
    lat: 33.25,
    lng: 126.57,
    surfaceTemp: 24,
    bottomTemp: 18,
    createTerrain: () => {
      // Jeju: steep volcanic drop-off, scattered boulders
      const t = new TerrainGrid(1000, 500);
      // Steep gradient: -30m at left, -3m near rock
      baseGradient(t, 650, -30, -3);
      fillRock(t, 650);
      // Volcanic boulders (many small reefs)
      addReef(t, 200, 150, 25, -5);
      addReef(t, 350, 250, 30, -4);
      addReef(t, 450, 100, 20, -6);
      addReef(t, 300, 350, 35, -3);
      addReef(t, 500, 400, 25, -2);
      addReef(t, 150, 300, 20, -8);
      // Deep channel off the coast
      addChannel(t, 100, 250, 80, 40, -30);
      // Rocky ledge near shore
      addLedge(t, 550, 150, 630, 250, -4);
      return t;
    },
  },
  {
    id: 'tongyeong',
    name: 'Tongyeong',
    nameKo: '통영 사량도',
    description: '다도해 사이 좁은 수로, 조류가 빠른 포인트',
    lat: 34.85,
    lng: 128.43,
    surfaceTemp: 21,
    bottomTemp: 16,
    createTerrain: () => {
      // Tongyeong: moderate depth, strong current channels between islands
      const t = new TerrainGrid(1000, 500);
      baseGradient(t, 700, -18, -3);
      fillRock(t, 700);
      // Island rock outcrop on the left side (creates channel between)
      for (let y = 150; y < 350; y++)
        for (let x = 50; x < 150; x++) {
          const dist = Math.sqrt((x - 100) ** 2 + (y - 250) ** 2);
          if (dist < 80) {
            t.setCellType(x, y, CellType.Solid);
            t.setDepth(x, y, dist < 40 ? 3 : -1);
          }
        }
      // Narrow deep channel between island and shore
      addChannel(t, 400, 250, 30, 200, -20);
      // Scattered reefs
      addReef(t, 300, 120, 30, -4);
      addReef(t, 500, 380, 40, -3);
      addReef(t, 600, 200, 35, -2);
      // Sand flats
      fillSand(t, 200, 50, 350, 120, -12);
      return t;
    },
  },
  {
    id: 'pohang',
    name: 'Pohang',
    nameKo: '포항 호미곶',
    description: '동해안 사질/암반 혼합. 광어·우럭 바닥낚시 명소',
    lat: 36.08,
    lng: 129.57,
    surfaceTemp: 20,
    bottomTemp: 14,
    createTerrain: () => {
      // Pohang: east coast, gradual sandy slope with rock patches
      const t = new TerrainGrid(1000, 500);
      baseGradient(t, 750, -25, -1);
      fillRock(t, 750);
      // Large sand areas (east coast characteristic)
      fillSand(t, 0, 0, 400, 499, -20);
      fillSand(t, 400, 300, 600, 499, -10);
      // Scattered rock patches in the sand
      addReef(t, 250, 200, 45, -8);
      addReef(t, 450, 150, 30, -5);
      addReef(t, 350, 400, 25, -12);
      // Drop-off edge
      addChannel(t, 150, 250, 40, 100, -25);
      // Nearshore ledge
      addLedge(t, 600, 100, 700, 300, -3);
      return t;
    },
  },
  {
    id: 'yeosu',
    name: 'Yeosu',
    nameKo: '여수 금오도',
    description: '리아스식 해안, 복잡한 조류. 참돔·농어 대물 포인트',
    lat: 34.50,
    lng: 127.73,
    surfaceTemp: 23,
    bottomTemp: 17,
    createTerrain: () => {
      // Yeosu: complex rias coastline, many small coves
      const t = new TerrainGrid(1000, 500);
      baseGradient(t, 680, -20, -2);
      fillRock(t, 680);
      // Irregular rocky coastline (coves)
      for (let y = 0; y < 500; y++) {
        const indent = Math.sin(y * 0.02) * 40 + Math.sin(y * 0.05) * 20;
        const rockStart = 680 + Math.floor(indent);
        for (let x = Math.max(0, rockStart); x < 1000; x++) {
          t.setCellType(x, y, CellType.Solid);
          t.setDepth(x, y, 2);
        }
      }
      // Dense reef system
      addReef(t, 300, 100, 50, -3);
      addReef(t, 400, 300, 45, -4);
      addReef(t, 200, 400, 35, -5);
      addReef(t, 550, 200, 60, -2);
      addReef(t, 500, 450, 30, -3);
      // Channels between reefs
      addChannel(t, 350, 200, 40, 60, -18);
      addChannel(t, 450, 400, 30, 40, -16);
      return t;
    },
  },
  {
    id: 'ulleungdo',
    name: 'Ulleung Island',
    nameKo: '울릉도',
    description: '화산섬 절벽 아래 초급심. 방어·부시리 대물 원정',
    lat: 37.50,
    lng: 130.87,
    surfaceTemp: 19,
    bottomTemp: 12,
    createTerrain: () => {
      // Ulleungdo: very steep volcanic cliffs, deep water right off shore
      const t = new TerrainGrid(1000, 500);
      // Very steep: -40m just 200 cells from shore
      for (let y = 0; y < 500; y++)
        for (let x = 0; x < 600; x++) {
          const p = x / 600;
          // Exponential curve for dramatic cliff face
          const depth = -40 + 38 * (p * p);
          t.setDepth(x, y, depth);
        }
      fillRock(t, 600);
      // Underwater cliff ledges
      addLedge(t, 450, 50, 580, 150, -5);
      addLedge(t, 400, 300, 550, 400, -8);
      // Deep boulder
      addReef(t, 200, 250, 40, -15);
      addReef(t, 350, 150, 30, -10);
      // Abyss channel
      addChannel(t, 100, 250, 60, 80, -40);
      return t;
    },
  },
];

/** Get a location by ID. */
export function getLocation(id: string): FishingLocation | undefined {
  return LOCATIONS.find(l => l.id === id);
}

/** Default location ID. */
export const DEFAULT_LOCATION_ID = 'geoje';
