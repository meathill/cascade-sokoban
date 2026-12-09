import { DIRECTION_DELTAS } from '../engine/movement.ts';
import { createInitialState, replay, step } from '../engine/simulator.ts';
import type {
  Cell,
  CommandType,
  Crate,
  Direction,
  LevelConfig,
  MechanismLink,
  Star,
  TileType,
} from '../types/game.ts';
import { type GameMap, isPlayableTile } from './map-base.ts';
import { createRandom, type Random } from './rng.ts';

export type DestroyMethod =
  | 'PUSH'
  | 'ICE'
  | 'PIT'
  | 'GATE'
  | 'PISTON'
  | 'CRUSHER';

export interface LevelDesign {
  /** 主线资源箱数量 */
  crates: number;
  bonusCrates: number;
  /** 每只主线箱用哪种方式拆，按顺序循环 */
  methods: DestroyMethod[];
  stars: number;
  starStyle: 'crate' | 'floor' | 'stone' | 'mixed';
  /** 掉落指令的冗余条数 */
  redundancy: number;
  /** 第一只箱子离起点最多几步，保证开局不拖沓 */
  openingSteps: number;
  /** 单次摆放最多走几步；越小段落越紧凑 */
  maxSegment?: number;
  /** 额外摆几块不参与主线的石头，用来压星星或挡路 */
  extraStones?: number;
}

export interface BuiltLevel {
  level: LevelConfig;
  plan: CommandType[];
}

export const DIRECTIONS: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

function opposite(direction: Direction): Direction {
  switch (direction) {
    case 'UP':
      return 'DOWN';
    case 'DOWN':
      return 'UP';
    case 'LEFT':
      return 'RIGHT';
    default:
      return 'LEFT';
  }
}

function offset(cell: Cell, direction: Direction, steps = 1): Cell {
  const delta = DIRECTION_DELTAS[direction];
  return { x: cell.x + delta.x * steps, y: cell.y + delta.y * steps };
}

const key = (cell: Cell): string => `${cell.x},${cell.y}`;

/** 规划期的世界状态：只管能不能走、箱子在哪、计划走到哪 */
class World {
  readonly tiles: TileType[][];
  readonly crates: Crate[] = [];
  readonly mechanisms: MechanismLink[] = [];
  readonly reserved = new Set<string>();
  /** 计划里玩家走过的格子，之后不能再放箱子，否则前面的路会被堵 */
  readonly walked = new Set<string>();
  readonly plan: CommandType[] = [];
  player: Cell;
  private serial = 0;
  private snapshot: {
    crates: number;
    reserved: Set<string>;
    tiles: TileType[][];
    mechanisms: number;
  } | null = null;

  constructor(map: GameMap, start: Cell) {
    this.tiles = map.tiles.map((row) => row.slice());
    this.player = start;
    this.walked.add(key(start));
    // 出生点上不摆任何东西，否则玩家会压着终点或箱子出生，看不出来
    this.reserved.add(key(start));
  }

  get width(): number {
    return this.tiles[0]?.length ?? 0;
  }

  get height(): number {
    return this.tiles.length;
  }

  /** 摆东西之前先记一份快照，失败就整体回滚 */
  begin(): void {
    this.snapshot = {
      crates: this.crates.length,
      reserved: new Set(this.reserved),
      tiles: this.tiles.map((row) => row.slice()),
      mechanisms: this.mechanisms.length,
    };
  }

  rollback(): void {
    const snapshot = this.snapshot;
    if (!snapshot) return;
    this.crates.length = snapshot.crates;
    this.mechanisms.length = snapshot.mechanisms;
    this.reserved.clear();
    for (const id of snapshot.reserved) this.reserved.add(id);
    for (let y = 0; y < this.tiles.length; y += 1) {
      const row = this.tiles[y];
      const saved = snapshot.tiles[y];
      if (!row || !saved) continue;
      for (let x = 0; x < row.length; x += 1) row[x] = saved[x] as TileType;
    }
    this.snapshot = null;
  }

  commit(): void {
    this.snapshot = null;
  }

  nextId(prefix: string): string {
    this.serial += 1;
    return `${prefix}-${this.serial}`;
  }

  crateAt(x: number, y: number): Crate | undefined {
    return this.crates.find((crate) => crate.x === x && crate.y === y);
  }

