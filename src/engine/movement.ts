import type {
  Cell,
  Crate,
  Direction,
  GameEvent,
  GameState,
  TileType,
} from '../types/game.ts';

export const DIRECTION_DELTAS: Record<Direction, { x: number; y: number }> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

export function isFailureStatus(status: GameState['status']): boolean {
  return status === 'FAILED_FELL_IN_PIT' || status === 'FAILED_CRUSHED_BY_GATE';
}

export function tileAt(
  state: GameState,
  x: number,
  y: number,
): TileType | null {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) return null;
  return state.grid[y]?.[x] ?? null;
}

export function crateAt(
  state: GameState,
  x: number,
  y: number,
): Crate | undefined {
  return state.crates.find((crate) => crate.x === x && crate.y === y);
}

export function isClosedGate(state: GameState, x: number, y: number): boolean {
  return state.mechanisms.some((mechanism) => {
    return (
      mechanism.actuator.type === 'GATE' &&
      mechanism.actuator.x === x &&
      mechanism.actuator.y === y &&
      !state.mechanismActive[mechanism.id]
    );
  });
}

export function isBlocked(state: GameState, x: number, y: number): boolean {
  const tile = tileAt(state, x, y);
  if (tile === null || tile === 'WALL' || tile === 'VOID' || tile === 'WATER')
    return true;
  return isClosedGate(state, x, y);
}

export function isOneWayBlocked(
  state: GameState,
  x: number,
  y: number,
  direction: Direction,
): boolean {
  const oneWay = state.oneWays.find((item) => item.x === x && item.y === y);
  return oneWay !== undefined && oneWay.direction !== direction;
}

/** 传送门的出口；这一格不是传送门时返回 null */
export function portalExit(
  state: GameState,
  x: number,
  y: number,
): Cell | null {
  for (const portal of state.portals) {
    if (portal.a.x === x && portal.a.y === y) return portal.b;
    if (portal.b.x === x && portal.b.y === y) return portal.a;
  }
  return null;
}

/** 地形和单向通道是否允许朝 direction 进入这一格（不管占用） */
export function isPassable(
  state: GameState,
  x: number,
  y: number,
  direction: Direction,
): boolean {
  return !isBlocked(state, x, y) && !isOneWayBlocked(state, x, y, direction);
}

/** 能否朝 direction 进入这一格：地形、单向通道、占用、传送门出口都要过得去 */
export function canEnter(
  state: GameState,
  x: number,
  y: number,
  direction: Direction,
  movingCrateId?: string,
): boolean {
  if (!isPassable(state, x, y, direction)) return false;
  if (state.player.x === x && state.player.y === y) return false;
  const occupant = crateAt(state, x, y);
  if (occupant && occupant.id !== movingCrateId) return false;
  const exit = portalExit(state, x, y);
  if (!exit) return true;
  if (isBlocked(state, exit.x, exit.y)) return false;
  if (state.player.x === exit.x && state.player.y === exit.y) return false;
  const exitOccupant = crateAt(state, exit.x, exit.y);
  return !exitOccupant || exitOccupant.id === movingCrateId;
}

export function slide(
  state: GameState,
  entity: Cell,
  direction: Direction,
  movingCrateId?: string,
): void {
  const delta = DIRECTION_DELTAS[direction];
  const limit = state.width + state.height;
  for (let step = 0; step < limit; step += 1) {
    if (tileAt(state, entity.x, entity.y) !== 'ICE') return;
    const nextX = entity.x + delta.x;
    const nextY = entity.y + delta.y;
    if (!canEnter(state, nextX, nextY, direction, movingCrateId)) return;
    entity.x = nextX;
    entity.y = nextY;
  }
}

function teleport(state: GameState, entity: Cell): void {
  const exit = portalExit(state, entity.x, entity.y);
  if (!exit) return;
  entity.x = exit.x;
  entity.y = exit.y;
}

/** 位移收尾：先滑行，再过传送门 */
function settle(
  state: GameState,
  entity: Cell,
  direction: Direction,
  movingCrateId?: string,
): void {
  slide(state, entity, direction, movingCrateId);
  teleport(state, entity);
}

/** 石箱和陷在沙里的箱子都要「大力」才推得动 */
function needsPower(state: GameState, crate: Crate): boolean {
  return crate.type === 'STONE' || tileAt(state, crate.x, crate.y) === 'SAND';
}

export function movePlayer(state: GameState, direction: Direction): void {
  const delta = DIRECTION_DELTAS[direction];
  state.player.facing = direction;
  const nextX = state.player.x + delta.x;
  const nextY = state.player.y + delta.y;
  if (!isPassable(state, nextX, nextY, direction)) return;

  const crate = crateAt(state, nextX, nextY);
  if (crate) {
    const power = needsPower(state, crate);
    if (power && !state.power) return;
    const beyondX = nextX + delta.x;
    const beyondY = nextY + delta.y;
    if (!canEnter(state, beyondX, beyondY, direction, crate.id)) return;
    crate.x = beyondX;
    crate.y = beyondY;
    if (power) state.power = false;
    state.player.x = nextX;
    state.player.y = nextY;
    settle(state, crate, direction, crate.id);
    settle(state, state.player, direction);
    return;
  }

  if (!canEnter(state, nextX, nextY, direction)) return;
  state.player.x = nextX;
  state.player.y = nextY;
  settle(state, state.player, direction);
}

