import { CellType } from './types';

export class TerrainGrid {
  readonly width: number;
  readonly height: number;

  private cellTypes: Uint8Array;
  private depths: Float32Array;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.cellTypes = new Uint8Array(width * height); // defaults to 0 = Fluid
    this.depths = new Float32Array(width * height);  // defaults to 0
  }

  private clampX(x: number): number {
    return Math.max(0, Math.min(this.width - 1, Math.floor(x)));
  }

  private clampY(y: number): number {
    return Math.max(0, Math.min(this.height - 1, Math.floor(y)));
  }

  private idx(x: number, y: number): number {
    return y * this.width + x;
  }

  getCellType(x: number, y: number): CellType {
    return this.cellTypes[this.idx(this.clampX(x), this.clampY(y))] as CellType;
  }

  setCellType(x: number, y: number, type: CellType): void {
    this.cellTypes[this.idx(this.clampX(x), this.clampY(y))] = type;
  }

  getDepth(x: number, y: number): number {
    return this.depths[this.idx(this.clampX(x), this.clampY(y))];
  }

  setDepth(x: number, y: number, depth: number): void {
    this.depths[this.idx(this.clampX(x), this.clampY(y))] = depth;
  }

  isSolid(x: number, y: number): boolean {
    return this.getCellType(x, y) === CellType.Solid;
  }

  /**
   * Returns the number of fluid cells whose depth is below the given water level.
   * Depth is stored as meters (negative = below surface). A cell is submerged if
   * depth < waterLevel (i.e. the sea floor is below the water surface).
   */
  getSubmergedCellCount(waterLevel: number): number {
    let count = 0;
    for (let i = 0; i < this.width * this.height; i++) {
      if ((this.cellTypes[i] as CellType) === CellType.Fluid && this.depths[i] < waterLevel) {
        count++;
      }
    }
    return count;
  }

  /**
   * Exports cell types as a flat Uint8Array for use in LBM workers.
   * 0 = fluid, 1 = solid (other CellType values map to their numeric value).
   */
  toLBMFlags(): Uint8Array {
    // cellTypes already stores CellType enum values (0=Fluid, 1=Solid, 2=Sand).
    // For LBM we treat Solid (1) as obstacle; Fluid/Sand as passable (0).
    const flags = new Uint8Array(this.width * this.height);
    for (let i = 0; i < flags.length; i++) {
      flags[i] = this.cellTypes[i] === CellType.Solid ? 1 : 0;
    }
    return flags;
  }

  /**
   * Linear interpolation of water temperature between surface and bottom.
   * depth: positive value in meters from the surface.
   * Returns temperature in degrees Celsius.
   */
  getWaterTemp(depth: number, surfaceTemp: number, bottomTemp: number): number {
    // Avoid division by zero if surfaceTemp === bottomTemp
    const maxDepth = 25; // meters
    const t = Math.max(0, Math.min(1, depth / maxDepth));
    return surfaceTemp + (bottomTemp - surfaceTemp) * t;
  }
}
