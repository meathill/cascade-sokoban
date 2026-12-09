import type { TileType } from '../types/game.ts';
import {
  blankMap,
  carveRect,
  type GameMap,
  isPlayableTile,
  MAP_SCRIPTS,
  type MapMetrics,
  type MapScript,
  type MapSpec,
  measure,
  playableCells,
} from './map-base.ts';
import { buildScript } from './map-scripts.ts';
import { createRandom, type Random } from './rng.ts';

export {
  blankMap,
  carveRect,
  type GameMap,
  isPlayableTile,
  MAP_SCRIPTS,
  type MapMetrics,
  type MapScript,
  type MapSpec,
  measure,
  playableCells,
};

/** 在可玩格上点缀沙地、冰面和水域；水域不能把地图切断 */
function decorate(tiles: TileType[][], spec: MapSpec, rng: Random): void {
  const patch = (tile: TileType, density: number, guard: boolean): void => {
    // 每种地形重新洗一次牌，否则沙地和冰面会抢同一批格子
    const cells = rng.shuffle(playableCells(tiles));
    const count = Math.round(cells.length * density);
    for (let index = 0; index < count && index < cells.length; index += 1) {
      const cell = cells[index];
      if (!cell) continue;
      const row = tiles[cell.y];
      if (row?.[cell.x] !== 'FLOOR') continue;
      row[cell.x] = tile;
      if (guard && measure(tiles).components !== 1) row[cell.x] = 'FLOOR';
    }
  };
  patch('SAND', spec.terrain?.sand ?? 0, false);
  patch('ICE', spec.terrain?.ice ?? 0, false);
  patch('WATER', spec.terrain?.water ?? 0, true);
}

/**
 * 生成一张连通、开阔度接近目标的地图。
 * 同一个种子永远得到同一张图；不合格就换派生种子重试，最后取最接近目标的一张。
 */
export function generateMap(spec: MapSpec): GameMap {
  let best: GameMap | null = null;
  let bestError = Number.POSITIVE_INFINITY;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const rng = createRandom(spec.seed + attempt * 7919);
    const tiles = buildScript(spec, rng);
    decorate(tiles, spec, rng);
    const metrics = measure(tiles);
    if (metrics.components !== 1 || metrics.playable === 0) continue;
    const error = Math.abs(metrics.openness - spec.openness);
    if (error < bestError) {
      best = { width: spec.width, height: spec.height, tiles, metrics };
      bestError = error;
    }
    if (error <= 0.04) break;
  }
  if (!best) {
    throw new Error(
      `${spec.script} ${spec.width}x${spec.height} 没能生成连通的地图`,
    );
  }
  return best;
}