  /** 能不能放东西：必须是普通地板，没被占用也没被预定 */
  isFree(cell: Cell): boolean {
    if (cell.x < 1 || cell.y < 1) return false;
    if (cell.x > this.width - 2 || cell.y > this.height - 2) return false;
    if (this.tiles[cell.y]?.[cell.x] !== 'FLOOR') return false;
    if (this.crateAt(cell.x, cell.y)) return false;
    return !this.reserved.has(key(cell));
  }

  /** 玩家能不能走上去：规划时避开冰面和坑 */
  isWalkable(cell: Cell): boolean {
    if (
      cell.x < 0 ||
      cell.y < 0 ||
      cell.x >= this.width ||
      cell.y >= this.height
    )
      return false;
    const tile = this.tiles[cell.y]?.[cell.x];
    if (tile !== 'FLOOR' && tile !== 'SAND') return false;
    if (this.crateAt(cell.x, cell.y)) return false;
    return !this.mechanisms.some(
      (mechanism) =>
        mechanism.actuator.type === 'GATE' &&
        mechanism.actuator.x === cell.x &&
        mechanism.actuator.y === cell.y,
    );
  }

  /**
   * 从玩家当前位置走到 target 的指令序列，走不到返回 null。
   * 路上不能踩到别的机关触发器，否则会提前触发我们没计划到的机关。
   */
  pathTo(target: Cell): Direction[] | null {
    if (!this.isWalkable(target)) return null;
    const isTrigger = (cell: Cell): boolean =>
      this.mechanisms.some(
        (mechanism) =>
          mechanism.trigger.x === cell.x && mechanism.trigger.y === cell.y,
      );
    const start = this.player;
    if (start.x === target.x && start.y === target.y) return [];
    const seen = new Set<string>([key(start)]);
    const queue: Array<{ cell: Cell; path: Direction[] }> = [
      { cell: start, path: [] },
    ];
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) break;
      for (const direction of DIRECTIONS) {
        const next = offset(current.cell, direction);
        const id = key(next);
        if (seen.has(id) || !this.isWalkable(next)) continue;
        const path = [...current.path, direction];
        if (isTrigger(next) && (next.x !== target.x || next.y !== target.y))
          continue;
        if (next.x === target.x && next.y === target.y) return path;
        seen.add(id);
        queue.push({ cell: next, path });
      }
    }
    return null;
  }

  /** 把玩家沿 path 走过去，并记进计划 */
  walk(path: Direction[]): void {
    for (const direction of path) {
      this.player = offset(this.player, direction);
      this.plan.push(direction);
      this.walked.add(key(this.player));
    }
  }
}

function randomFreeCell(world: World, rng: Random): Cell | null {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const cell = {
      x: rng.range(1, world.width - 1),
      y: rng.range(1, world.height - 1),
    };
    if (!world.isFree(cell)) continue;
    if (world.walked.has(key(cell))) continue;
    return cell;
  }
  return null;
}

function addCrate(world: World, crate: Crate): void {
  world.crates.push(crate);
  world.reserved.add(key(crate));
}

function placePush(
  world: World,
  id: string,
  kind: Crate['type'],
  rng: Random,
  maxPath: number,
): boolean {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const cell = randomFreeCell(world, rng);
    if (!cell) return false;
    const direction = rng.pick(DIRECTIONS);
    const behind = offset(cell, opposite(direction));
    const beyond = offset(cell, direction);
    if (!world.isFree(behind) || !world.isFree(beyond)) continue;
    world.begin();
    addCrate(world, { id, type: kind, x: cell.x, y: cell.y, drops: [] });
    world.reserved.add(key(beyond));
    const targetRow = world.tiles[beyond.y];
    if (targetRow) targetRow[beyond.x] = 'TARGET_CRUSH';
    const path = world.pathTo(behind);
    if (!path || path.length > maxPath) {
      world.rollback();
      continue;
    }
    world.commit();
    world.walk(path);
    world.plan.push(direction);
    world.player = cell;
    return true;
  }
  return false;
}

