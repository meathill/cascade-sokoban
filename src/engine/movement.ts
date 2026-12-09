import type {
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
  if (tile === null || tile === 'WALL' || tile === 'VOID') return true;
  return isClosedGate(state, x, y);
}

function canSlideInto(
  state: GameState,
  x: number,
  y: number,
  movingCrateId?: string,
): boolean {
  if (isBlocked(state, x, y)) return false;
  if (state.player.x === x && state.player.y === y) return false;
  const occupant = crateAt(state, x, y);
  return !occupant || occupant.id === movingCrateId;
}

export function slide(
  state: GameState,
  entity: { x: number; y: number },
  direction: Direction,
  movingCrateId?: string,
): void {
  const delta = DIRECTION_DELTAS[direction];
  const limit = state.width + state.height;
  for (let step = 0; step < limit; step += 1) {
    if (tileAt(state, entity.x, entity.y) !== 'ICE') return;
    const nextX = entity.x + delta.x;
    const nextY = entity.y + delta.y;
    if (!canSlideInto(state, nextX, nextY, movingCrateId)) return;
    entity.x = nextX;
    entity.y = nextY;
  }
}

export function movePlayer(state: GameState, direction: Direction): void {
  const delta = DIRECTION_DELTAS[direction];
  state.player.facing = direction;
  const nextX = state.player.x + delta.x;
  const nextY = state.player.y + delta.y;
  if (isBlocked(state, nextX, nextY)) return;

  const crate = crateAt(state, nextX, nextY);
  if (crate) {
    if (crate.type === 'STONE' && !state.power) return;
    const beyondX = nextX + delta.x;
    const beyondY = nextY + delta.y;
    if (isBlocked(state, beyondX, beyondY) || crateAt(state, beyondX, beyondY))
      return;
    crate.x = beyondX;
    crate.y = beyondY;
    state.player.x = nextX;
    state.player.y = nextY;
    if (crate.type === 'STONE') state.power = false;
    slide(state, crate, direction, crate.id);
    slide(state, state.player, direction);
    return;
  }

  state.player.x = nextX;
  state.player.y = nextY;
  slide(state, state.player, direction);
}

export function dash(state: GameState): void {
  const direction = state.player.facing;
  const delta = DIRECTION_DELTAS[direction];
  const limit = state.width + state.height;
  for (let step = 0; step < limit; step += 1) {
    const nextX = state.player.x + delta.x;
    const nextY = state.player.y + delta.y;
    if (isBlocked(state, nextX, nextY)) return;
    if (crateAt(state, nextX, nextY)) {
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
}

export function resolveTerrain(state: GameState, events: GameEvent[]): void {
  if (isFailureStatus(state.status)) return;
  if (tileAt(state, state.player.x, state.player.y) === 'PIT') {
    state.status = 'FAILED_FELL_IN_PIT';
    events.push({ type: 'PLAYER_FELL' });
    return;
  }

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
    }
  }
}

export function nudgeCrate(
  state: GameState,
  crate: Crate,
  direction: Direction,
): boolean {
  const delta = DIRECTION_DELTAS[direction];
  const nextX = crate.x + delta.x;
  const nextY = crate.y + delta.y;
  if (isBlocked(state, nextX, nextY) || crateAt(state, nextX, nextY))
    return false;
  if (state.player.x === nextX && state.player.y === nextY) return false;
  crate.x = nextX;
  crate.y = nextY;
  slide(state, crate, direction, crate.id);
  return true;
}
