export class SpatialHash {
  private cellSize: number;
  private grid: Map<string, number[]>;

  constructor(cellSize: number) {
    this.cellSize = cellSize;
    this.grid = new Map();
  }

  clear(): void { this.grid.clear(); }

  private key(cx: number, cy: number): string { return `${cx},${cy}`; }

  insert(id: number, x: number, y: number): void {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const k = this.key(cx, cy);
    const list = this.grid.get(k);
    if (list) list.push(id);
    else this.grid.set(k, [id]);
  }

  query(x: number, y: number, radius: number): number[] {
    const results: number[] = [];
    const cr = Math.ceil(radius / this.cellSize);
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    for (let dy = -cr; dy <= cr; dy++) {
      for (let dx = -cr; dx <= cr; dx++) {
        const list = this.grid.get(this.key(cx + dx, cy + dy));
        if (list) results.push(...list);
      }
    }
    return results;
  }
}
