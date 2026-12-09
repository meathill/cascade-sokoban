import { LEVEL_COUNT, levelEntry } from '../src/data/index.ts';
import { expandCommands } from '../src/engine/simulator.ts';
import type { CommandType, GameEvent } from '../src/types/game.ts';
import { consumeToken, flyToken, popIn } from './fly.ts';
import { commandName } from './labels.ts';
import {
  bankClear,
  bonusPoints,
  chainPoints,
  clearPoints,
  rateRun,
  recordStars,
  starPoints,
  stepDelay,
  triggerPoints,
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
  // 执行中把还没消费的指令留在队列里，逐条播放消费动效
  const shown = game.playback
    ? game.playback.commands.slice(game.playback.index)
    : current.queue;
  renderQueue(el.queue, shown, current.slotSize, removeCommand);
  const required = current.level.winCondition.requiredDestroyedCrates.length;
  const destroyed = current.state.destroyedCrateIds.filter((id) =>
    current.level.winCondition.requiredDestroyedCrates.includes(id),
  ).length;
  const total = (current.level.stars ?? []).length;
  const collected = current.state.collectedStarIds.length;
  el.progress.textContent = `主线 ${destroyed}/${required}`;
  el.score.textContent = `星星 ${collected}/${total} · 得分 ${game.attemptScore + game.chainScore}`;
  el.slot.textContent = `${current.queue.length}/${current.slotSize}`;
  el.status.textContent = current.message;
  el.status.dataset.status = current.state.status;
  el.run.disabled = game.busy || current.queue.length === 0;
  el.statusShop.hidden = !isStuck() || !canAfford();
  const lack = deficit(game.shopNeeds, current.pool);
  el.needs.hidden = lack.length === 0;
  el.needs.textContent = `还缺 ${lack
    .map(([command, count]) => `${commandName(command)}×${count}`)
    .join(' ')}`;
}

