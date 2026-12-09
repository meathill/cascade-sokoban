import type { Cell, TileType } from '../types/game.ts';
import {
  blankMap,
  carveRect,
  countPlayable,
  isPlayableTile,
  type MapSpec,
  measure,
  playableCells,
} from './map-base.ts';
import type { Random } from './rng.ts';

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const NEIGHBORS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function center(rect: Rect): Cell {
  return {
    x: Math.floor((rect.x0 + rect.x1) / 2),
    y: Math.floor((rect.y0 + rect.y1) / 2),
  };
}

function overlaps(a: Rect, b: Rect, margin: number): boolean {
  return (
    a.x0 - margin <= b.x1 &&
    b.x0 - margin <= a.x1 &&
    a.y0 - margin <= b.y1 &&
    b.y0 - margin <= a.y1
  );
}

function opennessOf(spec: MapSpec, tiles: TileType[][]): number {
  return countPlayable(tiles) / (spec.width * spec.height);
}

function inside(spec: MapSpec, x: number, y: number): boolean {
  return x >= 1 && y >= 1 && x <= spec.width - 2 && y <= spec.height - 2;
}

/** 把一个矩形朝随机方向扩一格，扩不了就返回 false */
function growRect(
  spec: MapSpec,
  rect: Rect,
  others: Rect[],
  rng: Random,
): boolean {
  const [dx, dy] = rng.pick(NEIGHBORS);
  const grown: Rect = {
    x0: rect.x0 + (dx < 0 ? -1 : 0),
    y0: rect.y0 + (dy < 0 ? -1 : 0),
    x1: rect.x1 + (dx > 0 ? 1 : 0),
    y1: rect.y1 + (dy > 0 ? 1 : 0),
  };
  if (grown.x0 < 1 || grown.y0 < 1) return false;
  if (grown.x1 > spec.width - 2 || grown.y1 > spec.height - 2) return false;
  if (others.some((other) => other !== rect && overlaps(other, grown, 1)))
    return false;
  Object.assign(rect, grown);
  return true;
}

/** 轮流扩大各个矩形，直到开阔度接近目标；这样能保住「房间」「岛屿」的结构 */
function growRects(
  spec: MapSpec,
  tiles: TileType[][],
  rects: Rect[],
  rng: Random,
): void {
  for (let guard = 0; guard < 400; guard += 1) {
    if (opennessOf(spec, tiles) >= spec.openness - 0.03) return;
    const rect = rng.pick(rects);
    if (growRect(spec, rect, rects, rng)) {
      carveRect(tiles, rect.x0, rect.y0, rect.x1, rect.y1);
    }
  }
}

/** 还差得多时少量挖开贴着空地的墙或水，上限 8% 的格子，避免毁掉结构 */
function growLoose(spec: MapSpec, tiles: TileType[][], rng: Random): void {
  const limit = Math.round(spec.width * spec.height * 0.08);
  let grown = 0;
  for (let guard = 0; guard < 400 && grown < limit; guard += 1) {
    if (opennessOf(spec, tiles) >= spec.openness - 0.03) return;
    const cell = rng.pick(playableCells(tiles));
    const [dx, dy] = rng.pick(NEIGHBORS);
    const x = cell.x + dx;
    const y = cell.y + dy;
    if (x < 1 || y < 1 || x > spec.width - 2 || y > spec.height - 2) continue;
    const row = tiles[y];
    if (!row || row[x] === 'FLOOR') continue;
    row[x] = 'FLOOR';
    grown += 1;
  }
}

/**
 * 造死胡同：挑一个可玩格当「巷口」，把它某个邻居的其它出口封成墙。
 * 封完要确认地图没被切断，否则原样恢复。外框不动，颜色方向框保持完整。
 */
function carveAlcoves(spec: MapSpec, tiles: TileType[][], rng: Random): void {
  const wanted = spec.alcoves ?? 3;
  for (let carved = 0, guard = 0; carved < wanted && guard < 500; guard += 1) {
    const mouth = rng.pick(playableCells(tiles));
    const [dx, dy] = rng.pick(NEIGHBORS);
    const tip = { x: mouth.x + dx, y: mouth.y + dy };
    if (!inside(spec, tip.x, tip.y)) continue;
    if (!isPlayableTile(tiles[tip.y]?.[tip.x])) continue;
    const sealed: Cell[] = [];
    for (const [sx, sy] of NEIGHBORS) {
      const x = tip.x + sx;
      const y = tip.y + sy;
      if (x === mouth.x && y === mouth.y) continue;
      if (!inside(spec, x, y)) continue;
      if (!isPlayableTile(tiles[y]?.[x])) continue;
      const row = tiles[y];
      if (row) row[x] = 'WALL';
      sealed.push({ x, y });
    }
    if (sealed.length === 0) continue;
    if (measure(tiles).components !== 1) {
      for (const cell of sealed) {
        const row = tiles[cell.y];
        if (row) row[cell.x] = 'FLOOR';
      }
      continue;
    }
    carved += 1;
  }
}