export function dash(state: GameState): void {
  const direction = state.player.facing;
  const delta = DIRECTION_DELTAS[direction];
  const limit = state.width + state.height;
  for (let step = 0; step < limit; step += 1) {
    const nextX = state.player.x + delta.x;
    const nextY = state.player.y + delta.y;
    if (isBlocked(state, nextX, nextY)) return;
    if (isOneWayBlocked(state, nextX, nextY, direction)) return;
    // 撞上箱子或传送门就按普通的一步结算，冲刺到此为止
    if (crateAt(state, nextX, nextY) || portalExit(state, nextX, nextY)) {
      movePlayer(state, direction);
      return;
    }
    state.player.x = nextX;
    state.player.y = nextY;
  }
}

function targetMatches(state: GameState, crate: Crate): boolean {
  if (!crate.targetId) return true;
  return state.targetIds[`${crate.x},${crate.y}`] === crate.targetId;
}

function removeCrate(state: GameState, crateId: string): void {
  state.crates = state.crates.filter((crate) => crate.id !== crateId);
}

export function wasteCrate(
  state: GameState,
  crate: Crate,
  events: GameEvent[],
): void {
  removeCrate(state, crate.id);
  state.wastedCrateIds.push(crate.id);
  events.push({
    type: 'CRATE_WASTED',
    crateId: crate.id,
    x: crate.x,
    y: crate.y,
  });
}

export function destroyCrate(
  state: GameState,
  crate: Crate,
  reason: 'TARGET_CRUSH' | 'GATE_SQUEEZE' | 'REMOTE_CRUSHER',
  events: GameEvent[],
): void {
  const drops = crate.type === 'STONE' ? [] : [...crate.drops];
  removeCrate(state, crate.id);
  if (crate.type === 'STONE') {
    state.wastedCrateIds.push(crate.id);
    events.push({
      type: 'CRATE_WASTED',
      crateId: crate.id,
      x: crate.x,
      y: crate.y,
    });
    return;
  }
  state.destroyedCrateIds.push(crate.id);
  state.availableCommands.push(...drops);
  events.push({ type: 'CRATE_DESTROYED', crateId: crate.id, reason, drops });
  collectCrateStar(state, crate.id, events);
}

/** 藏在箱子里的星星，箱子碎掉时一并收集 */
function collectCrateStar(
  state: GameState,
  crateId: string,
  events: GameEvent[],
): void {
  for (const star of state.stars) {
    if (star.crateId !== crateId) continue;
    if (state.collectedStarIds.includes(star.id)) continue;
    state.collectedStarIds.push(star.id);
    events.push({ type: 'STAR_COLLECTED', starId: star.id });
  }
}

/** 星星只在实体停稳时收集，滑行经过不算 */
function collectStar(
  state: GameState,
  x: number,
  y: number,
  events: GameEvent[],
): void {
  const star = state.stars.find(
    (item) =>
      item.x === x && item.y === y && !state.collectedStarIds.includes(item.id),
  );
  if (!star) return;
  state.collectedStarIds.push(star.id);
  events.push({ type: 'STAR_COLLECTED', starId: star.id });
}

export function resolveTerrain(state: GameState, events: GameEvent[]): void {
  if (isFailureStatus(state.status)) return;
  if (tileAt(state, state.player.x, state.player.y) === 'PIT') {
    state.status = 'FAILED_FELL_IN_PIT';
    events.push({ type: 'PLAYER_FELL' });
    return;
  }
  collectStar(state, state.player.x, state.player.y, events);

  const crates = [...state.crates].sort((left, right) =>
    left.id.localeCompare(right.id),
  );
  for (const crate of crates) {
    if (!state.crates.some((item) => item.id === crate.id)) continue;
    const tile = tileAt(state, crate.x, crate.y);
    if (tile === 'PIT') {
      state.grid[crate.y][crate.x] = 'FILLED_PIT';
      wasteCrate(state, crate, events);
      continue;
    }
    if (
      tile === 'TARGET_CRUSH' &&
      crate.type !== 'STONE' &&
      targetMatches(state, crate)
    ) {
      destroyCrate(state, crate, 'TARGET_CRUSH', events);
      continue;
    }
    collectStar(state, crate.x, crate.y, events);
  }
}

export function nudgeCrate(
  state: GameState,
  crate: Crate,
  direction: Direction,
): boolean {
  // 陷在沙里的箱子只有「大力」推得动，活塞也不行
  if (tileAt(state, crate.x, crate.y) === 'SAND') return false;
  const delta = DIRECTION_DELTAS[direction];
  const nextX = crate.x + delta.x;
  const nextY = crate.y + delta.y;
  if (!canEnter(state, nextX, nextY, direction, crate.id)) return false;
  crate.x = nextX;
  crate.y = nextY;
  settle(state, crate, direction, crate.id);
  return true;
}
