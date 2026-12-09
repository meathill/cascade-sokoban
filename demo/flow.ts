import { expandCommands } from '../src/engine/simulator.ts';
import type { CommandType, GameEvent } from '../src/types/game.ts';
import { levelById } from './campaign.ts';
import { flyToken, popIn } from './fly.ts';
import { commandName } from './labels.ts';
import {
  bankClear,
  parScore,
  rateRun,
  recordStars,
  scoreRun,
  stepDelay,
} from './progress.ts';
import { canAfford, game, persist, stage } from './runtime.ts';
import {
  countNewCrates,
  dequeue,
  enqueueFirst,
  nextReference,
  openLevel,
  type PlaySession,
  stepSession,
} from './session.ts';
import { sfx } from './sfx.ts';
import { button, el, query } from './shell.ts';
import { renderQueue, renderStacks, renderStars } from './view.ts';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function renderPlay(): void {
  const current = game.session;
  if (!current) return;
  renderStacks(el.pool, current.pool, pickCommand);
  renderQueue(el.queue, current.queue, current.slotSize, removeCommand);
  const required = current.level.winCondition.requiredDestroyedCrates.length;
  const destroyed = current.state.destroyedCrateIds.filter((id) =>
    current.level.winCondition.requiredDestroyedCrates.includes(id),
  ).length;
  el.progress.textContent = `主线 ${destroyed}/${required}`;
  el.score.textContent = `得分 ${game.attemptScore} · 参考 ${parScore(current.level)}`;
  el.slot.textContent = `${current.queue.length}/${current.slotSize}`;
  el.status.textContent = current.message;
  el.status.dataset.status = current.state.status;
  el.run.disabled = game.busy || current.queue.length === 0;
  el.statusShop.hidden = !isStuck() || !canAfford();
}

/** 指令用光或失败时，提示可以去商店补货 */
function isStuck(): boolean {
  const session = game.session;
  if (!session) return false;
  const status = session.state.status;
  if (status === 'VICTORY') return false;
  if (status.startsWith('FAILED')) return true;
  return session.pool.length === 0 && session.queue.length === 0;
}

/** 库存里的指令飞进队列 */
export function pickCommand(command: CommandType, source: HTMLElement): void {
  const session = game.session;
  if (!session || game.busy) return;
  const from = source.getBoundingClientRect();
  const before = session.queue.length;
  game.session = enqueueFirst(session, command);
  if (game.session.queue.length === before) {
    renderPlay();
    return;
  }
  sfx.fly();
  renderPlay();
  const target = el.queue.children[before];
  if (!(target instanceof HTMLElement)) return;
  target.style.visibility = 'hidden';
  flyToken(from, target.getBoundingClientRect(), command, () => {
    target.style.visibility = '';
    popIn(target);
  });
}

/** 队列里的指令飞回库存 */
export function removeCommand(index: number, source: HTMLElement): void {
  const session = game.session;
  if (!session || game.busy) return;
  const command = session.queue[index];
  if (!command) return;
  const from = source.getBoundingClientRect();
  game.session = dequeue(session, index);
  sfx.fly();
  renderPlay();
  const stack = el.pool.querySelector<HTMLElement>(
    `.stack[data-command="${command}"]`,
  );
  if (!stack) return;
  flyToken(from, stack.getBoundingClientRect(), command, () => popIn(stack));
}

function applyStep(command: CommandType): void {
  const session = game.session;
  if (!session) return;
  game.session = stepSession(session, command);
  stage.sync(game.session.state, game.session.lastEvents, { command });
  playStepSounds(game.session.lastEvents);
  renderPlay();
}

function playStepSounds(events: GameEvent[]): void {
  if (events.some((event) => event.type === 'VICTORY')) sfx.win();
  else if (
    events.some(
      (event) =>
        event.type === 'PLAYER_FELL' || event.type === 'PLAYER_CRUSHED',
    )
  )
    sfx.fail();
  else if (events.some((event) => event.type === 'CRATE_DESTROYED'))
    sfx.crush();
  else if (events.some((event) => event.type === 'CRATE_WASTED')) sfx.push();
  else sfx.step();
}

function snapStage(): void {
  if (!game.session) return;
  stage.sync(game.session.state, [], { instant: true });
}

export async function playQueue(): Promise<void> {
  const session = game.session;
  if (!session || game.busy || session.queue.length === 0) return;
  const runId = game.token + 1;
  game.token = runId;
  game.busy = true;
  const snapshot = session;
  game.undoSnapshot = snapshot;
  game.undoScore = game.attemptScore;
  const commands = expandCommands(session.queue);
  game.session = { ...session, queue: [] };
  renderPlay();
  for (const command of commands) {
    if (game.token !== runId || !game.session) return;
    applyStep(command);
    const status = game.session.state.status;
    if (status === 'FAILED_FELL_IN_PIT' && game.progress.ropeCharges > 0) {
      persist({
        ...game.progress,
        ropeCharges: game.progress.ropeCharges - 1,
      });
      game.session = { ...snapshot, message: '安全绳把这次执行拉回来了。' };
      snapStage();
      break;
    }
    if (status === 'VICTORY' || status.startsWith('FAILED')) break;
    await delay(stepDelay(game.progress.speed));
  }
  if (game.token === runId && game.session) finishRun(snapshot);
  if (game.token === runId) game.busy = false;
  renderPlay();
}