/** 大厅：一个空旷的大房间，随机立柱子 */
function buildHall(spec: MapSpec, rng: Random): TileType[][] {
  const { width, height } = spec;
  const tiles = blankMap(width, height);
  carveRect(tiles, 1, 1, width - 2, height - 2);
  for (let guard = 0; guard < 400; guard += 1) {
    if (opennessOf(spec, tiles) <= spec.openness + 0.02) break;
    const x = rng.range(1, width - 2);
    const y = rng.range(1, height - 2);
    const long = rng.chance(0.3) ? 2 : 1;
    const cells: Cell[] = rng.chance(0.5)
      ? Array.from({ length: long }, (_, i) => ({ x: x + i, y }))
      : Array.from({ length: long }, (_, i) => ({ x, y: y + i }));
    const free = cells.every(
      (cell) =>
        cell.x >= 1 &&
        cell.y >= 1 &&
        cell.x <= width - 2 &&
        cell.y <= height - 2 &&
        tiles[cell.y]?.[cell.x] === 'FLOOR',
    );
    if (!free) continue;
    for (const cell of cells) {
      const row = tiles[cell.y];
      if (row) row[cell.x] = 'WALL';
    }
    if (measure(tiles).components !== 1) {
      for (const cell of cells) {
        const row = tiles[cell.y];
        if (row) row[cell.x] = 'FLOOR';
      }
    }
  }
  return tiles;
}

/** 回廊：外圈走廊 + 中心房间，靠门洞连通 */
function buildRing(spec: MapSpec, rng: Random): TileType[][] {
  const { width, height } = spec;
  const tiles = blankMap(width, height);
  carveRect(tiles, 1, 1, width - 2, height - 2);
  const inset = Math.max(
    2,
    Math.min(3, Math.floor(Math.min(width, height) / 4)),
  );
  carveRect(tiles, inset, inset, width - 1 - inset, height - 1 - inset, 'WALL');
  const room: Rect = {
    x0: inset + 1,
    y0: inset + 1,
    x1: width - 2 - inset,
    y1: height - 2 - inset,
  };
  carveRect(tiles, room.x0, room.y0, room.x1, room.y1);
  growRects(spec, tiles, [room], rng);
  const doors = 2 + rng.int(3);
  for (let index = 0; index < doors; index += 1) {
    const side = rng.int(4);
    const cell =
      side === 0
        ? { x: rng.range(inset, width - 1 - inset), y: inset }
        : side === 1
          ? { x: rng.range(inset, width - 1 - inset), y: height - 1 - inset }
          : side === 2
            ? { x: inset, y: rng.range(inset, height - 1 - inset) }
            : { x: width - 1 - inset, y: rng.range(inset, height - 1 - inset) };
    const row = tiles[cell.y];
    if (row) row[cell.x] = 'FLOOR';
  }
  return tiles;
}

/** 群岛：几块陆地泡在水里，用一格宽的桥连起来 */
function buildIsles(spec: MapSpec, rng: Random): TileType[][] {
  const { width, height } = spec;
  const tiles = blankMap(width, height);
  carveRect(tiles, 1, 1, width - 2, height - 2, 'WATER');
  const wanted = 3 + rng.int(3);
  const islands: Rect[] = [];
  for (let guard = 0; guard < 80 && islands.length < wanted; guard += 1) {
    const w = rng.range(2, Math.max(3, Math.floor(width / 3)));
    const h = rng.range(2, Math.max(3, Math.floor(height / 3)));
    const x0 = rng.range(1, Math.max(2, width - 1 - w));
    const y0 = rng.range(1, Math.max(2, height - 1 - h));
    const rect: Rect = {
      x0,
      y0,
      x1: Math.min(width - 2, x0 + w - 1),
      y1: Math.min(height - 2, y0 + h - 1),
    };
    if (islands.some((other) => overlaps(other, rect, 1))) continue;
    islands.push(rect);
    carveRect(tiles, rect.x0, rect.y0, rect.x1, rect.y1);
  }
  islands.sort((left, right) => left.x0 - right.x0);
  for (let index = 1; index < islands.length; index += 1) {
    const from = center(islands[index - 1] as Rect);
    const to = center(islands[index] as Rect);
    carveRect(
      tiles,
      Math.min(from.x, to.x),
      from.y,
      Math.max(from.x, to.x),
      from.y,
    );
    carveRect(
      tiles,
      to.x,
      Math.min(from.y, to.y),
      to.x,
      Math.max(from.y, to.y),
    );
  }
  growRects(spec, tiles, islands, rng);
  return tiles;
}

