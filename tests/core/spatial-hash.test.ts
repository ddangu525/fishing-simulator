import { describe, it, expect } from 'vitest';
import { SpatialHash } from '../../src/core/spatial-hash';

describe('SpatialHash', () => {
  it('inserts and queries nearby agents', () => {
    const sh = new SpatialHash(2);
    sh.clear();
    sh.insert(1, 5, 5);
    sh.insert(2, 5.5, 5.5);
    sh.insert(3, 20, 20);
    const nearby = sh.query(5, 5, 3);
    expect(nearby).toContain(1);
    expect(nearby).toContain(2);
    expect(nearby).not.toContain(3);
  });

  it('returns empty for no agents', () => {
    const sh = new SpatialHash(2);
    sh.clear();
    expect(sh.query(5, 5, 10)).toEqual([]);
  });

  it('handles agents at same position', () => {
    const sh = new SpatialHash(2);
    sh.clear();
    sh.insert(1, 10, 10);
    sh.insert(2, 10, 10);
    const nearby = sh.query(10, 10, 1);
    expect(nearby.length).toBe(2);
  });
});
