import { TerrainGrid } from '../core/terrain';
import { CellType, CELL_SIZE } from '../core/types';

/**
 * Fishing location definitions.
 *
 * Each location has:
 * - Geographic coordinates (for astronomy)
 * - Terrain generation based on real geological characteristics
 * - Rock color matching actual rock type
 * - Temperature profile
 *
 * Geological references:
 * - 거제도: 화강암 + 편마암 (남해안 전형)
 * - 제주도: 현무암 (화산섬, 주상절리)
 * - 통영: 편마암 + 혼펠스 (다도해)
 * - 포항: 퇴적암 + 사암 (동해 해안단구)
 * - 여수: 응회암 + 유문암 (리아스식)
 * - 울릉도: 조면암 + 현무암 (화산 절벽)
 */

// ---------------------------------------------------------------------------
// Terrain helper functions
// ---------------------------------------------------------------------------

/** Smooth noise for natural-looking terrain variation. */
function noise2d(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed) * 43758.5453;
  return n - Math.floor(n);
}

/** Multi-octave noise for more natural variation. */
function fbm(x: number, y: number, seed: number, octaves = 3): number {
  let val = 0, amp = 1, freq = 1, total = 0;
  for (let i = 0; i < octaves; i++) {
    val += noise2d(x * freq, y * freq, seed + i * 100) * amp;
    total += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val / total;
}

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

function fillSand(t: TerrainGrid, x0: number, y0: number, x1: number, y1: number, depth: number): void {
  for (let y = Math.max(0, y0); y <= Math.min(t.height - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(t.width - 1, x1); x++) {
      t.setCellType(x, y, CellType.Sand);
      t.setDepth(x, y, depth);
    }
}

/**
 * Build realistic 갯바위 coastline with:
 * - Rocky peninsulas jutting into the sea (낚시 포인트)
 * - Small coves between rocks
 * - Scattered boulders near shore
 * - Underwater slope
 */
function buildRockShore(
  t: TerrainGrid,
  baseX: number,
  rockHeight: number,
  edgeNoise: number,
  seed: number,
  slopeWidth = 30,
): void {
  // Generate 3-5 rocky peninsulas (갯바위 돌출부)
  const peninsulaCount = 3 + Math.floor(noise2d(seed, 0, 0) * 3);
  const peninsulas: Array<{ cy: number; length: number; width: number }> = [];
  for (let i = 0; i < peninsulaCount; i++) {
    const cy = Math.floor((t.height / (peninsulaCount + 1)) * (i + 1));
    const length = 30 + Math.floor(noise2d(i, seed, 1) * 50); // 30-80 cells into sea
    const width = 15 + Math.floor(noise2d(seed, i, 2) * 25);  // 15-40 cells wide
    peninsulas.push({ cy, length, width });
  }

  for (let y = 0; y < t.height; y++) {
    // Base coastline with noise
    const baseEdgeNoise = (fbm(0, y * 0.01, seed) - 0.5) * edgeNoise;
    let edgeX = baseX + baseEdgeNoise;

    // Check if this Y is within a peninsula — extend rocks further into sea
    for (const p of peninsulas) {
      const distY = Math.abs(y - p.cy);
      if (distY < p.width) {
        // Rounded peninsula shape
        const t2 = distY / p.width;
        const extension = p.length * (1 - t2 * t2); // parabolic shape
        const peninsulaEdge = baseX - extension;
        if (peninsulaEdge < edgeX) {
          edgeX = peninsulaEdge;
        }
      }
    }

    for (let x = Math.max(0, Math.floor(edgeX - slopeWidth)); x < t.width; x++) {
      if (x >= edgeX) {
        // Solid rock above water
        t.setCellType(x, y, CellType.Solid);
        // Height varies with noise for natural rock surface
        const heightNoise = (fbm(x * 0.04, y * 0.04, seed + 50) - 0.5) * 2.5;
        t.setDepth(x, y, rockHeight + heightNoise);
      } else if (x >= edgeX - slopeWidth) {
        // Underwater slope leading up to rock
        const p = (x - (edgeX - slopeWidth)) / slopeWidth;
        const slopeDepth = t.getDepth(x, y) + (0 - t.getDepth(x, y)) * (p * p);
        t.setDepth(x, y, slopeDepth);
      }
    }
  }

  // Scatter isolated boulders near shore (간출암 — rocks that appear at low tide)
  for (let i = 0; i < 8; i++) {
    const bx = Math.floor(baseX - 20 - noise2d(i, seed, 10) * 60);
    const by = Math.floor(noise2d(seed, i, 11) * t.height);
    const br = 3 + Math.floor(noise2d(i, i, 12) * 6);
    // Small rock poking above or just below water
    addReef(t, bx, by, br, -0.5 + noise2d(i, 0, 13) * 2);
  }
}

// ---------------------------------------------------------------------------
// Location interface
// ---------------------------------------------------------------------------

/** Environment props that vary by location. */
export type EnvProp =
  | { type: 'lighthouse'; x: number; z: number }
  | { type: 'tetrapod'; x: number; z: number }
  | { type: 'platform'; x: number; z: number }
  | { type: 'bollard'; x: number; z: number }
  | { type: 'pier'; x: number; z: number; length: number }
  | { type: 'rock_pile'; x: number; z: number };

/** Terrain feature for labeling on the map overlay. */
export interface TerrainFeature {
  type: 'reef' | 'channel' | 'ledge' | 'sand';
  label: string;
  description: string;
  gridX: number;
  gridY: number;
}

export interface FishingLocation {
  id: string;
  name: string;
  nameKo: string;
  description: string;
  lat: number;
  lng: number;
  surfaceTemp: number;
  bottomTemp: number;
  /** Monthly surface water temperature (°C), index 0 = January */
  monthlyTemp: number[];
  /** Compass direction of flood (incoming) tide in radians, 0 = East, CCW */
  floodDirection: number;
  /** Grid x where rock/land starts (used to find fisherman position) */
  rockStartX: number;
  /** Rock color for terrain rendering */
  rockColor: number;
  /** Environment props specific to this location */
  envProps: EnvProp[];
  /** Terrain features for label overlay (omniscient mode) */
  terrainFeatures?: TerrainFeature[];
  /** Create the terrain grid for this location */
  createTerrain: () => TerrainGrid;
}

// ---------------------------------------------------------------------------
// Locations
// ---------------------------------------------------------------------------

export const LOCATIONS: FishingLocation[] = [
  // ── 거제도 갯바위 ─────────────────────────────────────────────────────
  // 화강암/편마암 갯바위. 수중여(암초)와 골(수로)이 발달.
  // 기본 수심 -22m, 완만한 경사, 암초 포인트 다수.
  {
    id: 'geoje',
    name: 'Geoje Island',
    nameKo: '거제도 갯바위',
    description: '화강암 갯바위, 수중여와 골 발달. 감성돔 명당',
    lat: 34.88,
    lng: 128.62,
    surfaceTemp: 22,
    bottomTemp: 17,
    monthlyTemp: [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11],
    floodDirection: Math.PI * 0.75,
    rockStartX: 700,
    rockColor: 0x5a6a55, // 퇴적암(사암/이암) — 녹회갈색 (거제 성포리층)
    envProps: [
      { type: 'platform', x: -1, z: 0 },
      { type: 'bollard', x: 5, z: 3 },
      { type: 'rock_pile', x: -3, z: -4 },
      { type: 'rock_pile', x: -4, z: 3 },
      { type: 'tetrapod', x: -5, z: -6 },
    ],
    terrainFeatures: [
      { type: 'reef', label: '수중여 (큰 암초)', description: '감성돔 포인트. 이중 암초로 조류가 갈라지는 곳', gridX: 400, gridY: 200 },
      { type: 'reef', label: '수중여 (근거리)', description: '가까운 대형 암초. 초보자도 노릴 수 있는 포인트', gridX: 550, gridY: 300 },
      { type: 'channel', label: '골 (수로)', description: '조류가 빠르게 흐르는 수로. 큰 고기가 지나다니는 길목', gridX: 350, gridY: 250 },
      { type: 'channel', label: '골 (좁은 수로)', description: '좁은 조류 통로. 수심 -15m', gridX: 500, gridY: 150 },
      { type: 'ledge', label: '턱 (수중 절벽)', description: '수심이 급변하는 턱. 물고기가 은신하는 포인트', gridX: 620, gridY: 250 },
      { type: 'sand', label: '모래밭', description: '광어·가자미가 숨는 모래 바닥', gridX: 160, gridY: 430 },
    ],
    createTerrain: () => {
      const t = new TerrainGrid(1000, 500);

      // 완만한 경사: -22m(먼바다) → -2m(갯바위 근처)
      for (let y = 0; y < 500; y++)
        for (let x = 0; x < 700; x++) {
          const p = x / 700;
          const baseDepth = -22 + 20 * p;
          // 자연스러운 해저 굴곡
          const variation = (fbm(x * 0.008, y * 0.008, 1) - 0.5) * 3;
          t.setDepth(x, y, baseDepth + variation);
        }

      // 갯바위 해안 (불규칙한 화강암 절벽)
      buildRockShore(t, 700, 3, 40, 1, 25);

      // 수중여 #1: 중간 거리, 큰 암초 (감성돔 포인트)
      addReef(t, 400, 200, 45, -3);
      addReef(t, 420, 220, 25, -2); // 이중 암초

      // 수중여 #2: 근거리, 넓은 암초
      addReef(t, 550, 300, 60, -2);
      addReef(t, 580, 280, 30, -1.5);

      // 작은 암초 산재
      addReef(t, 300, 100, 20, -5);
      addReef(t, 200, 350, 15, -8);
      addReef(t, 450, 450, 25, -4);

      // 골 (수로) — 조류가 빠른 통로
      addChannel(t, 350, 250, 20, 120, -18);
      addChannel(t, 500, 150, 15, 80, -15);

      // 턱 (수중 절벽)
      addLedge(t, 580, 180, 660, 320, -5);

      // 모래밭
      fillSand(t, 100, 380, 220, 499, -18);
      fillSand(t, 250, 420, 350, 499, -15);

      return t;
    },
  },

  // ── 제주도 서귀포 ─────────────────────────────────────────────────────
  // 현무암 화산 지형. 주상절리 같은 급경사 절벽.
  // 해안에서 바로 깊어지는 급심. 큰 돌덩이(볼더) 산재.
  {
    id: 'jeju',
    name: 'Jeju Island',
    nameKo: '제주도 서귀포',
    description: '현무암 주상절리, 급경사. 벵에돔·돌돔의 천국',
    lat: 33.25,
    lng: 126.57,
    surfaceTemp: 24,
    bottomTemp: 18,
    monthlyTemp: [14, 13, 14, 16, 19, 22, 26, 28, 26, 22, 18, 15],
    floodDirection: Math.PI * 0.5,
    rockStartX: 650,
    rockColor: 0x1a1a18, // 현무암 — 거의 검정 (주상절리)
    envProps: [
      // 제주: 테트라포드 많음 (방파제), 화산 돌덩이
      { type: 'tetrapod', x: -4, z: -3 },
      { type: 'tetrapod', x: -5, z: 1 },
      { type: 'tetrapod', x: -3, z: 4 },
      { type: 'tetrapod', x: -6, z: -1 },
      { type: 'rock_pile', x: -2, z: -5 },
      { type: 'rock_pile', x: -3, z: 5 },
      { type: 'platform', x: -1, z: 0 },
    ],
    terrainFeatures: [
      { type: 'reef', label: '화산 볼더', description: '현무암 큰 돌덩이. 벵에돔이 숨는 포인트', gridX: 350, gridY: 250 },
      { type: 'reef', label: '수중 볼더', description: '수심 -3m 얕은 암초. 돌돔 포인트', gridX: 500, gridY: 400 },
      { type: 'channel', label: '용암 수로', description: '지하 용암 터널 흔적. 수심 -25m 깊은 골', gridX: 300, gridY: 200 },
      { type: 'channel', label: '용암 수로 (남)', description: '남쪽 깊은 수로. 수심 -22m', gridX: 450, gridY: 300 },
      { type: 'ledge', label: '암반 턱 (북)', description: '수중 절벽. 조류 변화 지점', gridX: 580, gridY: 150 },
      { type: 'ledge', label: '암반 턱 (남)', description: '남쪽 수중 절벽. 대물 포인트', gridX: 560, gridY: 385 },
    ],
    createTerrain: () => {
      const t = new TerrainGrid(1000, 500);

      // 급경사: -30m까지 빠르게 깊어짐 (제주 특유의 급심)
      for (let y = 0; y < 500; y++)
        for (let x = 0; x < 650; x++) {
          const p = x / 650;
          // 제곱 커브로 급경사 표현 (가파른 절벽→완만한 바닥)
          const baseDepth = -30 + 27 * (p * p);
          const variation = (fbm(x * 0.01, y * 0.01, 20) - 0.5) * 2;
          t.setDepth(x, y, baseDepth + variation);
        }

      // 주상절리 풍 절벽 (계단형 해안)
      buildRockShore(t, 650, 4, 20, 20, 15); // 짧은 슬로프 = 급절벽

      // 화산 볼더 (큰 돌덩이들, 제주 특유)
      addReef(t, 200, 150, 30, -6);
      addReef(t, 350, 250, 35, -4);
      addReef(t, 450, 100, 25, -5);
      addReef(t, 300, 350, 40, -3);
      addReef(t, 500, 400, 30, -2);
      addReef(t, 150, 300, 25, -10);
      addReef(t, 550, 200, 20, -3);
      addReef(t, 400, 400, 15, -7);

      // 용암 수로 (지하 용암 터널 같은 깊은 골)
      addChannel(t, 300, 200, 15, 100, -25);
      addChannel(t, 450, 300, 20, 80, -22);

      // 암반 턱 (수중 절벽)
      addLedge(t, 530, 100, 630, 200, -4);
      addLedge(t, 500, 350, 620, 420, -5);

      return t;
    },
  },

  // ── 통영 사량도 ───────────────────────────────────────────────────────
  // 다도해: 섬과 섬 사이 좁은 수로, 조류 세고 수심 중간.
  // 왼쪽에 작은 섬이 있어 좁은 수로 형성.
  {
    id: 'tongyeong',
    name: 'Tongyeong',
    nameKo: '통영 사량도',
    description: '다도해 수로, 조류 빠른 포인트. 참돔·감성돔',
    lat: 34.85,
    lng: 128.43,
    surfaceTemp: 21,
    bottomTemp: 16,
    monthlyTemp: [9, 9, 11, 14, 17, 21, 24, 26, 24, 20, 15, 11],
    floodDirection: Math.PI * 0.75,
    rockStartX: 700,
    rockColor: 0x4a4a48, // 안산암/응회암 — 중간 회색 (유천층군)
    envProps: [
      // 통영: 작은 선착장, 볼라드 (섬 사이 이동)
      { type: 'pier', x: -2, z: 0, length: 5 },
      { type: 'bollard', x: 0, z: -2 },
      { type: 'bollard', x: 0, z: 2 },
      { type: 'rock_pile', x: -4, z: -4 },
    ],
    terrainFeatures: [
      { type: 'channel', label: '수로 (조류 포인트)', description: '섬과 갯바위 사이 수로. 조류 빠르고 참돔 통과', gridX: 400, gridY: 250 },
      { type: 'reef', label: '수중여 (합류점)', description: '조류 합류 지점의 암초. 감성돔 명당', gridX: 350, gridY: 180 },
      { type: 'reef', label: '수중여 (남쪽)', description: '넓은 암초대. 근거리 포인트', gridX: 500, gridY: 350 },
      { type: 'reef', label: '수중여 (해안)', description: '해안 가까운 암초. 우럭·볼락', gridX: 600, gridY: 200 },
      { type: 'sand', label: '모래 평지 (북)', description: '북쪽 모래밭. 바닥낚시 가능', gridX: 315, gridY: 90 },
      { type: 'sand', label: '모래 평지 (남)', description: '남쪽 모래 바닥', gridX: 375, gridY: 450 },
    ],
    createTerrain: () => {
      const t = new TerrainGrid(1000, 500);

      // 중간 수심: -18m, 비교적 평탄
      for (let y = 0; y < 500; y++)
        for (let x = 0; x < 700; x++) {
          const p = x / 700;
          const baseDepth = -18 + 15 * p;
          const variation = (fbm(x * 0.008, y * 0.008, 30) - 0.5) * 2;
          t.setDepth(x, y, baseDepth + variation);
        }

      // 본섬 갯바위
      buildRockShore(t, 700, 3, 30, 30, 20);

      // ★ 맞은편 작은 섬 (사량도 특색: 섬 사이 수로)
      for (let y = 120; y < 380; y++)
        for (let x = 30; x < 200; x++) {
          const cx = 115, cy = 250;
          const dist = Math.sqrt((x - cx) ** 2 + ((y - cy) * 0.7) ** 2);
          const islandR = 80 + (fbm(0, y * 0.02, 31) - 0.5) * 20;
          if (dist < islandR) {
            t.setCellType(x, y, CellType.Solid);
            const height = 2.5 + (1 - dist / islandR) * 3;
            t.setDepth(x, y, height + (fbm(x * 0.05, y * 0.05, 32) - 0.5));
          } else if (dist < islandR + 20) {
            // 섬 주변 얕은 수역
            const p = (dist - islandR) / 20;
            t.setDepth(x, y, -2 - p * 8);
          }
        }

      // 섬과 갯바위 사이 수로 (조류 포인트)
      addChannel(t, 400, 250, 25, 200, -20);

      // 수중여 (조류 합류 지점)
      addReef(t, 350, 180, 30, -4);
      addReef(t, 500, 350, 40, -3);
      addReef(t, 600, 200, 35, -2);
      addReef(t, 450, 120, 20, -5);

      // 모래 평지
      fillSand(t, 250, 50, 380, 130, -12);
      fillSand(t, 300, 400, 450, 499, -14);

      return t;
    },
  },

  // ── 포항 호미곶 ───────────────────────────────────────────────────────
  // 동해안: 넓은 모래 바닥, 군데군데 암반 패치.
  // 해안단구 지형, 완만한 경사, 모래+자갈 바닥 위주.
  {
    id: 'pohang',
    name: 'Pohang',
    nameKo: '포항 호미곶',
    description: '동해안 모래/자갈 바닥. 광어·우럭 바닥낚시 명소',
    lat: 36.08,
    lng: 129.57,
    surfaceTemp: 20,
    bottomTemp: 14,
    monthlyTemp: [8, 8, 10, 13, 17, 20, 24, 26, 23, 19, 14, 10],
    floodDirection: Math.PI * 1.25,
    rockStartX: 750,
    rockColor: 0x8a7a58, // 각력암/퇴적암 — 황갈색 (해안단구)
    envProps: [
      // 포항 호미곶: 유명한 등대! + 넓은 바닥
      { type: 'lighthouse', x: 10, z: -8 },
      { type: 'platform', x: -1, z: 0 },
      { type: 'bollard', x: 6, z: 4 },
      { type: 'tetrapod', x: -4, z: -5 },
      { type: 'tetrapod', x: -5, z: 3 },
    ],
    terrainFeatures: [
      { type: 'reef', label: '암반 패치 (대형)', description: '모래 사이 큰 암반. 광어·우럭 포인트', gridX: 250, gridY: 200 },
      { type: 'reef', label: '암반 패치', description: '중간 거리 돌출 암반', gridX: 450, gridY: 150 },
      { type: 'reef', label: '암반 패치 (남)', description: '깊은 수심 암반. -10m', gridX: 350, gridY: 400 },
      { type: 'channel', label: '드롭오프', description: '수중 절벽. 수심 급변 -25m', gridX: 150, gridY: 250 },
      { type: 'ledge', label: '해안 암반 턱', description: '해안가 수중 턱. 바닥낚시 명소', gridX: 670, gridY: 225 },
      { type: 'sand', label: '모래·자갈 바닥', description: '넓은 모래밭. 동해안 특유의 물결 패턴', gridX: 400, gridY: 300 },
    ],
    createTerrain: () => {
      const t = new TerrainGrid(1000, 500);

      // 완만한 경사, 주로 모래 바닥
      for (let y = 0; y < 500; y++)
        for (let x = 0; x < 750; x++) {
          const p = x / 750;
          const baseDepth = -25 + 24 * p;
          // 모래 물결 패턴 (ripple)
          const ripple = Math.sin(x * 0.1 + y * 0.05) * 0.3;
          const variation = (fbm(x * 0.006, y * 0.006, 40) - 0.5) * 1.5;
          t.setDepth(x, y, baseDepth + variation + ripple);
          // 대부분 모래
          if (p < 0.7) t.setCellType(x, y, CellType.Sand);
        }

      // 낮은 해안 (동해안 해안단구)
      buildRockShore(t, 750, 2, 15, 40, 30);

      // 암반 패치 (모래 바닥 사이 돌출 암반)
      addReef(t, 250, 200, 50, -8);
      addReef(t, 450, 150, 35, -5);
      addReef(t, 350, 400, 30, -10);
      addReef(t, 550, 300, 25, -4);

      // 자갈밭 (암반 주변)
      for (let i = 0; i < 30; i++) {
        const rx = 150 + Math.floor(fbm(i, 0, 41) * 500);
        const ry = Math.floor(fbm(0, i, 42) * 450);
        addReef(t, rx, ry, 5 + fbm(i, i, 43) * 8, t.getDepth(rx, ry) + 1.5);
      }

      // 수중 절벽 (드롭오프)
      addChannel(t, 150, 250, 40, 120, -25);

      // 해안가 암반 턱
      addLedge(t, 620, 100, 720, 350, -3);

      return t;
    },
  },

  // ── 여수 금오도 ───────────────────────────────────────────────────────
  // 리아스식 해안: 들쑥날쑥 해안선, 좁은 만과 곶이 반복.
  // 암초 밀도가 높고, 만 입구에 대물 포인트.
  {
    id: 'yeosu',
    name: 'Yeosu',
    nameKo: '여수 금오도',
    description: '리아스식 해안, 암초 밀집. 참돔·농어 대물 포인트',
    lat: 34.50,
    lng: 127.73,
    surfaceTemp: 23,
    bottomTemp: 17,
    monthlyTemp: [10, 10, 12, 15, 18, 22, 25, 27, 25, 21, 16, 12],
    floodDirection: Math.PI * 0.75,
    rockStartX: 680,
    rockColor: 0x4a4a40, // 안산반암 — 암회갈색
    envProps: [
      // 여수 금오도: 자연 갯바위, 돌무더기 많음
      { type: 'rock_pile', x: -3, z: -3 },
      { type: 'rock_pile', x: -2, z: 4 },
      { type: 'rock_pile', x: -5, z: 0 },
      { type: 'platform', x: -1, z: 0 },
      { type: 'bollard', x: 4, z: -2 },
    ],
    terrainFeatures: [
      { type: 'reef', label: '암초 군락 (대형)', description: '리아스식 해안 빽빽한 암초. 참돔 대물 포인트', gridX: 400, gridY: 300 },
      { type: 'reef', label: '암초 군락 (북)', description: '북쪽 암초대. 농어 포인트', gridX: 500, gridY: 150 },
      { type: 'reef', label: '암초 (해안)', description: '해안 가까운 암초', gridX: 550, gridY: 350 },
      { type: 'channel', label: '만 입구 수로', description: '만 입구 조류 통로. 대물 포인트 -18m', gridX: 380, gridY: 200 },
      { type: 'channel', label: '남쪽 수로', description: '남쪽 만 입구. -16m', gridX: 480, gridY: 380 },
      { type: 'sand', label: '만 안쪽 모래밭', description: '잔잔한 만 안쪽 모래 바닥', gridX: 215, gridY: 200 },
    ],
    createTerrain: () => {
      const t = new TerrainGrid(1000, 500);

      // 중간 수심, 복잡한 해저
      for (let y = 0; y < 500; y++)
        for (let x = 0; x < 680; x++) {
          const p = x / 680;
          const baseDepth = -20 + 18 * p;
          // 복잡한 해저 굴곡 (리아스 특유)
          const variation = (fbm(x * 0.012, y * 0.012, 50) - 0.5) * 4;
          t.setDepth(x, y, baseDepth + variation);
        }

      // ★ 리아스식 들쑥날쑥 해안선 (곶과 만이 반복)
      for (let y = 0; y < 500; y++) {
        const indent =
          Math.sin(y * 0.015) * 50 +
          Math.sin(y * 0.04) * 25 +
          Math.sin(y * 0.08) * 10;
        const rockStart = 680 + Math.floor(indent);
        for (let x = Math.max(0, rockStart); x < 1000; x++) {
          t.setCellType(x, y, CellType.Solid);
          const heightNoise = (fbm(x * 0.04, y * 0.04, 51) - 0.5) * 2;
          t.setDepth(x, y, 3 + heightNoise);
        }
        // 해안 슬로프
        for (let x = Math.max(0, rockStart - 20); x < rockStart; x++) {
          const p = (x - (rockStart - 20)) / 20;
          const slope = t.getDepth(x, y) + (0 - t.getDepth(x, y)) * (p * p);
          t.setDepth(x, y, slope);
        }
      }

      // 빽빽한 암초 군락 (리아스 특유의 복잡한 해저)
      addReef(t, 300, 80, 45, -3);
      addReef(t, 250, 200, 35, -4);
      addReef(t, 400, 300, 50, -2);
      addReef(t, 200, 380, 40, -5);
      addReef(t, 500, 150, 55, -2);
      addReef(t, 450, 420, 30, -3);
      addReef(t, 350, 150, 25, -6);
      addReef(t, 550, 350, 35, -3);

      // 만 입구 수로 (대물 포인트)
      addChannel(t, 380, 200, 25, 80, -18);
      addChannel(t, 480, 380, 20, 60, -16);

      // 모래밭 (만 안쪽)
      fillSand(t, 150, 150, 280, 250, -12);

      return t;
    },
  },

  // ── 울릉도 ────────────────────────────────────────────────────────────
  // 화산섬: 해안에서 바로 급심(-40m). 절벽이 수중으로 이어짐.
  // 수중 절벽과 동굴, 켈프 숲. 방어·부시리 대물.
  {
    id: 'ulleungdo',
    name: 'Ulleung Island',
    nameKo: '울릉도',
    description: '화산섬 절벽, 초급심 -40m. 방어·부시리 원정',
    lat: 37.50,
    lng: 130.87,
    surfaceTemp: 19,
    bottomTemp: 12,
    monthlyTemp: [8, 7, 9, 12, 16, 20, 24, 26, 24, 19, 14, 10],
    floodDirection: Math.PI * 1.25,
    rockStartX: 600,
    rockColor: 0x7a7a72, // 조면암 — 밝은 회색 (울릉도 특유)
    envProps: [
      // 울릉도: 등대 + 절벽 위 볼라드, 자연 바위
      { type: 'lighthouse', x: 12, z: -10 },
      { type: 'rock_pile', x: -2, z: -3 },
      { type: 'rock_pile', x: -3, z: 2 },
      { type: 'bollard', x: 6, z: 0 },
      { type: 'platform', x: -1, z: 0 },
    ],
    terrainFeatures: [
      { type: 'ledge', label: '수중 절벽 턱 (북)', description: '다이빙 포인트급 절벽. 방어·부시리 통과', gridX: 515, gridY: 85 },
      { type: 'ledge', label: '수중 절벽 턱 (중)', description: '중간 수심 절벽. -12m', gridX: 425, gridY: 210 },
      { type: 'ledge', label: '수중 절벽 턱 (남)', description: '남쪽 절벽. -8m', gridX: 480, gridY: 330 },
      { type: 'reef', label: '수중 볼더 (대형)', description: '화산 암석 덩어리. -15m 깊은 곳', gridX: 250, gridY: 250 },
      { type: 'reef', label: '수중 볼더', description: '중간 깊이 볼더. -10m', gridX: 380, gridY: 150 },
      { type: 'channel', label: '심해 수로', description: '초급심 -40m 수로. 대형 회유어 통과', gridX: 150, gridY: 200 },
    ],
    createTerrain: () => {
      const t = new TerrainGrid(1000, 500);

      // ★ 초급심: 해안에서 바로 -40m (화산섬 특유)
      for (let y = 0; y < 500; y++)
        for (let x = 0; x < 600; x++) {
          const p = x / 600;
          // 지수 커브: 해안 바로 앞이 가장 가파름
          const baseDepth = -40 + 38 * (p * p * p);
          // 절벽면 울퉁불퉁
          const variation = (fbm(x * 0.015, y * 0.015, 60) - 0.5) * 3;
          t.setDepth(x, y, baseDepth + variation);
        }

      // 높은 절벽 (울릉도 특유의 수직 절벽)
      buildRockShore(t, 600, 6, 15, 60, 10); // 아주 짧은 슬로프 = 수직에 가까운 절벽

      // 수중 절벽 턱 (다이빙 포인트)
      addLedge(t, 450, 30, 580, 140, -6);
      addLedge(t, 400, 280, 560, 380, -8);
      addLedge(t, 350, 170, 500, 250, -12);

      // 수중 볼더 (화산 암석 덩어리)
      addReef(t, 250, 250, 45, -15);
      addReef(t, 380, 150, 35, -10);
      addReef(t, 300, 400, 30, -18);
      addReef(t, 450, 350, 25, -8);

      // 심해 수로
      addChannel(t, 150, 200, 50, 100, -40);
      addChannel(t, 200, 400, 40, 60, -35);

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

/**
 * Find the best fisherman position on the terrain.
 *
 * Scans the rock edge at grid center-Y to find where solid ground begins,
 * then places the fisherman safely on the rock with correct height.
 */
export function findFishermanPosition(
  terrain: TerrainGrid,
  loc: FishingLocation,
): { worldX: number; worldY: number; worldZ: number } {
  const W = terrain.width;
  const H = terrain.height;

  // Scan multiple Y rows around center to find the best solid edge
  let bestEdgeX = loc.rockStartX + 30; // fallback
  let bestEdgeY = Math.floor(H / 2);

  for (let scanY = Math.floor(H * 0.3); scanY < Math.floor(H * 0.7); scanY += 5) {
    for (let x = Math.max(0, loc.rockStartX - 60); x < W; x++) {
      if (terrain.getDepth(x, scanY) > 0) {
        if (x < bestEdgeX) {
          bestEdgeX = x;
          bestEdgeY = scanY;
        }
        break;
      }
    }
  }

  // Place fisherman 30 cells into the rock from the edge
  const fmGridX = Math.min(W - 20, bestEdgeX + 30);
  const fmGridY = bestEdgeY;

  // Sample terrain height — find highest solid point in a small area
  let maxHeight = 0;
  for (let dy = -5; dy <= 5; dy++)
    for (let dx = -3; dx <= 10; dx++) {
      const gx = Math.max(0, Math.min(W - 1, fmGridX + dx));
      const gy = Math.max(0, Math.min(H - 1, fmGridY + dy));
      const h = terrain.getDepth(gx, gy);
      if (h > maxHeight) maxHeight = h;
    }

  // Convert to world coordinates
  const worldX = (fmGridX / W) * (W * CELL_SIZE) - (W * CELL_SIZE) / 2;
  const worldZ = (fmGridY / H) * (H * CELL_SIZE) - (H * CELL_SIZE) / 2;
  const worldY = Math.max(2, maxHeight);

  return { worldX, worldY, worldZ };
}
