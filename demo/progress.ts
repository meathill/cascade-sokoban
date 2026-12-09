import { LEVEL_COUNT } from '../src/data/index.ts';
import type { CommandType, LevelConfig } from '../src/types/game.ts';

export type Speed = 'slow' | 'normal' | 'fast';

export type ShopItemId =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'slot'
  | 'wait'
  | 'dash'
  | 'loop'
  | 'rope'
  | 'undo'
  | 'scout'
  | 'charm';

export interface Progress {
  points: number;
  slotSize: number;
  extraCommands: CommandType[];
  charmLevel: number;
  ropeCharges: number;
  undoCharges: number;
  scoutCharges: number;
  unlocked: number;
  cleared: number[];
  seeds: Record<string, number>;
  bestScore: Record<string, number>;
  stars: Record<string, number>;
  sound: boolean;
  speed: Speed;
}

export interface ShopOffer {
  id: ShopItemId;
  name: string;
  detail: string;
  price: number;
  ownedLabel: string;
  soldOut: boolean;
}

const STORAGE_KEY = 'cascade-sokoban-progress-v1';
const SLOT_MAX = 16;
const DIRECTION_LIMIT = 8;
const CHARM_MAX = 2;
const COMMAND_OF: Partial<Record<ShopItemId, CommandType>> = {
  up: 'UP',
  down: 'DOWN',
  left: 'LEFT',
  right: 'RIGHT',
  wait: 'WAIT',
  dash: 'DASH',
  loop: 'LOOP_2',
};

export function createProgress(): Progress {
  return {
    points: 0,
    slotSize: 4,
    extraCommands: [],
    charmLevel: 0,
    ropeCharges: 0,
    undoCharges: 3,
    scoutCharges: 0,
    unlocked: 1,
    cleared: [],
    seeds: {},
    bestScore: {},
    stars: {},
    sound: true,
    speed: 'normal',
  };
}

/**
 * 某一关实际能用几个编程槽。
 * 基线随章节逐步放宽，早期关卡有上限，买来的槽位要到后面的关卡才用得上。
 */
export function slotFor(levelId: number, owned: number): number {
  const baseline =
    levelId <= 5 ? 4 : levelId <= 10 ? 6 : levelId <= 20 ? 8 : 10;
  return Math.max(baseline, owned);
}

/** 通关固定分 */
export function clearPoints(levelId: number): number {
  return 20 + 5 * levelId;
}

export function starPoints(stars: number): number {
  return stars * 15;
}

export function bonusPoints(bonusCrates: number): number {
  return bonusCrates * 30;
}

/** 队列第 5 条起每次消费给 1 分，只是意思一下，奖励主要来自机关连锁 */
export function chainPoints(ordinal: number): number {
  return ordinal >= 5 ? 1 : 0;
}

/** 机关连续触发，第 n 次给 n × 10 */
export function triggerPoints(chain: number): number {
  return chain * 10;
}

/** 一到三星：通关一星，星星过半两星，全收集三星 */
export function rateRun(level: LevelConfig, collected: number): number {
  const total = (level.stars ?? []).length;
  if (total === 0 || collected >= total) return 3;
  return collected * 2 >= total ? 2 : 1;
}

export function recordStars(
  progress: Progress,
  levelId: number,
  stars: number,
): Progress {
  const key = String(levelId);
  const best = progress.stars[key] ?? 0;
  if (stars <= best) return progress;
  return { ...progress, stars: { ...progress.stars, [key]: stars } };
}

export function bankClear(
  progress: Progress,
  levelId: number,
  attemptScore: number,
): { progress: Progress; gained: number } {
  const already = progress.cleared.includes(levelId);
  const gained = pointsFor(attemptScore, progress.charmLevel, already);
  const key = String(levelId);
  const best = progress.bestScore[key] ?? 0;
  return {
    gained,
    progress: {
      ...progress,
      points: progress.points + gained,
      unlocked: Math.max(progress.unlocked, Math.min(LEVEL_COUNT, levelId + 1)),
      cleared: already ? progress.cleared : [...progress.cleared, levelId],
      bestScore: { ...progress.bestScore, [key]: Math.max(best, attemptScore) },
    },
  };
}

export function stepDelay(speed: Speed): number {
  if (speed === 'slow') return 380;
  if (speed === 'fast') return 130;
  return 240;
}

export function pointsFor(
  rawScore: number,
  charmLevel: number,
  alreadyCleared: boolean,
): number {
  const boosted = Math.round(rawScore * (1 + charmLevel * 0.5));
  return alreadyCleared ? Math.round(boosted * 0.4) : boosted;
}

