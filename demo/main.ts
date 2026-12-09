import {
  LEVEL_COUNT,
  LEVELS,
  levelEntry,
  pickVariant,
  toLevelConfig,
} from '../src/data/index.ts';
import type { CommandType, LevelConfig } from '../src/types/game.ts';
import {
  clearResult,
  openResult,
  pickCommand,
  playQueue,
  playReference,
  removeCommand,
  renderPlay,
  showHint,
  undoRun,
} from './flow.ts';
import { generateFreeLevel } from './free-mode.ts';
import { commandName } from './labels.ts';
import {
  buy,
  listOffers,
  loadProgress,
  type ShopItemId,
  type Speed,
  slotFor,
} from './progress.ts';
import { game, persist, stage, thumbnails } from './runtime.ts';
import { openLevel } from './session.ts';
import { setSoundEnabled, sfx } from './sfx.ts';
import { button, el, type Screen, showScreen, syncSettings } from './shell.ts';
import { renderMap, renderShop } from './view.ts';

function show(next: Screen): void {
  game.screen = next;
  showScreen(
    next,
    game.freeMode
      ? `自由模式 · ${game.freeTitle}`
      : `第 ${game.levelId} 关 · ${levelEntry(game.levelId).title}`,
  );
  stage.setCover(next !== 'play');
  if (next === 'map') {
    renderMap(el.mapHost, LEVELS, game.progress, enterLevel);
  }
  if (next === 'shop') {
    renderShop(
      el.shopHost,
      listOffers(game.progress),
      thumbnails,
      game.progress.points,
      purchase,
    );
  }
  if (next === 'play') renderPlay();
  syncStageLayout();
}

function syncStageLayout(): void {
  if (game.screen !== 'play') {
    stage.setInsets(0, 0);
    return;
  }
  const top = el.bar.getBoundingClientRect().bottom;
  const bottom = document.querySelector('.play-bottom');
  const offset = bottom
    ? window.innerHeight - bottom.getBoundingClientRect().top
    : 0;
  stage.setInsets(Math.round(top), Math.round(Math.max(0, offset)));
}

/** 从固定数据里随机抽一个变体，交给引擎 */
function loadLevel(id: number): LevelConfig {
  const entry = levelEntry(id);
  const variant = pickVariant(entry);
  game.shopNeeds = [...variant.shopNeeds];
  return toLevelConfig(entry, variant);
}

function enterLevel(id: number): void {
  if (id > game.progress.unlocked) return;
  game.freeMode = false;
  game.token += 1;
  game.busy = false;
  game.levelId = id;
  game.attemptScore = 0;
  game.attemptBanked = false;
  game.undoSnapshot = null;
  game.chainScore = 0;
  game.triggerChain = 0;
  game.playback = null;
  const session = openLevel(loadLevel(id), {
    slotSize: slotFor(id, game.progress.slotSize),
    extraCommands: game.progress.extraCommands,
  });
  game.session = { ...session, message: levelEntry(id).blurb };
  game.appliedExtras = game.progress.extraCommands.length;
  clearResult();
  stage.loadLevel(game.session.level, game.session.state);
  show('play');
}

function startFreeMode(): void {
  const free = generateFreeLevel();
  if (!free) {
    el.settings.hidden = true;
    show('home');
    return;
  }
  game.token += 1;
  game.busy = false;
  game.freeMode = true;
  game.freeTitle = free.title;
  game.levelId = 0;
  game.attemptScore = 0;
  game.attemptBanked = false;
  game.undoSnapshot = null;
  game.chainScore = 0;
  game.triggerChain = 0;
  game.playback = null;
  game.shopNeeds = [];
  game.appliedExtras = game.progress.extraCommands.length;
  const session = openLevel(free.level, {
    slotSize: slotFor(15, game.progress.slotSize),
    extraCommands: game.progress.extraCommands,
  });
  game.session = {
    ...session,
    message: `自由模式，不计积分。生成用了 ${free.attempts} 次尝试、${Math.round(free.ms)} 毫秒。`,
  };
  clearResult();
  stage.loadLevel(free.level, game.session.state);
  show('play');
}

function purchase(itemId: ShopItemId): void {
  const result = buy(game.progress, itemId);
  if (result.error) {
    el.shopError.textContent = result.error;
    return;
  }
  el.shopError.textContent = '';
  sfx.buy();
  persist(result.progress);
  syncSessionLoadout();
  renderShop(
    el.shopHost,
    listOffers(game.progress),
    thumbnails,
    game.progress.points,
    purchase,
  );
}