/** 这一关需要、但库存里还不够的指令 */
function deficit(
  needs: CommandType[],
  pool: CommandType[],
): Array<[CommandType, number]> {
  const owned = new Map<CommandType, number>();
  for (const command of pool) {
    owned.set(command, (owned.get(command) ?? 0) + 1);
  }
  const wanted = new Map<CommandType, number>();
  for (const command of needs) {
    wanted.set(command, (wanted.get(command) ?? 0) + 1);
  }
  const result: Array<[CommandType, number]> = [];
  for (const [command, count] of wanted) {
    const lack = count - (owned.get(command) ?? 0);
    if (lack > 0) result.push([command, lack]);
  }
  return result;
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

function applyStep(command: CommandType, ordinal: number): void {
  const session = game.session;
  if (!session) return;
  game.session = stepSession(session, command);
  stage.sync(game.session.state, game.session.lastEvents, { command });
  playStepSounds(game.session.lastEvents);
  scoreChains(game.session.lastEvents, ordinal);
  renderPlay();
}

/** 长队列和机关连锁的奖励：队列第 5 条起每次消费加积分，机关连续触发越多次给得越多 */
function scoreChains(events: GameEvent[], ordinal: number): void {
  const fromQueue = chainPoints(ordinal);
  if (fromQueue > 0) {
    game.chainScore += fromQueue;
    flashCombo(`队列 ×${ordinal}  +${fromQueue}`);
  }
  const triggers = events.filter(
    (event) => event.type === 'MECHANISM_TRIGGERED',
  ).length;
  if (triggers === 0) {
    game.triggerChain = 0;
    return;
  }
  for (let index = 0; index < triggers; index += 1) {
    game.triggerChain += 1;
    const reward = triggerPoints(game.triggerChain);
    game.chainScore += reward;
    sfx.chain(game.triggerChain);
    flashCombo(`机关连锁 ×${game.triggerChain}  +${reward}`);
  }
}

function flashCombo(text: string): void {
  el.combo.hidden = true;
  el.combo.textContent = text;
  // 重新触发一次入场动画
  void el.combo.offsetWidth;
  el.combo.hidden = false;
  window.setTimeout(() => {
    el.combo.hidden = true;
  }, 900);
}

/** 队列里第一条指令被消费时的动效和音效 */
function consumeQueueToken(ordinal: number): void {
  const token = el.queue.querySelector<HTMLElement>('.queue-token');
  if (!token) return;
  const command = token.dataset.command as CommandType | undefined;
  const rect = token.getBoundingClientRect();
  if (command) consumeToken(rect, command, ordinal);
  sfx.consume(ordinal);
  if (ordinal >= 5) {
    const tray = el.queue.closest('.tray');
    if (tray instanceof HTMLElement) {
      tray.classList.remove('shake');
      void tray.offsetWidth;
      tray.classList.add('shake');
    }
  }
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
  game.undoChainScore = game.chainScore;
  const commands = expandCommands(session.queue);
  game.session = { ...session, queue: [] };
  game.playback = { commands, index: 0 };
  renderPlay();
  for (let index = 0; index < commands.length; index += 1) {
    if (game.token !== runId || !game.session) return;
    const command = commands[index];
    if (!command) continue;
    consumeQueueToken(index + 1);
    game.playback = { commands, index: index + 1 };
    applyStep(command, index + 1);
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
  game.playback = null;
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
  const status = session.state.status;
  if (status === 'VICTORY' && game.freeMode) {
    const collected = session.state.collectedStarIds.length;
    const total = (session.level.stars ?? []).length;
    game.attemptScore = starPoints(collected) + game.chainScore;
    game.session = {
      ...session,
      message: `自由模式通关，星星 ${collected}/${total}。不计积分。`,
    };
    showResult(3, collected, total, 0);
    return;
  }
  if (status === 'VICTORY' && !game.attemptBanked) {
    const collected = session.state.collectedStarIds.length;
    const total = (session.level.stars ?? []).length;
    const stars = rateRun(session.level, collected);
    const score =
      clearPoints(game.levelId) +
      starPoints(collected) +
      bonusPoints(session.state.bonusDestroyed) +
      game.chainScore;
    game.attemptScore = score;
    const result = bankClear(game.progress, game.levelId, score);
    game.attemptBanked = true;
    persist(recordStars(result.progress, game.levelId, stars));
    game.session = {
      ...session,
      message: `通关！星星 ${collected}/${total}，入账 ${result.gained} 积分。`,
    };
    showResult(stars, collected, total, result.gained);
    return;
  }
  const continuing = !status.startsWith('FAILED') && status !== 'VICTORY';
  game.session = {
    ...session,
    state: continuing ? { ...session.state, status: 'READY' } : session.state,
    message: status.startsWith('FAILED')
      ? `${session.message} 本关星星还没入账，可以悔棋或重置。`
      : `这一串 ${steps} 步，拆了 ${crates} 只。掉落已经进库存。`,
  };
}

/** 先放礼花，再弹结算卡引导去下一关或商店 */
interface ResultInfo {
  stars: number;
  collected: number;
  total: number;
  gained: number;
  token: number;
}

let pendingResult: ResultInfo | null = null;

/** 先放礼花，再弹结算卡引导去下一关或商店 */
function showResult(
  stars: number,
  collected: number,
  total: number,
  gained: number,
): void {
  pendingResult = { stars, collected, total, gained, token: game.token };
  const token = game.token;
  window.setTimeout(() => {
    if (game.token !== token) return;
    openResult();
  }, 3400);
}

/** 打开结算卡；从商店逛完回来也要能重新打开，否则找不到下一关 */
export function openResult(): void {
  const result = pendingResult;
  if (!result || result.token !== game.token) return;
  const entry = game.freeMode ? null : levelEntry(game.levelId);
  query('#result-level').textContent = entry
    ? `第 ${game.levelId} 关 · ${entry.title}`
    : `自由模式 · ${game.freeTitle}`;
  query('#result-title').textContent =
    result.stars === 3 ? '全部收集' : result.stars === 2 ? '还差几颗' : '通关';
  renderStars(query('#result-stars'), result.stars);
  query('#result-score').textContent = `${game.attemptScore} 分`;
  query('#result-detail').textContent =
    result.stars === 3
      ? `星星 ${result.collected}/${result.total} 全部到手 · 入账 ${result.gained} 积分`
      : `星星 ${result.collected}/${result.total}，还差 ${result.total - result.collected} 颗拿三星 · 入账 ${result.gained} 积分`;
  button('#next').hidden = game.freeMode || game.levelId >= LEVEL_COUNT;
  button('#result-shop').hidden = game.freeMode || !canAfford();
  button('#result-retry').textContent = game.freeMode ? '再来一张' : '再玩一次';
  el.result.hidden = false;
}

export function clearResult(): void {
  pendingResult = null;
  el.result.hidden = true;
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
  for (let index = 0; index < reference.length; index += 1) {
    if (game.token !== runId || !game.session) return;
    const command = reference[index];
    if (!command) continue;
    applyStep(command, index + 1);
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
  game.chainScore = game.undoChainScore;
  game.triggerChain = 0;
  game.session = { ...snapshot, message: '上一次执行已撤销。' };
  game.undoSnapshot = null;
  snapStage();
  renderPlay();
}
