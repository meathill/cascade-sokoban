import { createInitialState, step } from '../src/engine/simulator.ts';
import type {
  CommandType,
  EngineStatus,
  GameEvent,
  GameState,
  LevelConfig,
} from '../src/types/game.ts';

export interface Loadout {
  slotSize: number;
  extraCommands: CommandType[];
}

export interface PlaySession {
  level: LevelConfig;
  state: GameState;
  pool: CommandType[];
  queue: CommandType[];
  executed: CommandType[];
  slotSize: number;
  message: string;
  /** 最近一步产生的事件，供表现层播放动画 */
  lastEvents: GameEvent[];
}

const OPENING =
  '把库存里的指令排成队列，再执行。箱子碎开会暂停，新指令进库存。';

export function openLevel(level: LevelConfig, loadout?: Loadout): PlaySession {
  const slotSize = loadout?.slotSize ?? 8;
  return {
    level,
    state: createInitialState(level),
    pool: [...level.initialCommands, ...(loadout?.extraCommands ?? [])],
    queue: [],
    executed: [],
    slotSize,
    message: OPENING,
    lastEvents: [],
  };
}

export function enqueue(session: PlaySession, poolIndex: number): PlaySession {
  const command = session.pool[poolIndex];
  if (!command || isLocked(session.state.status)) return session;
  if (session.queue.length >= session.slotSize) {
    return {
      ...session,
      message: `编程槽已满（${session.slotSize}）。商店可以加长。`,
    };
  }
  const pool = session.pool.slice();
  pool.splice(poolIndex, 1);
  return {
    ...session,
    pool,
    queue: [...session.queue, command],
    message: session.message,
  };
}

export function dequeue(session: PlaySession, queueIndex: number): PlaySession {
  const command = session.queue[queueIndex];
  if (!command || isLocked(session.state.status)) return session;
  const queue = session.queue.slice();
  queue.splice(queueIndex, 1);
  return { ...session, queue, pool: [...session.pool, command] };
}

export function enqueueFirst(
  session: PlaySession,
  command: CommandType,
): PlaySession {
  return enqueue(session, session.pool.indexOf(command));
}

export function dequeueLast(session: PlaySession): PlaySession {
  return dequeue(session, session.queue.length - 1);
}

export function runNext(session: PlaySession): PlaySession {
  const command = session.queue[0];
  if (!command) {
    return { ...session, message: '队列是空的。先从库存里拿指令。' };
  }
  if (isLocked(session.state.status)) return session;
  return stepSession({ ...session, queue: session.queue.slice(1) }, command);
}

export function stepSession(
  session: PlaySession,
  command: CommandType,
): PlaySession {
  if (isLocked(session.state.status)) return session;
  const before = session.state.availableCommands.length;
  const result = step(session.state, command);
  const gained = result.state.availableCommands.slice(before);
  const note = describe(result.status, gained.length);
  return {
    ...session,
    state: result.state,
    pool: [...session.pool, ...gained],
    executed: [...session.executed, command],
    message: note || session.message,
    lastEvents: result.events,
  };
}

export function countNewCrates(
  before: PlaySession,
  after: PlaySession,
): number {
  const seen = new Set(before.state.destroyedCrateIds);
  return after.state.destroyedCrateIds.filter((id) => !seen.has(id)).length;
}

export function nextReference(session: PlaySession): CommandType | null {
  const reference = session.level.referenceSolution.commandSegments.flat();
  for (let index = 0; index < session.executed.length; index += 1) {
    if (session.executed[index] !== reference[index]) return null;
  }
  return reference[session.executed.length] ?? null;
}

function isLocked(status: EngineStatus): boolean {
  return (
    status === 'VICTORY' ||
    status === 'FAILED_FELL_IN_PIT' ||
    status === 'FAILED_CRUSHED_BY_GATE'
  );
}

function describe(status: EngineStatus, gained: number): string {
  if (status === 'VICTORY') return '主线箱子都拆掉了。';
  if (status === 'FAILED_FELL_IN_PIT') return '人掉进坑里了。重置再试。';
  if (status === 'FAILED_CRUSHED_BY_GATE') return '门关上时人还站在门上。';
  if (status === 'PAUSED_FOR_INPUT') {
    return `拿到 ${gained} 条新指令。排进队列后再执行。`;
  }
  return '';
}