/** 买来的指令和槽位立刻对当前这一关生效 */
function syncSessionLoadout(): void {
  const session = game.session;
  if (!session) return;
  const extras = game.progress.extraCommands;
  const fresh = extras.slice(game.appliedExtras);
  game.appliedExtras = extras.length;
  const slotSize = slotFor(game.levelId, game.progress.slotSize);
  if (fresh.length === 0 && session.slotSize === slotSize) return;
  game.session = {
    ...session,
    slotSize,
    pool: [...session.pool, ...fresh],
    message:
      fresh.length > 0
        ? `新指令进库存了：${fresh.map(commandName).join('、')}`
        : session.message,
  };
}

function openShop(): void {
  game.shopReturn = game.screen === 'shop' ? game.shopReturn : game.screen;
  show('shop');
}

function openSettings(): void {
  syncSettings(game.progress);
  el.settings.hidden = false;
}

function cheatValue(id: string, fallback: number): number {
  const node = document.querySelector(id);
  if (!(node instanceof HTMLInputElement || node instanceof HTMLSelectElement))
    return fallback;
  const value = Number.parseInt(node.value, 10);
  return Number.isFinite(value) ? value : fallback;
}

function openCheat(): void {
  const progress = game.progress;
  setCheat('#cheat-points', progress.points);
  setCheat('#cheat-slot', progress.slotSize);
  setCheat('#cheat-rope', progress.ropeCharges);
  setCheat('#cheat-undo', progress.undoCharges);
  setCheat('#cheat-scout', progress.scoutCharges);
  setCheat('#cheat-charm', progress.charmLevel);
  setCheat('#cheat-unlock', progress.unlocked);
  el.settings.hidden = true;
  el.cheat.hidden = false;
}

function setCheat(id: string, value: number): void {
  const node = document.querySelector(id);
  if (node instanceof HTMLInputElement || node instanceof HTMLSelectElement)
    node.value = String(value);
}

function applyCheat(): void {
  const progress = game.progress;
  persist({
    ...progress,
    points: Math.max(0, cheatValue('#cheat-points', progress.points)),
    slotSize: Math.min(
      16,
      Math.max(4, cheatValue('#cheat-slot', progress.slotSize)),
    ),
    ropeCharges: Math.max(0, cheatValue('#cheat-rope', progress.ropeCharges)),
    undoCharges: Math.max(0, cheatValue('#cheat-undo', progress.undoCharges)),
    scoutCharges: Math.max(
      0,
      cheatValue('#cheat-scout', progress.scoutCharges),
    ),
    charmLevel: Math.min(
      2,
      Math.max(0, cheatValue('#cheat-charm', progress.charmLevel)),
    ),
    unlocked: Math.min(
      LEVEL_COUNT,
      Math.max(1, cheatValue('#cheat-unlock', progress.unlocked)),
    ),
  });
  syncSessionLoadout();
  el.cheat.hidden = true;
  if (game.screen === 'play') renderPlay();
  show(game.screen);
}

/** 一套指令包：四个方向各两条，再加等待、冲刺和循环 */
function grantPack(): void {
  const pack: CommandType[] = [
    'UP',
    'UP',
    'DOWN',
    'DOWN',
    'LEFT',
    'LEFT',
    'RIGHT',
    'RIGHT',
    'WAIT',
    'DASH',
    'LOOP_2',
  ];
  persist({
    ...game.progress,
    extraCommands: [...game.progress.extraCommands, ...pack],
  });
  syncSessionLoadout();
  if (game.screen === 'play') renderPlay();
}

function wipeSave(): void {
  localStorage.removeItem('cascade-sokoban-progress-v1');
  persist(loadProgress());
  setSoundEnabled(game.progress.sound);
  el.cheat.hidden = true;
  el.settings.hidden = true;
  game.session = null;
  enterLevel(1);
  show('home');
}

function goBack(): void {
  if (game.screen === 'play') {
    show('map');
    return;
  }
  if (game.screen === 'shop') {
    show(game.shopReturn);
    // 从商店回到已通关的关卡时，把结算卡重新打开，否则没有入口去下一关
    if (game.shopReturn === 'play') openResult();
    return;
  }
  show('home');
}

