import { DIRECTION_DELTAS } from '../engine/movement.ts';
import type {
  CommandType,
  Crate,
  Direction,
  MechanismLink,
  TileType,
} from '../types/game.ts';
import { createRng } from './dag-builder.ts';

const GRID_SIZE = 24;
const ROAD_Y = 22;

interface SimCrate {
  id: string;
  type: Crate['type'];
  x: number;
  y: number;
  alive: boolean;
}

export interface DestructionMark {
  id: string;
  index: number;
  required: boolean;
}

export class LevelDraft {
  readonly size = GRID_SIZE;
  readonly tiles: TileType[][];
  px = 1;
  py = 1;
  highwayX = 1;
  readonly commands: CommandType[] = [];
  readonly crates: Crate[] = [];
  readonly mechanisms: MechanismLink[] = [];
  readonly destructions: DestructionMark[] = [];
  private readonly sim: SimCrate[] = [];
  private readonly filled = new Set<string>();
  private serial = 0;

  constructor() {
    this.tiles = Array.from({ length: GRID_SIZE }, () =>
      Array<TileType>(GRID_SIZE).fill('WALL'),
    );
    this.tiles[1][1] = 'FLOOR';
  }

  mechanismId(prefix: string): string {
    this.serial += 1;
    return `${prefix}-${this.serial}`;
  }

  ensureSpace(height: number, width: number): void {
    if (this.py + height < ROAD_Y && this.px + width < this.size - 1) return;
    this.relocate();
    if (this.py + height >= ROAD_Y || this.px + width >= this.size - 1) {
      throw new Error(
        `放不下 ${width}x${height} 的构件，停在 ${this.px},${this.py}`,
      );
    }
  }

  carve(x: number, y: number, tile: TileType): void {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) {
      throw new Error(`刻画越界 ${x},${y}`);
    }
    this.tiles[y][x] = tile;
  }

  addCrate(crate: Crate): void {
    this.crates.push(crate);
    this.sim.push({
      id: crate.id,
      type: crate.type,
      x: crate.x,
      y: crate.y,
      alive: true,
    });
  }

  addMechanism(mechanism: MechanismLink): void {
    this.mechanisms.push(mechanism);
  }

  isAlive(id: string): boolean {
    return this.sim.some((crate) => crate.id === id && crate.alive);
  }

  recordDestruction(id: string, required: boolean): void {
    const crate = this.sim.find((item) => item.id === id);
    if (crate) crate.alive = false;
    this.destructions.push({
      id,
      index: this.commands.length - 1,
      required,
    });
  }

  walk(direction: Direction): void {
    const next = this.offset(direction);
    if (!this.canWalk(next.x, next.y)) {
      throw new Error(
        `不能走到 ${next.x},${next.y}（现在在 ${this.px},${this.py}）`,
      );
    }
    if (this.tiles[next.y][next.x] === 'WALL')
      this.tiles[next.y][next.x] = 'FLOOR';
    this.commands.push(direction);
    this.px = next.x;
    this.py = next.y;
  }

  wait(): void {
    this.commands.push('WAIT');
  }

  /** 推石箱前必须先消耗一次「大力」 */
  power(): void {
    this.commands.push('POWER');
  }

  pushStraight(direction: Direction): void {
    const next = this.offset(direction);
    const crate = this.livingAt(next.x, next.y);
    if (!crate) throw new Error(`前方 ${next.x},${next.y} 没有箱子`);
    const beyond = {
      x: next.x + DIRECTION_DELTAS[direction].x,
      y: next.y + DIRECTION_DELTAS[direction].y,
    };
    if (!this.canPushInto(beyond.x, beyond.y, crate.id)) {
      throw new Error(`箱子推不进 ${beyond.x},${beyond.y}`);
    }
    this.commands.push(direction);
    this.px = next.x;
    this.py = next.y;
    crate.x = beyond.x;
    crate.y = beyond.y;
    this.slideCrate(crate, direction);
    this.settleCrate(crate);
  }

  private relocate(): void {
    if (this.highwayX >= 13) throw new Error('第二条走廊也已用尽');
    const nextHighway = this.highwayX + 12;
    while (this.py < ROAD_Y) this.walk('DOWN');
    while (this.px < nextHighway) this.walk('RIGHT');
    while (this.py > 1) this.walk('UP');
    this.highwayX = nextHighway;
  }

  private offset(direction: Direction): { x: number; y: number } {
    const delta = DIRECTION_DELTAS[direction];
    return { x: this.px + delta.x, y: this.py + delta.y };
  }

  private livingAt(
    x: number,
    y: number,
    ignoreId?: string,
  ): SimCrate | undefined {
    return this.sim.find(
      (crate) =>
        crate.alive && crate.id !== ignoreId && crate.x === x && crate.y === y,
    );
  }

  private canWalk(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return false;
    if (this.livingAt(x, y)) return false;
    const tile = this.tiles[y][x];
    if (tile === 'VOID' || tile === 'ICE' || tile === 'TARGET_CRUSH')
      return false;
    if (tile === 'PIT') return this.filled.has(`${x},${y}`);
    return true;
  }

  private canPushInto(x: number, y: number, ignoreId: string): boolean {
    if (x < 0 || y < 0 || x >= this.size || y >= this.size) return false;
    if (x === this.px && y === this.py) return false;
    if (this.livingAt(x, y, ignoreId)) return false;
    const tile = this.tiles[y][x];
    return (
      tile === 'FLOOR' ||
      tile === 'ICE' ||
      tile === 'PIT' ||
      tile === 'FILLED_PIT' ||
      tile === 'TARGET_CRUSH'
    );
  }

  private slideCrate(crate: SimCrate, direction: Direction): void {
    const delta = DIRECTION_DELTAS[direction];
    while (this.tiles[crate.y]?.[crate.x] === 'ICE') {
      const nextX = crate.x + delta.x;
      const nextY = crate.y + delta.y;
      if (!this.canPushInto(nextX, nextY, crate.id)) return;
      crate.x = nextX;
      crate.y = nextY;
    }
  }

  private settleCrate(crate: SimCrate): void {
    const tile = this.tiles[crate.y]?.[crate.x];
    if (tile === 'TARGET_CRUSH' && crate.type !== 'STONE') {
      crate.alive = false;
      return;
    }
    if (tile === 'PIT') {
      this.filled.add(`${crate.x},${crate.y}`);
      crate.alive = false;
    }
  }
}

