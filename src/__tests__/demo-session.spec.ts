import { describe, expect, it } from 'vitest';
import {
  buy,
  chainPoints,
  clearPoints,
  createProgress,
  pointsFor,
  rateRun,
  recordStars,
  slotFor,
  starPoints,
  triggerPoints,
} from '../../demo/progress.ts';
import { enqueue, openLevel, runNext } from '../../demo/session.ts';
import { groupPool } from '../../demo/view.ts';
import { generateLevel } from '../generator/index.ts';
import { makeLevel, resource, row } from './level-fixture.ts';

describe('可玩 demo 的指令编排', () => {
  it('从库存排进队列并在碎箱后收回新指令', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0, ['UP'])],
      initialCommands: ['RIGHT'],
      required: ['box'],
    });
    const queued = enqueue(openLevel(level), 0);
    expect(queued.pool).toEqual([]);
    expect(queued.queue).toEqual(['RIGHT']);
    const played = runNext(queued);
    expect(played.state.status).toBe('VICTORY');
    expect(played.queue).toEqual([]);
    expect(played.pool).toEqual(['UP']);
  });

  it('每一步都带回事件，供 3D 表现层播放动画', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0, ['UP'])],
      initialCommands: ['RIGHT'],
      required: ['box'],
    });
    const played = runNext(enqueue(openLevel(level), 0));
    expect(played.lastEvents).toEqual([
      {
        type: 'CRATE_DESTROYED',
        crateId: 'box',
        reason: 'TARGET_CRUSH',
        drops: ['UP'],
      },
      { type: 'VICTORY', bonusDestroyed: 0 },
    ]);
  });

  it('编程槽满了就不能再排', () => {
    const level = makeLevel({
      tiles: [row(3)],
      player: { x: 0, y: 0 },
      initialCommands: ['RIGHT', 'LEFT'],
    });
    const once = enqueue(
      openLevel(level, { slotSize: 1, extraCommands: [] }),
      0,
    );
    const twice = enqueue(once, 0);
    expect(twice.queue).toEqual(['RIGHT']);
    expect(twice.pool).toEqual(['LEFT']);
  });

  it('积分按通关固定分加收集奖励，重玩只拿三成', () => {
    expect(clearPoints(1)).toBe(25);
    expect(clearPoints(30)).toBe(170);
    expect(starPoints(3)).toBe(45);
    expect(pointsFor(100, 1, false)).toBe(150);
    expect(pointsFor(100, 0, true)).toBe(40);
  });

  it('编程槽按章节循序渐进，买来的槽位在哪一关都算数', () => {
    expect(slotFor(1, 4)).toBe(4);
    expect(slotFor(8, 4)).toBe(6);
    expect(slotFor(15, 4)).toBe(8);
    expect(slotFor(25, 4)).toBe(10);
    expect(slotFor(1, 12)).toBe(12);
    expect(slotFor(25, 16)).toBe(16);
  });

  it('长队列只给很少的积分，机关连锁才是大头', () => {
    expect(chainPoints(4)).toBe(0);
    expect(chainPoints(5)).toBe(1);
    expect(chainPoints(12)).toBe(1);
    expect(triggerPoints(1)).toBe(10);
    expect(triggerPoints(3)).toBe(30);
    // 排满 12 条队列也就 8 分，赶不上一次机关连锁
    const queueTotal = Array.from({ length: 12 }, (_, index) =>
      chainPoints(index + 1),
    ).reduce((sum, value) => sum + value, 0);
    expect(queueTotal).toBe(8);
    expect(queueTotal).toBeLessThan(triggerPoints(1));
  });

  it('星级看星星收集，星级只记录最好成绩', () => {
    const level = makeLevel({
      tiles: [row(3)],
      player: { x: 0, y: 0 },
      stars: [
        { id: 'a', x: 0, y: 0 },
        { id: 'b', x: 1, y: 0 },
        { id: 'c', x: 2, y: 0 },
      ],
    });
    expect(rateRun(level, 3)).toBe(3);
    expect(rateRun(level, 2)).toBe(2);
    expect(rateRun(level, 1)).toBe(1);

    const once = recordStars(createProgress(), 1, 2);
    expect(recordStars(once, 1, 1).stars['1']).toBe(2);
    expect(recordStars(once, 1, 3).stars['1']).toBe(3);
  });

  it('积分不够时不能购买方向', () => {
    const broke = buy(createProgress(), 'right');
    expect(broke.error).toBe('积分不够');
    const bought = buy({ ...createProgress(), points: 40 }, 'right');
    expect(bought.error).toBeUndefined();
    expect(bought.progress.points).toBe(0);
    expect(bought.progress.extraCommands).toEqual(['RIGHT']);
  });

  it('库存按种类堆叠，取走一个不会让别的筹码挪位', () => {
    expect(groupPool(['RIGHT', 'UP', 'RIGHT', 'WAIT'])).toEqual([
      { command: 'UP', count: 1 },
      { command: 'RIGHT', count: 2 },
      { command: 'WAIT', count: 1 },
    ]);
    expect(groupPool([])).toEqual([]);
  });

  it('旧生成器仍然可用，给自由模式兜底', () => {
    const level = generateLevel({
      chapter: 1,
      crateCount: 3,
      bonusCrateCount: 0,
      maxChainConcurrency: 1,
      enabledMechanics: [],
      maxMechanismDepth: 0,
      commandRedundancy: 2,
      seed: 20,
    });
    expect(level.winCondition.requiredDestroyedCrates).toHaveLength(3);
  });
});
