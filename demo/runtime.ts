import type { CommandType } from '../src/types/game.ts';
import {
  listOffers,
  loadProgress,
  type Progress,
  saveProgress,
} from './progress.ts';
import type { PlaySession } from './session.ts';
import { el, paintHud, type Screen } from './shell.ts';
import { Stage } from './stage3d/stage.ts';
import { buildThumbnails } from './thumbs.ts';

export const stage = new Stage(el.stage);
export const thumbnails = buildThumbnails();

/** 全局唯一的可变游戏状态，UI 层和流程层都读写它 */
export const game = {
  progress: loadProgress(),
  session: null as PlaySession | null,
  levelId: 1,
  screen: 'home' as Screen,
  shopReturn: 'home' as Screen,
  attemptScore: 0,
  attemptBanked: false,
  undoSnapshot: null as PlaySession | null,
  undoScore: 0,
  appliedExtras: 0,
  /** 当前关卡需要从商店补的指令 */
  shopNeeds: [] as CommandType[],
  /** 自由模式：不计入进度和积分 */
  freeMode: false,
  freeTitle: '',
  token: 0,
  busy: false,
};

export function canAfford(progress: Progress = game.progress): boolean {
  return listOffers(progress).some(
    (offer) => !offer.soldOut && offer.price <= progress.points,
  );
}

export function persist(next: Progress): void {
  game.progress = next;
  saveProgress(next);
  paintHud(next, canAfford(next));
}