export function loadProgress(): Progress {
  const storage = readStorage();
  if (!storage) return createProgress();
  try {
    const parsed = JSON.parse(
      storage.getItem(STORAGE_KEY) ?? '',
    ) as Partial<Progress>;
    return { ...createProgress(), ...parsed };
  } catch {
    return createProgress();
  }
}

export function saveProgress(progress: Progress): void {
  readStorage()?.setItem(STORAGE_KEY, JSON.stringify(progress));
}

export function listOffers(progress: Progress): ShopOffer[] {
  return [
    offerDirection(
      progress,
      'up',
      '向上',
      '多一条向上。用来在拿到掉落前多走一段。',
    ),
    offerDirection(progress, 'down', '向下', '多一条向下。'),
    offerDirection(progress, 'left', '向左', '多一条向左。'),
    offerDirection(progress, 'right', '向右', '多一条向右。直道关最常用。'),
    {
      id: 'slot',
      name: '编程槽 +2',
      detail: '队列上限加 2。槽越长，一次执行就能拆越多箱子，得分也越高。',
      price: slotPrice(progress.slotSize),
      ownedLabel: `${progress.slotSize}/${SLOT_MAX}`,
      soldOut: progress.slotSize >= SLOT_MAX,
    },
    offerDirection(
      progress,
      'wait',
      '等待',
      '原地等一步。活塞和连锁机关要卡节拍时用。',
      4,
      50,
    ),
    offerDirection(
      progress,
      'dash',
      '冲刺',
      '沿当前朝向一直冲，直到撞墙或推上一只箱子。',
      2,
      120,
    ),
    offerDirection(
      progress,
      'loop',
      '二重循环',
      '把后面两条指令再执行两遍。短槽也能跑出长组合。',
      2,
      150,
    ),
    {
      id: 'rope',
      name: '安全绳',
      detail: '掉进坑时，这次执行作废并回到执行前。适合坑多的关。',
      price: 80,
      ownedLabel: `${progress.ropeCharges} 次`,
      soldOut: false,
    },
    {
      id: 'undo',
      name: '悔棋',
      detail: '撤销上一次执行，进度和队列都回来。走错门或冰面时用。',
      price: 30,
      ownedLabel: `${progress.undoCharges} 次`,
      soldOut: false,
    },
    {
      id: 'scout',
      name: '路标 ×3',
      detail: '查看参考解的下一步。每次购买给 3 次。',
      price: 45,
      ownedLabel: `${progress.scoutCharges} 次`,
      soldOut: false,
    },
    {
      id: 'charm',
      name: '评分纹章',
      detail: '之后所有得分永久提高 50%，可叠两枚。',
      price: 200 + progress.charmLevel * 150,
      ownedLabel: `${progress.charmLevel}/${CHARM_MAX}`,
      soldOut: progress.charmLevel >= CHARM_MAX,
    },
  ];
}

export function buy(
  progress: Progress,
  itemId: ShopItemId,
): { progress: Progress; error?: string } {
  const offer = listOffers(progress).find((item) => item.id === itemId);
  if (!offer) return { progress, error: '没有这个道具' };
  if (offer.soldOut) return { progress, error: '已经买满了' };
  if (progress.points < offer.price) return { progress, error: '积分不够' };
  return {
    progress: applyPurchase(
      { ...progress, points: progress.points - offer.price },
      itemId,
    ),
  };
}

function applyPurchase(progress: Progress, itemId: ShopItemId): Progress {
  const command = COMMAND_OF[itemId];
  if (command)
    return { ...progress, extraCommands: [...progress.extraCommands, command] };
  if (itemId === 'slot')
    return { ...progress, slotSize: Math.min(SLOT_MAX, progress.slotSize + 2) };
  if (itemId === 'rope')
    return { ...progress, ropeCharges: progress.ropeCharges + 1 };
  if (itemId === 'undo')
    return { ...progress, undoCharges: progress.undoCharges + 1 };
  if (itemId === 'scout')
    return { ...progress, scoutCharges: progress.scoutCharges + 3 };
  return {
    ...progress,
    charmLevel: Math.min(CHARM_MAX, progress.charmLevel + 1),
  };
}

function offerDirection(
  progress: Progress,
  id: ShopItemId,
  name: string,
  detail: string,
  limit = DIRECTION_LIMIT,
  basePrice = 40,
): ShopOffer {
  const command = COMMAND_OF[id];
  const owned = command
    ? progress.extraCommands.filter((item) => item === command).length
    : 0;
  return {
    id,
    name,
    detail,
    price: basePrice + owned * 25,
    ownedLabel: `${owned}/${limit}`,
    soldOut: owned >= limit,
  };
}

function slotPrice(slotSize: number): number {
  return 60 + ((slotSize - 4) / 2) * 50;
}

function readStorage(): Storage | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage;
}
