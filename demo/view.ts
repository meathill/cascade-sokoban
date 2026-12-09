import type { CommandType, LevelConfig } from '../src/types/game.ts';
import type { CampaignLevel } from './campaign.ts';
import { commandLabel } from './labels.ts';
import type { Progress, ShopItemId, ShopOffer } from './progress.ts';
import { glyphDataUrl } from './stage3d/tokens.ts';

const COMMAND_ORDER: CommandType[] = [
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'WAIT',
  'DASH',
  'LOOP_2',
  'POWER',
];

/** 指令筹码：彩色圆片 + 白色图标，方向图标会跟着镜头转 */
function tokenNode(command: CommandType, className = 'token'): HTMLSpanElement {
  const node = document.createElement('span');
  node.className = className;
  node.dataset.command = command;
  node.title = commandLabel(command);
  const glyph = document.createElement('i');
  glyph.className = 'glyph';
  glyph.style.backgroundImage = `url(${glyphDataUrl(command)})`;
  node.append(glyph);
  return node;
}

export interface Stack {
  command: CommandType;
  count: number;
}

/** 库存按指令种类堆叠：取走一个不会让其它筹码挪位，连续点击不会点错 */
export function groupPool(pool: CommandType[]): Stack[] {
  const counts = new Map<CommandType, number>();
  for (const command of pool) {
    counts.set(command, (counts.get(command) ?? 0) + 1);
  }
  return COMMAND_ORDER.filter((command) => counts.has(command)).map(
    (command) => ({ command, count: counts.get(command) ?? 0 }),
  );
}

export function renderStacks(
  host: HTMLElement,
  pool: CommandType[],
  onPick: (command: CommandType, source: HTMLElement) => void,
): void {
  host.replaceChildren();
  const stacks = groupPool(pool);
  if (stacks.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'empty';
    empty.textContent = '空了，去商店补货';
    host.append(empty);
    return;
  }
  for (const stack of stacks) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'stack';
    button.dataset.command = stack.command;
    const token = tokenNode(stack.command);
    const count = document.createElement('b');
    count.className = 'count';
    count.textContent = `×${stack.count}`;
    button.append(token, count);
    button.addEventListener('click', () => onPick(stack.command, button));
    host.append(button);
  }
}

export function renderQueue(
  host: HTMLElement,
  queue: CommandType[],
  slotSize: number,
  onRemove: (index: number, source: HTMLElement) => void,
): void {
  host.replaceChildren();
  for (let index = 0; index < slotSize; index += 1) {
    const command = queue[index];
    if (!command) {
      const slot = document.createElement('span');
      slot.className = 'slot';
      host.append(slot);
      continue;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'token queue-token';
    button.dataset.command = command;
    button.title = commandLabel(command);
    const glyph = document.createElement('i');
    glyph.className = 'glyph';
    glyph.style.backgroundImage = `url(${glyphDataUrl(command)})`;
    button.append(glyph);
    button.addEventListener('click', () => onRemove(index, button));
    host.append(button);
  }
}

export function renderMap(
  host: HTMLElement,
  levels: CampaignLevel[],
  progress: Progress,
  onPick: (id: number) => void,
): void {
  host.replaceChildren();
  for (const level of levels) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'level-card';
    const locked = level.id > progress.unlocked;
    const stars = progress.stars[String(level.id)] ?? 0;
    if (locked) button.disabled = true;
    if (stars > 0) button.classList.add('cleared');
    const title = document.createElement('strong');
    title.textContent = `${level.id}. ${level.title}`;
    const facts = document.createElement('span');
    facts.textContent = `${level.profile.crateCount} 箱`;
    const badge = document.createElement('span');
    badge.className = 'level-stars';
    badge.textContent = locked
      ? '未解锁'
      : '★'.repeat(stars) + '☆'.repeat(3 - stars);
    button.append(title, facts, badge);
    button.addEventListener('click', () => onPick(level.id));
    host.append(button);
  }
}

export function renderShop(
  host: HTMLElement,
  offers: ShopOffer[],
  thumbnails: Record<ShopItemId, string>,
  points: number,
  onBuy: (id: ShopItemId) => void,
): void {
  host.replaceChildren();
  for (const offer of offers) {
    const card = document.createElement('article');
    card.className = 'shop-card';
    if (offer.soldOut) card.classList.add('sold');
    const image = document.createElement('img');
    image.src = thumbnails[offer.id];
    image.alt = offer.name;
    const name = document.createElement('strong');
    name.textContent = offer.name;
    const detail = document.createElement('p');
    detail.textContent = offer.detail;
    const foot = document.createElement('div');
    foot.className = 'shop-foot';
    const owned = document.createElement('span');
    owned.textContent = offer.ownedLabel;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn small buy';
    const short = offer.price - points;
    button.textContent = offer.soldOut
      ? '已满'
      : short > 0
        ? `差 ${short}`
        : `${offer.price} 积分`;
    button.disabled = offer.soldOut || short > 0;
    button.addEventListener('click', () => onBuy(offer.id));
    foot.append(owned, button);
    card.append(image, name, detail, foot);
    host.append(card);
  }
}

export function renderStars(host: HTMLElement, stars: number): void {
  host.replaceChildren();
  for (let index = 1; index <= 3; index += 1) {
    const star = document.createElement('span');
    star.className = index <= stars ? 'star on' : 'star';
    star.textContent = '★';
    star.style.animationDelay = `${(index - 1) * 0.16}s`;
    host.append(star);
  }
}

export function crateSummary(level: LevelConfig, destroyed: number): string {
  return `主线 ${destroyed}/${level.winCondition.requiredDestroyedCrates.length}`;
}
