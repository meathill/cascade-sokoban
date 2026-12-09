import type {
  CommandType,
  Direction,
  GameEvent,
  GameState,
  LevelConfig,
  ReplayResult,
  RunMode,
  StepResult,
} from '../types/game.ts';
import { resolveMechanisms, scanTriggers } from './mechanisms.ts';
import {
  dash,
  isFailureStatus,
  movePlayer,
  resolveTerrain,
} from './movement.ts';

const DIRECTIONS = new Set<CommandType>(['UP', 'DOWN', 'LEFT', 'RIGHT']);

function isDirection(command: CommandType): command is Direction {
  return DIRECTIONS.has(command);
}

function isTerminal(status: GameState['status']): boolean {
  return status === 'VICTORY' || isFailureStatus(status);
}

function gainedDrops(events: GameEvent[]): boolean {
  return events.some(
    (event) => event.type === 'CRATE_DESTROYED' && event.drops.length > 0,
  );
}

function finalize(state: GameState, events: GameEvent[]): void {
  if (isFailureStatus(state.status)) return;
  const required = state.winCondition.requiredDestroyedCrates;
  const won =
    required.length > 0 &&
    required.every((id) => state.destroyedCrateIds.includes(id));
  state.bonusDestroyed = state.winCondition.bonusCrateIds.filter((id) =>
    state.destroyedCrateIds.includes(id),
  ).length;
  if (won) {
    state.status = 'VICTORY';
    events.push({ type: 'VICTORY', bonusDestroyed: state.bonusDestroyed });
    return;
  }
  state.status = gainedDrops(events) ? 'PAUSED_FOR_INPUT' : 'READY';
}

export function createInitialState(level: LevelConfig): GameState {
  const state: GameState = {
    grid: level.grid.tiles.map((row) => row.slice()),
    width: level.grid.width,
    height: level.grid.height,
    player: { x: level.playerStart.x, y: level.playerStart.y, facing: 'RIGHT' },
    crates: level.crates.map((crate) => ({
      ...crate,
      drops: [...crate.drops],
    })),
    stars: (level.stars ?? []).map((star) => ({ ...star })),
    collectedStarIds: [],
    portals: (level.portals ?? []).map((portal) => ({
      id: portal.id,
      a: { ...portal.a },
      b: { ...portal.b },
    })),
    oneWays: (level.oneWays ?? []).map((oneWay) => ({ ...oneWay })),
    mechanisms: level.mechanisms.map((mechanism) => ({
      ...mechanism,
      trigger: { ...mechanism.trigger },
      actuator: { ...mechanism.actuator },
    })),
    mechanismActive: {},
    availableCommands: [...level.initialCommands],
    destroyedCrateIds: [],
    wastedCrateIds: [],
    targetIds: { ...(level.grid.targetIds ?? {}) },
    winCondition: {
      requiredDestroyedCrates: [...level.winCondition.requiredDestroyedCrates],
      bonusCrateIds: [...level.winCondition.bonusCrateIds],
    },
    status: 'READY',
    stepsConsumed: 0,
    bonusDestroyed: 0,
    power: false,
  };
  state.mechanismActive = scanTriggers(state);
  return state;
}

export function step(state: GameState, command: CommandType): StepResult {
  if (isTerminal(state.status)) {
    return { state, status: state.status, events: [] };
  }

  const next = structuredClone(state);
  const events: GameEvent[] = [];
  if (command === 'DASH') dash(next);
  else if (isDirection(command)) movePlayer(next, command);
  else if (command === 'POWER') next.power = true;

  resolveTerrain(next, events);
  resolveMechanisms(next, events);
  finalize(next, events);
  next.stepsConsumed += 1;
  return { state: next, status: next.status, events };
}

export function expandCommands(commands: CommandType[]): CommandType[] {
  const expanded: CommandType[] = [];
  for (let index = 0; index < commands.length; index += 1) {
    const command = commands[index];
    if (command !== 'LOOP_2') {
      expanded.push(command);
      continue;
    }
    const first = commands[index + 1];
    const second = commands[index + 2];
    if (!first || !second || first === 'LOOP_2' || second === 'LOOP_2')
      continue;
    expanded.push(first, second, first, second);
    index += 2;
  }
  return expanded;
}

function finishIfExhausted(result: StepResult): StepResult {
  if (isTerminal(result.status)) return result;
  const state = { ...result.state, status: 'OUT_OF_COMMANDS' as const };
  return { state, status: 'OUT_OF_COMMANDS', events: result.events };
}

export function runCommands(
  state: GameState,
  commands: CommandType[],
  mode: RunMode = 'continuous',
): StepResult {
  let current = state;
  const events: GameEvent[] = [];
  for (const command of expandCommands(commands)) {
    if (isTerminal(current.status)) break;
    const result = step(current, command);
    events.push(...result.events);
    current = result.state;
    if (isTerminal(result.status)) {
      return { state: current, status: result.status, events };
    }
    if (mode === 'pause-on-drop' && result.status === 'PAUSED_FOR_INPUT') {
      return { state: current, status: 'PAUSED_FOR_INPUT', events };
    }
  }
  return finishIfExhausted({ state: current, status: current.status, events });
}

function takeCommand(
  ledger: Map<CommandType, number>,
  command: CommandType,
): boolean {
  const count = ledger.get(command) ?? 0;
  if (count <= 0) return false;
  ledger.set(command, count - 1);
  return true;
}

function addCommands(
  ledger: Map<CommandType, number>,
  commands: CommandType[],
): void {
  for (const command of commands)
    ledger.set(command, (ledger.get(command) ?? 0) + 1);
}

export function replay(
  level: LevelConfig,
  segments: CommandType[][],
): ReplayResult {
  let state = createInitialState(level);
  const ledger = new Map<CommandType, number>();
  addCommands(ledger, level.initialCommands);
  const events: GameEvent[] = [];
  const commands = expandCommands(segments.flat());

  for (const command of commands) {
    if (isTerminal(state.status)) break;
    if (!takeCommand(ledger, command)) {
      state = { ...state, status: 'OUT_OF_COMMANDS' };
      return {
        state,
        status: 'OUT_OF_COMMANDS',
        events,
        stepsConsumed: state.stepsConsumed,
      };
    }
    const ownedBefore = state.availableCommands.length;
    const result = step(state, command);
    addCommands(ledger, result.state.availableCommands.slice(ownedBefore));
    events.push(...result.events);
    state = result.state;
    if (isTerminal(result.status)) break;
  }

  if (!isTerminal(state.status)) {
    state = { ...state, status: 'OUT_OF_COMMANDS' };
  }
  return {
    state,
    status: state.status,
    events,
    stepsConsumed: state.stepsConsumed,
  };
}