function placeIce(
  world: World,
  id: string,
  rng: Random,
  maxPath: number,
): boolean {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const cell = randomFreeCell(world, rng);
    if (!cell) return false;
    const direction = rng.pick(DIRECTIONS);
    const run = 2 + rng.int(3);
    const behind = offset(cell, opposite(direction));
    const lane: Cell[] = [];
    for (let step = 1; step <= run; step += 1) {
      const next = offset(cell, direction, step);
      if (!world.isFree(next)) break;
      lane.push(next);
    }
    if (lane.length < run || !world.isFree(behind)) continue;
    world.begin();
    addCrate(world, { id, type: 'RESOURCE', x: cell.x, y: cell.y, drops: [] });
    lane.forEach((step, index) => {
      const row = world.tiles[step.y];
      if (!row) return;
      row[step.x] = index === lane.length - 1 ? 'TARGET_CRUSH' : 'ICE';
      world.reserved.add(key(step));
    });
    const path = world.pathTo(behind);
    if (!path || path.length > maxPath) {
      world.rollback();
      continue;
    }
    world.commit();
    world.walk(path);
    world.plan.push(direction);
    world.player = cell;
    return true;
  }
  return false;
}

/** 坑 + 石箱：先用大力把石箱推进坑里 */
function placePit(world: World, rng: Random, maxPath: number): boolean {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const stone = randomFreeCell(world, rng);
    if (!stone) return false;
    const direction = rng.pick(DIRECTIONS);
    const behind = offset(stone, opposite(direction));
    const pit = offset(stone, direction);
    if (!world.isFree(behind) || !world.isFree(pit)) continue;
    world.begin();
    addCrate(world, {
      id: world.nextId('stone'),
      type: 'STONE',
      x: stone.x,
      y: stone.y,
      drops: [],
    });
    world.reserved.add(key(pit));
    const row = world.tiles[pit.y];
    if (row) row[pit.x] = 'PIT';
    const path = world.pathTo(behind);
    if (!path || path.length > maxPath) {
      world.rollback();
      continue;
    }
    world.commit();
    world.walk(path);
    world.plan.push('POWER', direction);
    world.player = stone;
    return true;
  }
  return false;
}

/** 门夹碎：箱子坐在门上，人踩上开关再走开，门关上就把箱子挤碎 */
function placeGateSqueeze(
  world: World,
  id: string,
  rng: Random,
  maxPath: number,
): boolean {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const gate = randomFreeCell(world, rng);
    if (!gate) return false;
    const trigger = randomFreeCell(world, rng);
    if (!trigger || key(trigger) === key(gate)) continue;
    world.begin();
    addCrate(world, { id, type: 'RESOURCE', x: gate.x, y: gate.y, drops: [] });
    world.reserved.add(key(trigger));
    world.mechanisms.push({
      id: world.nextId('gate'),
      trigger: { type: 'HOLD_BUTTON', x: trigger.x, y: trigger.y },
      actuator: { type: 'GATE', x: gate.x, y: gate.y },
    });
    const path = world.pathTo(trigger);
    if (!path || path.length > maxPath) {
      world.rollback();
      continue;
    }
    const exits = DIRECTIONS.map((direction) =>
      offset(trigger, direction),
    ).filter((cell) => world.isWalkable(cell) && key(cell) !== key(gate));
    if (exits.length === 0) {
      world.rollback();
      continue;
    }
    world.commit();
    const exit = rng.pick(exits);
    world.walk(path);
    const leave = DIRECTIONS.find((direction) => {
      const cell = offset(trigger, direction);
      return cell.x === exit.x && cell.y === exit.y;
    });
    if (!leave) continue;
    world.plan.push(leave);
    world.player = exit;
    return true;
  }
  return false;
}

/** 活塞：踩一下踏板，活塞把箱子顶进碎箱点 */
function placePiston(
  world: World,
  id: string,
  rng: Random,
  maxPath: number,
): boolean {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const crate = randomFreeCell(world, rng);
    if (!crate) return false;
    const direction = rng.pick(DIRECTIONS);
    const target = offset(crate, direction);
    if (!world.isFree(target)) continue;
    const plate = randomFreeCell(world, rng);
    if (!plate) continue;
    world.begin();
    addCrate(world, {
      id,
      type: 'RESOURCE',
      x: crate.x,
      y: crate.y,
      drops: [],
    });
    world.reserved.add(key(target));
    world.reserved.add(key(plate));
    const row = world.tiles[target.y];
    if (row) row[target.x] = 'TARGET_CRUSH';
    world.mechanisms.push({
      id: world.nextId('piston'),
      trigger: { type: 'ONCE_PLATE', x: plate.x, y: plate.y },
      actuator: {
        type: 'PISTON',
        x: crate.x,
        y: crate.y,
        pushDirection: direction,
      },
    });
    const path = world.pathTo(plate);
    if (!path || path.length > maxPath) {
      world.rollback();
      continue;
    }
    world.commit();
    world.walk(path);
    return true;
  }
  return false;
}

