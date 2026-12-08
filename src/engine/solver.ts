import type {
  CommandType,
  Direction,
  GameState,
  LevelConfig,
} from '../types/game.ts';
import { DIRECTION_DELTAS } from './movement.ts';
import { createInitialState, replay, step } from './simulator.ts';

const SEARCH_COMMANDS: Array<Direction | 'WAIT'> = [
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'WAIT',
];
const STATE_LIMIT = 100_000;

function stateKey(state: GameState): string {
  const filled: string[] = [];
  for (let y = 0; y < state.height; y += 1) {
    for (let x = 0; x < state.width; x += 1) {
      if (state.grid[y][x] === 'FILLED_PIT') filled.push(`${x},${y}`);
    }
  }
  const active = state.mechanisms
    .filter((mechanism) => state.mechanismActive[mechanism.id])
    .map((mechanism) => mechanism.id)
    .sort()
    .join(',');
  const destroyed = [...state.destroyedCrateIds].sort().join(',');
  const crates = state.crates
    .map((crate) => `${crate.id}@${crate.x},${crate.y}`)
    .sort()
    .join('|');
  return `${state.player.x},${state.player.y}|${destroyed}|${active}|${filled.join(';')}|${crates}`;
}

export function replayStillWins(
  level: LevelConfig,
  segments: CommandType[][],
): boolean {
  return replay(level, segments).status === 'VICTORY';
}

/** 只走路、不推箱。踏板仍会触发，用来识别“完全不碰箱子也能通关”的退化解。 */
export function hasCrateFreeVictory(level: LevelConfig): boolean {
  const start = createInitialState(level);
  const queue = [start];
  const seen = new Set<string>([stateKey(start)]);
  let head = 0;

  while (head < queue.length) {
    if (seen.size > STATE_LIMIT) {
      throw new Error(`${level.id} 的无推箱搜索超过 ${STATE_LIMIT} 个状态`);
    }
    const current = queue[head];
    head += 1;
    if (current.status === 'VICTORY') return true;
    if (current.status.startsWith('FAILED')) continue;

    for (const command of SEARCH_COMMANDS) {
      if (command !== 'WAIT') {
        const delta = DIRECTION_DELTAS[command];
        const nextX = current.player.x + delta.x;
        const nextY = current.player.y + delta.y;
        if (
          current.crates.some((crate) => crate.x === nextX && crate.y === nextY)
        )
          continue;
      }
      const result = step(current, command);
      if (result.status === 'VICTORY') return true;
      if (result.status.startsWith('FAILED')) continue;
      const key = stateKey(result.state);
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push(result.state);
    }
  }
  return false;
}