function finishRun(snapshot: PlaySession): void {
  const session = game.session;
  if (!session) return;
  const steps = session.state.stepsConsumed - snapshot.state.stepsConsumed;
  if (steps <= 0) return;
  const crates = countNewCrates(snapshot, session);
  const gained = scoreRun(steps, crates);
  game.attemptScore += gained;
  const status = session.state.status;
  if (status === 'VICTORY' && !game.attemptBanked) {
    const stars = rateRun(session.level, game.attemptScore);
    const result = bankClear(game.progress, game.levelId, game.attemptScore);
    game.attemptBanked = true;
    persist(recordStars(result.progress, game.levelId, stars));
    game.session = {
      ...session,
      message: `这一串 ${steps} 步，拆了 ${crates} 只。通关！`,
    };
    showResult(stars, result.gained);
    return;
  }
  const continuing = !status.startsWith('FAILED') && status !== 'VICTORY';
  game.session = {
    ...session,
    state: continuing ? { ...session.state, status: 'READY' } : session.state,
    message: status.startsWith('FAILED')
      ? `${session.message} 本关得分还没入账，可以悔棋或重置。`
      : `这一串 ${steps} 步，拆了 ${crates} 只，得分 ${gained}。掉落已经进库存。`,
  };
}

/** 先放礼花，再弹结算卡引导去下一关或商店 */
function showResult(stars: number, gained: number): void {
  const session = game.session;
  if (!session) return;
  const runId = game.token;
  const spec = levelById(game.levelId);
  const par = parScore(session.level);
  window.setTimeout(() => {
    if (game.token !== runId) return;
    query('#result-level').textContent =
      `第 ${game.levelId} 关 · ${spec.title}`;
    query('#result-title').textContent =
      stars === 3 ? '完美通关' : stars === 2 ? '干得漂亮' : '通关';
    renderStars(query('#result-stars'), stars);
    query('#result-score').textContent = `${game.attemptScore} 分`;
    query('#result-detail').textContent =
      stars === 3
        ? `追平参考解 ${par} 分 · 入账 ${gained} 积分`
        : `参考解 ${par} 分，再快一点能拿三星 · 入账 ${gained} 积分`;
    button('#next').hidden = game.levelId >= 20;
    button('#result-shop').hidden = !canAfford();
    el.result.hidden = false;
  }, 3400);
}

export async function playReference(): Promise<void> {
  const session = game.session;
  if (!session) return;
  const runId = game.token + 1;
  game.token = runId;
  game.busy = true;
  game.session = openLevel(session.level, {
    slotSize: game.progress.slotSize,
    extraCommands: game.progress.extraCommands,
  });
  game.attemptScore = 0;
  stage.loadLevel(game.session.level, game.session.state);
  renderPlay();
  const reference = game.session.level.referenceSolution.commandSegments.flat();
  for (const command of reference) {
    if (game.token !== runId || !game.session) return;
    applyStep(command);
    const status = game.session.state.status;
    if (status === 'VICTORY' || status.startsWith('FAILED')) break;
    await delay(stepDelay(game.progress.speed));
  }
  if (game.token === runId && game.session) {
    game.session = {
      ...game.session,
      message: '这是参考解，不计分，也不解锁。重置后自己再走。',
    };
    game.busy = false;
    renderPlay();
  }
}

export function showHint(): void {
  const session = game.session;
  if (!session || game.busy) return;
  if (game.progress.scoutCharges <= 0) {
    game.session = { ...session, message: '没有路标了。商店可以买。' };
    renderPlay();
    return;
  }
  const command = nextReference(session);
  if (!command) {
    game.session = {
      ...session,
      message: '你已经偏离参考解，这次不消耗路标。',
    };
    renderPlay();
    return;
  }
  persist({ ...game.progress, scoutCharges: game.progress.scoutCharges - 1 });
  game.session = {
    ...session,
    message: `参考解的下一步是「${commandName(command)}」。还剩 ${game.progress.scoutCharges} 次。`,
  };
  renderPlay();
}

export function undoRun(): void {
  const session = game.session;
  const snapshot = game.undoSnapshot;
  if (!session || game.busy || !snapshot) return;
  if (game.attemptBanked) {
    game.session = { ...session, message: '这关已经入账，不能悔棋。' };
    renderPlay();
    return;
  }
  if (game.progress.undoCharges <= 0) {
    game.session = { ...session, message: '没有悔棋次数了。' };
    renderPlay();
    return;
  }
  persist({ ...game.progress, undoCharges: game.progress.undoCharges - 1 });
  game.attemptScore = game.undoScore;
  game.session = { ...snapshot, message: '上一次执行已撤销。' };
  game.undoSnapshot = null;
  snapStage();
  renderPlay();
}