/** 远程破箱：踩一下踏板，隔空把箱子震碎 */
function placeCrusher(
  world: World,
  id: string,
  rng: Random,
  maxPath: number,
): boolean {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const crate = randomFreeCell(world, rng);
    if (!crate) return false;
    const plate = randomFreeCell(world, rng);
    if (!plate) continue;
    world.begin();
    addCrate(world, {
      id,
      type: 'RESOURCE',
      x: crate.x,
      y: crate.y,
      drops: [],
    });
    world.reserved.add(key(plate));
    world.mechanisms.push({
      id: world.nextId('crusher'),
      trigger: { type: 'ONCE_PLATE', x: plate.x, y: plate.y },
      actuator: { type: 'REMOTE_CRUSHER', x: crate.x, y: crate.y },
    });
    const path = world.pathTo(plate);
    if (!path || path.length > maxPath) {
      world.rollback();
      continue;
    }
    world.commit();
    world.walk(path);
    return true;
  }
  return false;
}

function placeByMethod(
  world: World,
  method: DestroyMethod,
  id: string,
  rng: Random,
  maxPath: number,
): boolean {
  switch (method) {
    case 'PUSH':
      return placePush(world, id, 'RESOURCE', rng, maxPath);
    case 'ICE':
      return placeIce(world, id, rng, maxPath);
    case 'PIT':
      return placePit(world, rng, maxPath);
    case 'GATE':
      return placeGateSqueeze(world, id, rng, maxPath);
    case 'PISTON':
      return placePiston(world, id, rng, maxPath);
    case 'CRUSHER':
      return placeCrusher(world, id, rng, maxPath);
  }
}

/** 终局状态里玩家还能走到哪些格子，用来判断星星够不够得着 */
function reachableFrom(level: LevelConfig, plan: CommandType[]): Set<string> {
  const result = replay(level, [plan]);
  const state = result.state;
  const seen = new Set<string>([key(state.player)]);
  const queue: Cell[] = [{ x: state.player.x, y: state.player.y }];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    for (const direction of DIRECTIONS) {
      const next = offset(current, direction);
      const id = key(next);
      if (seen.has(id)) continue;
      const tile = state.grid[next.y]?.[next.x];
      if (!isPlayableTile(tile) || tile === 'PIT') continue;
      if (
        state.crates.some((crate) => crate.x === next.x && crate.y === next.y)
      )
        continue;
      if (
        state.mechanisms.some(
          (mechanism) =>
            mechanism.actuator.type === 'GATE' &&
            mechanism.actuator.x === next.x &&
            mechanism.actuator.y === next.y &&
            !state.mechanismActive[mechanism.id],
        )
      )
        continue;
      seen.add(id);
      queue.push(next);
    }
  }
  return seen;
}

/**
 * 找一块能被推的石头，返回「推过去之后落在哪一格」。
 * 星星放在那一格：玩家得先用大力把石头推上去才拿得到。
 */
function stoneLanding(level: LevelConfig, reachable: Set<string>): Cell | null {
  const finalState = replay(level, [
    level.referenceSolution.commandSegments.flat(),
  ]).state;
  for (const stone of finalState.crates) {
    if (stone.type !== 'STONE') continue;
    for (const direction of DIRECTIONS) {
      const behind = offset(stone, opposite(direction));
      const landing = offset(stone, direction);
      if (!reachable.has(key(behind))) continue;
      if (!finalState.grid[landing.y] || landing.x < 0) continue;
      const tile = finalState.grid[landing.y]?.[landing.x];
      if (tile !== 'FLOOR' && tile !== 'SAND') continue;
      if (
        finalState.crates.some(
          (crate) => crate.x === landing.x && crate.y === landing.y,
        )
      )
        continue;
      if (
        finalState.player.x === landing.x &&
        finalState.player.y === landing.y
      )
        continue;
      return landing;
    }
  }
  return null;
}

