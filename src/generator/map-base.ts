import type { Cell, TileType } from '../types/game.ts';

export type MapScript =
  | 'hall'
  | 'ring'
  | 'isles'
  | 'rooms'
  | 'canyon'
  | 'ruins';

export const MAP_SCRIPTS: MapScript[] = [
  'hall',
  'ring',
  'isles',
  'rooms',
  'canyon',
  'ruins',
];

export interface MapSpec {
  script: MapScript;
  width: number;
  height: number;
  /** 目标开阔度：可玩格占整张图的比例 */
  openness: number;
  seed: number;
  /** 地形点缀密度，0 表示不点缀 */
  terrain?: { sand?: number; ice?: number; water?: number };
  /** 要挖几个死胡同（壁龛），藏星星用 */
  alcoves?: number;
}

export interface MapMetrics {
  playable: number;
  openness: number;
  /** 连通分量数，合格地图必须是 1 */
  components: number;
  /** 只有一个可玩邻居的格子 */
  deadEnds: number;
  /** 环路数 = 边数 - 顶点数 + 连通分量数 */
  loops: number;
}

export interface GameMap {
  width: number;
  height: number;
  tiles: TileType[][];
  metrics: MapMetrics;
}

export function isPlayableTile(tile: TileType | undefined): boolean {
  return (
    tile !== undefined && tile !== 'WALL' && tile !== 'VOID' && tile !== 'WATER'
  );
}

export function blankMap(
  width: number,
  height: number,
  fill: TileType = 'WALL',
): TileType[][] {
  return Array.from({ length: height }, () =>
    Array<TileType>(width).fill(fill),
  );
}

export function carveRect(
  tiles: TileType[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  tile: TileType = 'FLOOR',
): void {
  for (let y = Math.max(0, y0); y <= Math.min(tiles.length - 1, y1); y += 1) {
    const row = tiles[y];
    if (!row) continue;
    for (let x = Math.max(0, x0); x <= Math.min(row.length - 1, x1); x += 1) {
      row[x] = tile;
    }
  }
}

/** 只数可玩格，生长循环里用，避免每次都跑连通性分析 */
export function countPlayable(tiles: TileType[][]): number {
  let count = 0;
  for (const row of tiles) {
    for (const tile of row) {
      if (isPlayableTile(tile)) count += 1;
    }
  }
  return count;
}

export function playableCells(tiles: TileType[][]): Cell[] {
  const cells: Cell[] = [];
  for (let y = 0; y < tiles.length; y += 1) {
    const row = tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x += 1) {
      if (isPlayableTile(row[x])) cells.push({ x, y });
    }
  }
  return cells;
}

const NEIGHBORS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function measure(tiles: TileType[][]): MapMetrics {
  const width = tiles[0]?.length ?? 0;
  const cells = playableCells(tiles);
  const key = (x: number, y: number): number => y * width + x;
  const index = new Set(cells.map((cell) => key(cell.x, cell.y)));

  let edges = 0;
  let deadEnds = 0;
  for (const cell of cells) {
    let neighbors = 0;
    for (const [dx, dy] of NEIGHBORS) {
      if (index.has(key(cell.x + dx, cell.y + dy))) neighbors += 1;
    }
    if (neighbors === 1) deadEnds += 1;
    if (index.has(key(cell.x + 1, cell.y))) edges += 1;
    if (index.has(key(cell.x, cell.y + 1))) edges += 1;
  }

  const seen = new Set<number>();
  let components = 0;
  for (const cell of cells) {
    const start = key(cell.x, cell.y);
    if (seen.has(start)) continue;
    components += 1;
    const stack = [cell];
    seen.add(start);
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current) continue;
      for (const [dx, dy] of NEIGHBORS) {
        const neighborKey = key(current.x + dx, current.y + dy);
        if (!index.has(neighborKey) || seen.has(neighborKey)) continue;
        seen.add(neighborKey);
        stack.push({ x: current.x + dx, y: current.y + dy });
      }
    }
  }

  const total = width * (tiles.length || 1) || 1;
  return {
    playable: cells.length,
    openness: cells.length / total,
    components,
    deadEnds,
    loops: edges - cells.length + components,
  };
}