function bindBackdrop(modal: HTMLElement, close: () => void): void {
  modal.addEventListener('click', (event) => {
    if (event.target === modal) close();
  });
}

function bind(): void {
  const on = (selector: string, handler: () => void): void => {
    button(selector).addEventListener('click', () => {
      sfx.click();
      handler();
    });
  };
  on('#btn-start', () => show('map'));
  on('#btn-continue', () =>
    enterLevel(Math.min(game.progress.unlocked, LEVEL_COUNT)),
  );
  on('#btn-free', startFreeMode);
  on('#btn-home-shop', openShop);
  on('#btn-settings', openSettings);
  on('#nav-shop', openShop);
  on('#nav-settings', openSettings);
  on('#back', goBack);
  on('#reset', () => enterLevel(game.levelId));
  on('#undo', undoRun);
  on('#hint', showHint);
  on('#solve', () => void playReference());
  on('#run', () => void playQueue());
  on('#status-shop', openShop);
  on('#next', () => enterLevel(game.levelId + 1));
  on('#result-shop', () => {
    el.result.hidden = true;
    openShop();
  });
  on('#result-retry', () => {
    if (game.freeMode) startFreeMode();
    else enterLevel(game.levelId);
  });
  on('#settings-close', () => {
    el.settings.hidden = true;
  });
  on('#settings-x', () => {
    el.settings.hidden = true;
  });
  on('#cheat-x', () => {
    el.cheat.hidden = true;
  });
  // 点卡片以外的空白处也能关掉，符合常见习惯
  bindBackdrop(el.settings, () => {
    el.settings.hidden = true;
  });
  bindBackdrop(el.cheat, () => {
    el.cheat.hidden = true;
  });
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    el.settings.hidden = true;
    el.cheat.hidden = true;
  });
  on('#wipe', () => {
    if (!window.confirm('清空积分、道具和通关记录？')) return;
    wipeSave();
  });
  on('#open-cheat', openCheat);
  on('#cheat-apply', applyCheat);
  on('#cheat-pack', grantPack);
  on('#cheat-clear', () => {
    if (!window.confirm('清空积分、道具和通关记录？')) return;
    wipeSave();
  });
  on('#cheat-close', () => {
    el.cheat.hidden = true;
  });

  el.sound.addEventListener('change', () => {
    persist({ ...game.progress, sound: el.sound.checked });
    setSoundEnabled(game.progress.sound);
  });
  el.speed.addEventListener('change', () => {
    persist({ ...game.progress, speed: el.speed.value as Speed });
  });
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', syncStageLayout);
}

function onKey(event: KeyboardEvent): void {
  const session = game.session;
  if (game.busy || game.screen !== 'play' || !session) return;
  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement)
    return;
  const keyMap: Record<string, 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> = {
    ArrowUp: 'UP',
    ArrowDown: 'DOWN',
    ArrowLeft: 'LEFT',
    ArrowRight: 'RIGHT',
  };
  const command = keyMap[event.key];
  if (command) {
    event.preventDefault();
    const stack = el.pool.querySelector<HTMLElement>(
      `.stack[data-command="${command}"]`,
    );
    if (stack) pickCommand(command, stack);
    return;
  }
  if (event.key === 'Backspace') {
    event.preventDefault();
    const index = session.queue.length - 1;
    const source = el.queue.children[index];
    if (index >= 0 && source instanceof HTMLElement)
      removeCommand(index, source);
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    void playQueue();
  }
}

const DIRECTIONS = ['UP', 'DOWN', 'LEFT', 'RIGHT'] as const;
/** 图标贴图本身朝向的网格方向（度），CSS 只需要补上屏幕方向与它的差 */
const GLYPH_ANGLE: Record<(typeof DIRECTIONS)[number], number> = {
  UP: 0,
  RIGHT: 90,
  DOWN: 180,
  LEFT: -90,
};
stage.onViewChange(() => {
  const root = document.documentElement;
  for (const direction of DIRECTIONS) {
    const extra = stage.directionAngle(direction) - GLYPH_ANGLE[direction];
    root.style.setProperty(`--rot-${direction}`, `${extra.toFixed(1)}deg`);
  }
});

setSoundEnabled(game.progress.sound);
bind();
enterLevel(Math.min(game.progress.unlocked, LEVEL_COUNT));
show('home');