function placeStars(
  level: LevelConfig,
  plan: CommandType[],
  design: LevelDesign,
  rng: Random,
): Star[] {
  const stars: Star[] = [];
  const reachable = reachableFrom(level, plan);
  const resourceCrates = level.crates.filter(
    (crate) => crate.type === 'RESOURCE',
  );
  const walkableCells = level.grid.tiles.flatMap((row, y) =>
    row.map((tile, x) => ({ tile, cell: { x, y } })),
  );
  let needsPower = false;

  for (let index = 0; index < design.stars; index += 1) {
    const style =
      design.starStyle === 'mixed'
        ? (['crate', 'floor', 'stone'] as const)[index % 3]
        : design.starStyle;
    const id = `star-${index}`;
    if (style === 'crate' && resourceCrates.length > 0) {
      const crate = rng.pick(resourceCrates);
      stars.push({ id, x: crate.x, y: crate.y, crateId: crate.id });
      continue;
    }
    if (style === 'stone') {
      const landing = stoneLanding(level, reachable);
      if (
        landing &&
        !stars.some((star) => star.x === landing.x && star.y === landing.y)
      ) {
        stars.push({ id, x: landing.x, y: landing.y });
        needsPower = true;
        continue;
      }
    }
    const free = walkableCells.filter(
      (item) =>
        item.tile === 'FLOOR' &&
        reachable.has(key(item.cell)) &&
        !stars.some((star) => star.x === item.cell.x && star.y === item.cell.y),
    );
    if (free.length === 0) continue;
    const picked = rng.pick(free);
    stars.push({ id, x: picked.cell.x, y: picked.cell.y });
  }

  // 推石头拿星星需要大力，确保掉落里有一条
  if (needsPower) {
    const hasPower = level.crates.some((crate) =>
      crate.drops.includes('POWER'),
    );
    if (!hasPower) {
      const carrier = level.crates.find((crate) => crate.drops.length > 0);
      carrier?.drops.push('POWER');
    }
  }
  return stars;
}

/**
 * 在给定地图上摆出箱子、机关和星星，并规划出一条能通关的指令序列。
 * 规划只管走路和推箱，最后交给引擎重放验证；验证不过就返回 null，由上层换种子重试。
 */
