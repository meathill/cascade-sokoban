import { generateLevel } from '../src/generator/index.ts';
import type { CommandType, LevelConfig } from '../src/types/game.ts';
import { renderBoard } from './board.ts';
import { commandLabel } from './labels.ts';
import { listChapters, presetFor } from './presets.ts';
import {
  dequeue,
  dequeueLast,
  enqueue,
  enqueueFirst,
  openLevel,
  type PlaySession,
  runNext,
  stepSession,
} from './session.ts';

const STEP_MS = 160;
const board = document.querySelector('#board');
const poolHost = document.querySelector('#pool');
const queueHost = document.querySelector('#queue');
const statusHost = document.querySelector('#status');
const metaHost = document.querySelector('#meta');
const cratesHost = document.querySelector('#crates');
const chapterHost = document.querySelector('#chapter');
const seedHost = document.querySelector('#seed');
const runButton = document.querySelector('#run');

if (
  !(board instanceof HTMLElement) ||
  !(poolHost instanceof HTMLElement) ||
  !(queueHost instanceof HTMLElement) ||
  !(statusHost instanceof HTMLElement) ||
  !(metaHost instanceof HTMLElement) ||
  !(cratesHost instanceof HTMLElement) ||
  !(chapterHost instanceof HTMLSelectElement) ||
  !(seedHost instanceof HTMLInputElement) ||
  !(runButton instanceof HTMLButtonElement)
) {
  throw new Error('页面结构不完整');
}

const boardEl: HTMLElement = board;
const poolEl: HTMLElement = poolHost;
const queueEl: HTMLElement = queueHost;
const statusEl: HTMLElement = statusHost;
const metaEl: HTMLElement = metaHost;
const cratesEl: HTMLElement = cratesHost;
const chapterEl: HTMLSelectElement = chapterHost;
const seedEl: HTMLInputElement = seedHost;
const runEl: HTMLButtonElement = runButton;

let session: PlaySession = openLevel(loadLevel());
let token = 0;
let busy = false;

function loadLevel(): LevelConfig {
  const chapter = Number(chapterEl.value) || 1;
  const seed = Number(seedEl.value) || 1;
  return generateLevel(presetFor(chapter, seed));
}

function render(): void {
  renderBoard(boardEl, session.state);
  renderTokens(poolEl, session.pool, function onPool(index: number) {
    if (busy) return;
    session = enqueue(session, index);
    render();
  });
  renderTokens(queueEl, session.queue, function onQueue(index: number) {
    if (busy) return;
    session = dequeue(session, index);
    render();
  });
  const required = session.level.winCondition.requiredDestroyedCrates.length;
  const destroyed = session.state.destroyedCrateIds.filter((id) =>
    session.level.winCondition.requiredDestroyedCrates.includes(id),
  ).length;
  metaEl.textContent = `${session.level.id} · 难度 ${session.level.difficultyScore} · 主线 ${destroyed}/${required} · 奖励 ${session.state.bonusDestroyed}`;
  statusEl.textContent = session.message;
  statusEl.dataset.status = session.state.status;
  runEl.disabled = busy;
  renderCrates();
}

function renderTokens(
  host: HTMLElement,
  commands: CommandType[],
  onClick: (index: number) => void,
): void {
  host.replaceChildren();
  if (commands.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'empty';
    empty.textContent = '空';
    host.append(empty);
    return;
  }
  commands.forEach((command, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'token';
    button.textContent = commandLabel(command);
    button.addEventListener('click', () => onClick(index));
    host.append(button);
  });
}

function renderCrates(): void {
  cratesEl.replaceChildren();
  for (const crate of session.level.crates) {
    const gone = !session.state.crates.some((item) => item.id === crate.id);
    const item = document.createElement('li');
    if (gone) item.classList.add('gone');
    const drops = crate.drops.map(commandLabel).join(' ');
    item.textContent = `${crate.id} ${crate.type}${gone ? ' 已不在场' : ''} ${drops || '无掉落'}`;
    cratesEl.append(item);
  }
}

function replaceLevel(level: LevelConfig): void {
  token += 1;
  busy = false;
  session = openLevel(level);
  render();
}

async function playQueue(): Promise<void> {
  if (busy) return;
  const runId = token + 1;
  token = runId;
  busy = true;
  render();
  while (token === runId && session.queue.length > 0) {
    session = runNext(session);
    render();
    const status = session.state.status;
    if (
      status === 'PAUSED_FOR_INPUT' ||
      status === 'VICTORY' ||
      status.startsWith('FAILED')
    ) {
      break;
    }
    await delay(STEP_MS);
  }
  if (
    token === runId &&
    session.queue.length === 0 &&
    session.state.status === 'READY'
  ) {
    session = {
      ...session,
      message:
        session.pool.length > 0
          ? '队列走完了。库存里还有指令，排进去可以继续。'
          : '指令不够，这局走不通。可以重置或换一关。',
    };
  }
  if (token === runId) busy = false;
  render();
}

async function playReference(): Promise<void> {
  const runId = token + 1;
  token = runId;
  busy = true;
  session = openLevel(session.level);
  render();
  for (const command of session.level.referenceSolution.commandSegments.flat()) {
    if (token !== runId) return;
    session = stepSession(session, command);
    render();
    if (
      session.state.status === 'VICTORY' ||
      session.state.status.startsWith('FAILED')
    ) {
      break;
    }
    await delay(STEP_MS);
  }
  if (token === runId) busy = false;
  render();
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function bind(): void {
  for (const chapter of listChapters()) {
    const option = document.createElement('option');
    option.value = String(chapter.chapter);
    option.textContent = chapter.label;
    chapterEl.append(option);
  }
  document.querySelector('#new')?.addEventListener('click', () => {
    seedEl.value = String(Math.floor(Math.random() * 9000) + 1);
    replaceLevel(loadLevel());
  });
  document.querySelector('#reset')?.addEventListener('click', () => {
    replaceLevel(loadLevel());
  });
  document.querySelector('#solve')?.addEventListener('click', () => {
    void playReference();
  });
  chapterEl.addEventListener('change', () => replaceLevel(loadLevel()));
  seedEl.addEventListener('change', () => replaceLevel(loadLevel()));
  runEl.addEventListener('click', () => {
    void playQueue();
  });
  window.addEventListener('keydown', (event) => {
    if (busy) return;
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement
    )
      return;
    const keyMap: Record<string, CommandType | undefined> = {
      ArrowUp: 'UP',
      ArrowDown: 'DOWN',
      ArrowLeft: 'LEFT',
      ArrowRight: 'RIGHT',
    };
    const command = keyMap[event.key];
    if (command) {
      event.preventDefault();
      session = enqueueFirst(session, command);
      render();
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      session = dequeueLast(session);
      render();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      void playQueue();
    }
  });
}

bind();
render();
