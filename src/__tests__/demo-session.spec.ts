import { describe, expect, it } from 'vitest';
import { presetFor } from '../../demo/presets.ts';
import { enqueue, openLevel, runNext } from '../../demo/session.ts';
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

  it('六个章节预设都能生成', () => {
    for (let chapter = 1; chapter <= 6; chapter += 1) {
      const level = generateLevel(presetFor(chapter, 3));
      expect(level.chapter).toBe(chapter);
      expect(level.winCondition.requiredDestroyedCrates.length).toBeGreaterThan(
        1,
      );
    }
  });
});