export function placePush(
  draft: LevelDraft,
  id: string,
  kind: 'RESOURCE' | 'BONUS',
  required: boolean,
  approach: number,
  ice: boolean,
  isLast: boolean,
): void {
  const distance = ice ? 3 : 1;
  draft.ensureSpace(2, approach + distance + 3);
  const highwayX = draft.highwayX;
  for (let step = 0; step < approach; step += 1) draft.walk('RIGHT');
  const crateX = draft.px + 1;
  const y = draft.py;
  const targetX = crateX + distance;
  draft.carve(crateX, y, 'FLOOR');
  for (let x = crateX + 1; x < targetX; x += 1) {
    draft.carve(x, y, ice ? 'ICE' : 'FLOOR');
  }
  draft.carve(targetX, y, 'TARGET_CRUSH');
  draft.addCrate({ id, type: kind, x: crateX, y, drops: [] });
  draft.pushStraight('RIGHT');
  if (draft.isAlive(id)) throw new Error(`${id} 没有进入碎箱点`);
  draft.recordDestruction(id, required);
  if (isLast) return;
  while (draft.px > highwayX) draft.walk('LEFT');
  draft.walk('DOWN');
}

export function placePit(draft: LevelDraft): void {
  draft.ensureSpace(3, 4);
  const x = draft.px;
  const y = draft.py;
  draft.carve(x + 1, y, 'FLOOR');
  draft.carve(x + 2, y, 'FLOOR');
  draft.carve(x + 2, y + 1, 'FLOOR');
  draft.carve(x + 1, y + 1, 'FLOOR');
  draft.carve(x, y + 1, 'PIT');
  draft.carve(x, y + 2, 'FLOOR');
  const id = `stone-${draft.crates.length}`;
  draft.addCrate({ id, type: 'STONE', x: x + 1, y: y + 1, drops: [] });
  draft.walk('RIGHT');
  draft.walk('RIGHT');
  draft.walk('DOWN');
  draft.power();
  draft.pushStraight('LEFT');
  if (draft.isAlive(id)) throw new Error('石箱没有填上坑');
  draft.walk('LEFT');
  draft.walk('DOWN');
}

function floorNeighbors(draft: LevelDraft, x: number, y: number): number {
  const neighbors = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  return neighbors.filter(
    ([dx, dy]) => draft.tiles[y + dy]?.[x + dx] === 'FLOOR',
  ).length;
}

function touchesPit(draft: LevelDraft, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (draft.tiles[y + dy]?.[x + dx] === 'PIT') return true;
    }
  }
  return false;
}

export function carveDeadEnds(draft: LevelDraft, seed: number): void {
  const rng = createRng(seed);
  const candidates: Array<{ x: number; y: number }> = [];
  for (let y = 1; y < draft.size - 1; y += 1) {
    for (let x = 1; x < draft.size - 1; x += 1) {
      if (draft.tiles[y][x] !== 'WALL' || touchesPit(draft, x, y)) continue;
      if (floorNeighbors(draft, x, y) === 1) candidates.push({ x, y });
    }
  }
  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const swap = rng.int(index + 1);
    [candidates[index], candidates[swap]] = [
      candidates[swap],
      candidates[index],
    ];
  }
  const goal = Math.floor(candidates.length * 0.2);
  let carved = 0;
  for (const cell of candidates) {
    if (carved >= goal) return;
    if (
      draft.tiles[cell.y][cell.x] !== 'WALL' ||
      touchesPit(draft, cell.x, cell.y)
    )
      continue;
    if (floorNeighbors(draft, cell.x, cell.y) !== 1) continue;
    draft.tiles[cell.y][cell.x] = 'FLOOR';
    carved += 1;
  }
}
