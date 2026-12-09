import type { GameEvent, GameState, MechanismLink } from '../types/game.ts';
import {
  crateAt,
  destroyCrate,
  isFailureStatus,
  movePlayer,
  nudgeCrate,
  resolveTerrain,
  wasteCrate,
} from './movement.ts';

export function scanTriggers(state: GameState): Record<string, boolean> {
  const active: Record<string, boolean> = {};
  for (const mechanism of state.mechanisms) {
    const occupied = isOccupied(
      state,
      mechanism.trigger.x,
      mechanism.trigger.y,
    );
    if (mechanism.trigger.type === 'ONCE_PLATE') {
      active[mechanism.id] =
        Boolean(state.mechanismActive[mechanism.id]) || occupied;
    } else {
      active[mechanism.id] = occupied;
    }
  }
  return active;
}

function isOccupied(state: GameState, x: number, y: number): boolean {
  if (state.player.x === x && state.player.y === y) return true;
  return state.crates.some((crate) => crate.x === x && crate.y === y);
}

function squeeze(
  state: GameState,
  x: number,
  y: number,
  events: GameEvent[],
): void {
  if (state.player.x === x && state.player.y === y) {
    state.status = 'FAILED_CRUSHED_BY_GATE';
    events.push({ type: 'PLAYER_CRUSHED' });
  }
  const crate = crateAt(state, x, y);
  if (!crate) return;
  if (crate.type === 'STONE') {
    wasteCrate(state, crate, events);
    return;
  }
  destroyCrate(state, crate, 'GATE_SQUEEZE', events);
}

function applyPiston(
  state: GameState,
  mechanism: MechanismLink,
  events: GameEvent[],
): void {
  const direction = mechanism.actuator.pushDirection;
  if (!direction) return;
  const { x, y } = mechanism.actuator;
  if (state.player.x === x && state.player.y === y) {
    movePlayer(state, direction);
    resolveTerrain(state, events);
    return;
  }
  const crate = crateAt(state, x, y);
  if (!crate) return;
  if (nudgeCrate(state, crate, direction)) resolveTerrain(state, events);
}

function applyCrusher(
  state: GameState,
  mechanism: MechanismLink,
  events: GameEvent[],
): void {
  const crate = crateAt(state, mechanism.actuator.x, mechanism.actuator.y);
  if (!crate) return;
  if (crate.type === 'STONE') {
    wasteCrate(state, crate, events);
    return;
  }
  destroyCrate(state, crate, 'REMOTE_CRUSHER', events);
}

export function resolveMechanisms(state: GameState, events: GameEvent[]): void {
  if (isFailureStatus(state.status)) return;
  const previous = state.mechanismActive;
  const next = scanTriggers(state);

  for (const mechanism of state.mechanisms) {
    if (isFailureStatus(state.status)) break;
    const wasActive = Boolean(previous[mechanism.id]);
    const nowActive = Boolean(next[mechanism.id]);
    const rising = !wasActive && nowActive;
    const fired =
      (mechanism.actuator.type === 'PISTON' && rising) ||
      (mechanism.actuator.type === 'REMOTE_CRUSHER' && rising) ||
      (mechanism.actuator.type === 'GATE' && wasActive && !nowActive);
    if (!fired) continue;
    events.push({ type: 'MECHANISM_TRIGGERED', mechanismId: mechanism.id });
    if (mechanism.actuator.type === 'PISTON') {
      applyPiston(state, mechanism, events);
    } else if (mechanism.actuator.type === 'REMOTE_CRUSHER') {
      applyCrusher(state, mechanism, events);
    } else {
      squeeze(state, mechanism.actuator.x, mechanism.actuator.y, events);
    }
  }

  state.mechanismActive = next;
}
