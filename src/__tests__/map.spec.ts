import { describe, expect, it } from 'vitest';
import {
  generateMap,
  isPlayableTile,
  MAP_SCRIPTS,
  type MapScript,
  measure,
} from '../generator/map.ts';

function spec(script: MapScript, seed: number, size = 10) {
  return { script, width: size, height: size, openness: 0.55, seed };
}

describe('地图生成器', () => {
  it('六种脚本都能生成连通、外框完整的地图', () => {
    for (const script of MAP_SCRIPTS) {
      const map = generateMap(spec(script, 11));
      expect(map.tiles).toHaveLength(10);
      expect(map.tiles[0]).toHaveLength(10);
      expect(map.metrics.components).toBe(1);
      expect(map.metrics.playable).toBeGreaterThan(0);
      for (let x = 0; x < map.width; x += 1) {
        expect(isPlayableTile(map.tiles[0]?.[x])).toBe(false);
        expect(isPlayableTile(map.tiles[map.height - 1]?.[x])).toBe(false);
      }
      for (let y = 0; y < map.height; y += 1) {
        expect(isPlayableTile(map.tiles[y]?.[0])).toBe(false);
        expect(isPlayableTile(map.tiles[y]?.[map.width - 1])).toBe(false);
      }
    }
  });

  it('开阔度接近目标，且有死胡同和环路', () => {
    for (const script of MAP_SCRIPTS) {
      const map = generateMap(spec(script, 23));
      expect(Math.abs(map.metrics.openness - 0.55)).toBeLessThan(0.2);
      expect(map.metrics.deadEnds).toBeGreaterThan(0);
      expect(map.metrics.loops).toBeGreaterThan(0);
    }
  });

  it('同种子可复现，换种子就换图', () => {
    const first = generateMap(spec('hall', 5));
    const again = generateMap(spec('hall', 5));
    const other = generateMap(spec('hall', 6));
    expect(first.tiles).toEqual(again.tiles);
    expect(first.tiles).not.toEqual(other.tiles);
  });

  it('不同脚本的形状确实不一样', () => {
    const shapes = new Set(
      MAP_SCRIPTS.map((script) =>
        generateMap(spec(script, 9))
          .tiles.map((row) => row.join(''))
          .join('/'),
      ),
    );
    expect(shapes.size).toBe(MAP_SCRIPTS.length);
  });

  it('小地图也能生成', () => {
    for (const script of MAP_SCRIPTS) {
      const map = generateMap(spec(script, 3, 6));
      expect(map.metrics.components).toBe(1);
      expect(map.metrics.playable).toBeGreaterThan(4);
    }
  });

  it('地形点缀不会把地图切断', () => {
    for (const script of MAP_SCRIPTS) {
      const map = generateMap({
        ...spec(script, 31),
        terrain: { sand: 0.1, ice: 0.1, water: 0.15 },
      });
      expect(measure(map.tiles).components).toBe(1);
      const flat = map.tiles.flat();
      expect(flat).toContain('SAND');
      expect(flat).toContain('ICE');
    }
  });
});