/** 房间：把场地切成几格，每格放一个房间，相邻房间之间开门 */
function buildRooms(spec: MapSpec, rng: Random): TileType[][] {
  const { width, height } = spec;
  const tiles = blankMap(width, height);
  const columns = width >= 10 ? 2 : 1;
  const rows = height >= 10 ? 2 : 1;
  const cellWidth = Math.floor((width - 2) / columns);
  const cellHeight = Math.floor((height - 2) / rows);
  const rooms: Rect[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const baseX = 1 + column * cellWidth;
      const baseY = 1 + row * cellHeight;
      const w = Math.max(2, cellWidth - 1 - rng.int(2));
      const h = Math.max(2, cellHeight - 1 - rng.int(2));
      const x0 = baseX + rng.int(Math.max(1, cellWidth - w));
      const y0 = baseY + rng.int(Math.max(1, cellHeight - h));
      const rect: Rect = {
        x0,
        y0,
        x1: Math.min(baseX + cellWidth - 2, x0 + w - 1),
        y1: Math.min(baseY + cellHeight - 2, y0 + h - 1),
      };
      rooms.push(rect);
      carveRect(tiles, rect.x0, rect.y0, rect.x1, rect.y1);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const current = rooms[row * columns + column];
      const right = rooms[row * columns + column + 1];
      const below = rooms[(row + 1) * columns + column];
      for (const next of [right, below]) {
        if (!current || !next) continue;
        const from = center(current);
        const to = center(next);
        carveRect(tiles, from.x, from.y, to.x, from.y);
        carveRect(tiles, to.x, from.y, to.x, to.y);
      }
    }
  }
  growRects(spec, tiles, rooms, rng);
  return tiles;
}

/** 峡谷：上下两条通道，中间用竖井连起来，再挖几个壁龛 */
function buildCanyon(spec: MapSpec, rng: Random): TileType[][] {
  const { width, height } = spec;
  const tiles = blankMap(width, height);
  const top = 1;
  const bottom = height - 3;
  carveRect(tiles, 1, top, width - 2, top + 1);
  carveRect(tiles, 1, bottom, width - 2, bottom + 1);
  const links = 2 + rng.int(3);
  for (let index = 0; index < links; index += 1) {
    const x = rng.range(1, width - 1);
    carveRect(tiles, x, top + 2, x, bottom - 1);
  }
  const alcoves = 2 + rng.int(3);
  for (let index = 0; index < alcoves; index += 1) {
    const x = rng.range(1, width - 1);
    if (rng.chance(0.5) && top + 2 < bottom - 1) {
      carveRect(tiles, x, top + 2, x, Math.min(bottom - 1, top + 3));
    } else if (bottom - 1 > top + 1) {
      carveRect(tiles, x, Math.max(top + 2, bottom - 2), x, bottom - 1);
    }
  }
  return tiles;
}

/** 遗迹：规则网格的柱子，随机塌陷一部分 */
function buildRuins(spec: MapSpec, rng: Random): TileType[][] {
  const { width, height } = spec;
  const tiles = blankMap(width, height);
  carveRect(tiles, 1, 1, width - 2, height - 2);
  const pillars: Cell[] = [];
  for (let y = 2; y < height - 2; y += 2) {
    for (let x = 2; x < width - 2; x += 2) {
      const row = tiles[y];
      if (!row) continue;
      row[x] = 'WALL';
      pillars.push({ x, y });
    }
  }
  rng.shuffle(pillars);
  for (const pillar of pillars) {
    if (opennessOf(spec, tiles) <= spec.openness + 0.02) break;
    const row = tiles[pillar.y];
    if (row) row[pillar.x] = 'FLOOR';
  }
  return tiles;
}

export function buildScript(spec: MapSpec, rng: Random): TileType[][] {
  const tiles = buildLayout(spec, rng);
  growLoose(spec, tiles, rng);
  carveAlcoves(spec, tiles, rng);
  return tiles;
}

function buildLayout(spec: MapSpec, rng: Random): TileType[][] {
  switch (spec.script) {
    case 'hall':
      return buildHall(spec, rng);
    case 'ring':
      return buildRing(spec, rng);
    case 'isles':
      return buildIsles(spec, rng);
    case 'rooms':
      return buildRooms(spec, rng);
    case 'canyon':
      return buildCanyon(spec, rng);
    case 'ruins':
      return buildRuins(spec, rng);
  }
}