export function buildLevel(
  map: GameMap,
  design: LevelDesign,
  seed: number,
  onFail?: (
    reason: string,
    detail?: { plan: CommandType[]; level: LevelConfig },
  ) => void,
): BuiltLevel | null {
  let draft: LevelConfig | null = null;
  const fail = (reason: string): null => {
    onFail?.(reason, draft ? { plan: world.plan, level: draft } : undefined);
    return null;
  };
  const rng = createRandom(seed);
  const start = randomFreeCellFromMap(map, rng);
  if (!start) return fail('没有可用的出生点');
  const world = new World(map, start);

  // 额外的石头先摆，后面所有路径都会绕开它们
  for (let index = 0; index < (design.extraStones ?? 0); index += 1) {
    const cell = randomFreeCell(world, rng);
    if (!cell) return fail(`第 ${index} 块额外石头找不到位置`);
    addCrate(world, {
      id: world.nextId('boulder'),
      type: 'STONE',
      x: cell.x,
      y: cell.y,
      drops: [],
    });
  }

  // 坑摆的是石箱，不占主线箱名额；石箱太多会挤占空间，所以按箱数封顶
  const maxPits = Math.max(1, Math.ceil(design.crates / 3));
  let placed = 0;
  let pits = 0;
  for (let step = 0; placed < design.crates; step += 1) {
    if (step > design.crates * 4) return fail('拆箱方式循环没有进展');
    let method = design.methods[step % design.methods.length] ?? 'PUSH';
    const maxPath =
      placed === 0
        ? design.openingSteps
        : Math.max(1, (design.maxSegment ?? 999) - 2);
    if (method === 'PIT') {
      if (pits < maxPits) {
        if (!placePit(world, rng, maxPath))
          return fail(`第 ${pits} 个坑找不到位置`);
        pits += 1;
        continue;
      }
      method = 'PUSH';
    }
    if (!placeByMethod(world, method, `crate-${placed}`, rng, maxPath))
      return fail(`第 ${placed} 只箱子（${method}）找不到位置`);
    placed += 1;
  }
  for (let index = 0; index < design.bonusCrates; index += 1) {
    if (!placePush(world, `bonus-${index}`, 'BONUS', rng, 999))
      return fail(`奖励箱 ${index} 找不到位置`);
  }

  const required = world.crates
    .filter((crate) => crate.type === 'RESOURCE')
    .map((crate) => crate.id);
  const bonus = world.crates
    .filter((crate) => crate.type === 'BONUS')
    .map((crate) => crate.id);

  draft = {
    id: `level-${seed}`,
    chapter: 1,
    difficultyScore: 0,
    grid: {
      width: world.width,
      height: world.height,
      tiles: world.tiles,
    },
    playerStart: start,
    initialCommands: [],
    crates: world.crates,
    mechanisms: world.mechanisms,
    stars: [],
    winCondition: {
      requiredDestroyedCrates: required,
      bonusCrateIds: bonus,
    },
    referenceSolution: {
      totalSteps: 0,
      commandSegments: [],
      bonusAchieved: false,
    },
  };

  // 先用空掉落跑一遍，记下每只箱子是在第几步碎的
  const marks = destructionMarks(draft, world.plan);
  if (!marks) return fail('计划执行时失败或坠落');
  if (!marks.some((mark) => mark.id === required[0]))
    return fail('第一只主线箱没碎');

  const segments: CommandType[][] = [];
  let cursor = 0;
  for (const mark of marks) {
    segments.push(world.plan.slice(cursor, mark.index + 1));
    cursor = mark.index + 1;
  }
  if (segments.length === 0) return null;
  // 开局那一段必须能一次排进初始编程槽，否则新手不知道可以分批执行
  const opening = segments[0];
  if (opening && opening.length > 4) return fail('开局超过 4 步');
  // 最后一只是箱子之后可能还有收尾指令（比如填坑），并进最后一段
  const tail = segments[segments.length - 1];
  if (tail && cursor < world.plan.length) {
    tail.push(...world.plan.slice(cursor));
  }

  // 冗余优先重复这一段本来就要用的指令，走错一步还有机会补救
  const spare = (segment: CommandType[] | undefined): CommandType[] =>
    Array.from({ length: design.redundancy }, () =>
      segment && segment.length > 0 ? rng.pick(segment) : rng.pick(DIRECTIONS),
    );

  for (let index = 0; index < segments.length - 1; index += 1) {
    const crate = world.crates.find((item) => item.id === marks[index]?.id);
    if (!crate) return fail('分段时找不到箱子');
    const next = segments[index + 1];
    crate.drops = [...(next ?? []), ...spare(next)];
  }

  draft.initialCommands = [...(segments[0] ?? []), ...spare(segments[0])];
  draft.referenceSolution = {
    totalSteps: world.plan.length,
    commandSegments: segments,
    bonusAchieved: false,
  };

  if (replay(draft, segments).status !== 'VICTORY') return fail('重放没有通关');

  const stars = placeStars(draft, world.plan, design, rng);
  if (stars.length < design.stars) return fail(`星星只放下 ${stars.length} 颗`);
  draft.stars = stars;

  return { level: draft, plan: world.plan };
}

function randomFreeCellFromMap(map: GameMap, rng: Random): Cell | null {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const cell = {
      x: rng.range(1, map.width - 1),
      y: rng.range(1, map.height - 1),
    };
    if (map.tiles[cell.y]?.[cell.x] === 'FLOOR') return cell;
  }
  return null;
}

/** 跑一遍计划，记下每只主线箱是在第几步碎的 */
function destructionMarks(
  level: LevelConfig,
  plan: CommandType[],
): Array<{ id: string; index: number }> | null {
  let state = createInitialState(level);
  const marks: Array<{ id: string; index: number }> = [];
  for (let index = 0; index < plan.length; index += 1) {
    const command = plan[index];
    if (!command) continue;
    const result = step(state, command);
    state = result.state;
    for (const event of result.events) {
      if (event.type !== 'CRATE_DESTROYED') continue;
      if (!level.winCondition.requiredDestroyedCrates.includes(event.crateId))
        continue;
      marks.push({ id: event.crateId, index });
    }
    if (result.status === 'VICTORY') break;
    if (result.status.startsWith('FAILED')) return null;
  }
  return marks;
}

export { createInitialState, step };
