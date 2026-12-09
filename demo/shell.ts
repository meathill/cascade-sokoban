import type { Progress } from './progress.ts';

export type Screen = 'home' | 'map' | 'shop' | 'play';

function mustQuery(selector: string): HTMLElement {
  const node = document.querySelector(selector);
  if (!(node instanceof HTMLElement)) throw new Error(`缺少 ${selector}`);
  return node;
}

function mustButton(selector: string): HTMLButtonElement {
  const node = document.querySelector(selector);
  if (!(node instanceof HTMLButtonElement)) throw new Error(`缺少 ${selector}`);
  return node;
}

function mustInput(selector: string): HTMLInputElement {
  const node = document.querySelector(selector);
  if (!(node instanceof HTMLInputElement)) throw new Error(`缺少 ${selector}`);
  return node;
}

function mustSelect(selector: string): HTMLSelectElement {
  const node = document.querySelector(selector);
  if (!(node instanceof HTMLSelectElement)) throw new Error(`缺少 ${selector}`);
  return node;
}

/** 页面里所有会用到的节点 */
export const el = {
  stage: mustQuery('#stage3d'),
  home: mustQuery('#screen-home'),
  map: mustQuery('#screen-map'),
  shop: mustQuery('#screen-shop'),
  play: mustQuery('#screen-play'),
  bar: mustQuery('#bar'),
  barTitle: mustQuery('#bar-title'),
  mapHost: mustQuery('#map'),
  shopHost: mustQuery('#shop'),
  pool: mustQuery('#pool'),
  queue: mustQuery('#queue'),
  status: mustQuery('#status'),
  statusShop: mustButton('#status-shop'),
  progress: mustQuery('#progress'),
  needs: mustQuery('#needs'),
  combo: mustQuery('#combo'),
  cheat: mustQuery('#modal-cheat'),
  score: mustQuery('#score'),
  slot: mustQuery('#slot'),
  points: mustQuery('#points'),
  shopDot: mustQuery('#shop-dot'),
  run: mustButton('#run'),
  shopError: mustQuery('#shop-error'),
  result: mustQuery('#modal-result'),
  settings: mustQuery('#modal-settings'),
  continue: mustButton('#btn-continue'),
  start: mustButton('#btn-start'),
  sound: mustInput('#set-sound'),
  speed: mustSelect('#set-speed'),
};

export function query(selector: string): HTMLElement {
  return mustQuery(selector);
}

export function button(selector: string): HTMLButtonElement {
  return mustButton(selector);
}

export function showScreen(next: Screen, levelTitle: string): void {
  el.home.hidden = next !== 'home';
  el.map.hidden = next !== 'map';
  el.shop.hidden = next !== 'shop';
  el.play.hidden = next !== 'play';
  el.bar.hidden = next === 'home';
  el.barTitle.textContent =
    next === 'map' ? '选择关卡' : next === 'shop' ? '商店' : levelTitle;
}

export function paintHud(progress: Progress, canAfford: boolean): void {
  el.points.textContent = `${progress.points} 积分`;
  el.shopDot.hidden = !canAfford;
  const hasSave = progress.unlocked > 1;
  el.continue.hidden = !hasSave;
  el.continue.textContent = `继续游戏 · 第 ${Math.min(progress.unlocked, 20)} 关`;
  el.continue.classList.toggle('primary', hasSave);
  el.start.classList.toggle('primary', !hasSave);
}

export function syncSettings(progress: Progress): void {
  el.sound.checked = progress.sound;
  el.speed.value = progress.speed;
}
