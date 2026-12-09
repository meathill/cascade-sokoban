import { describe, expect, it } from 'vitest';
import { CAMPAIGN, defaultSeed } from '../../demo/campaign.ts';
import {
  buy,
  createProgress,
  parScore,
  pointsFor,
  rateRun,
  recordStars,
  scoreRun,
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

  it('长组合拆掉更多箱子时得分更高', () => {
    expect(scoreRun(2, 1)).toBe(20);
    expect(scoreRun(12, 3)).toBe(360);
    expect(scoreRun(0, 2)).toBe(0);
    expect(pointsFor(100, 1, false)).toBe(150);
    expect(pointsFor(100, 0, true)).toBe(40);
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

  it('追平参考解拿三星，星级只记录最好成绩', () => {
    const level = makeLevel({
      tiles: [row(3)],
      player: { x: 0, y: 0 },
    });
    level.referenceSolution.totalSteps = 11;
    expect(parScore(level)).toBe(110);
    expect(rateRun(level, 110)).toBe(3);
    expect(rateRun(level, 66)).toBe(2);
    expect(rateRun(level, 40)).toBe(1);

    const once = recordStars(createProgress(), 1, 2);
    expect(recordStars(once, 1, 1).stars['1']).toBe(2);
    expect(recordStars(once, 1, 3).stars['1']).toBe(3);
  });

  it('二十关都能生成出有解的地图', () => {
    for (const spec of CAMPAIGN) {
      const level = generateLevel({
        ...spec.profile,
        seed: defaultSeed(spec.id),
      });
      expect(level.winCondition.requiredDestroyedCrates.length).toBe(
        spec.profile.crateCount,
      );
      expect(
        level.referenceSolution.commandSegments.flat().length,
      ).toBeGreaterThan(0);
    }
  });
});
