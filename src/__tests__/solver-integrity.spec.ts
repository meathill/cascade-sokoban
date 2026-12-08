import { describe, expect, it } from 'vitest';
import { hasCrateFreeVictory, replayStillWins } from '../engine/solver.ts';
import { generateLevel } from '../generator/index.ts';

describe('防死锁与防逃课', () => {
  it('删掉必经机关或抽走一条初始指令后，参考解不能被判胜利', () => {
    for (let index = 0; index < 30; index += 1) {
      const level = generateLevel({
        crateCount: 3,
        bonusCrateCount: 0,
        maxChainConcurrency: 1,
        enabledMechanics: ['GATE', 'PISTON'],
        maxMechanismDepth: 1,
        commandRedundancy: 0,
        seed: 800 + index,
      });
      expect(level.mechanisms.length).toBeGreaterThan(0);
      const broken = structuredClone(level);
      if (index % 2 === 0) {
        broken.mechanisms.splice(index % broken.mechanisms.length, 1);
      } else {
        broken.initialCommands = broken.initialCommands.slice(0, -1);
      }
      expect(
        replayStillWins(broken, level.referenceSolution.commandSegments),
      ).toBe(false);
    }
  });

  it('早期关卡不存在无视箱子直接走通的退化解', () => {
    for (let index = 0; index < 20; index += 1) {
      const level = generateLevel({
        crateCount: 2 + (index % 4),
        bonusCrateCount: 0,
        maxChainConcurrency: 1,
        enabledMechanics: index % 2 === 0 ? [] : ['PIT'],
        maxMechanismDepth: 0,
        commandRedundancy: 1,
        chapter: 1 + (index % 4),
        seed: 900 + index,
      });
      expect(level.chapter).toBeGreaterThanOrEqual(1);
      expect(level.chapter).toBeLessThanOrEqual(4);
      expect(
        level.crates.filter((crate) => crate.type === 'RESOURCE').length,
      ).toBeLessThanOrEqual(5);
      expect(hasCrateFreeVictory(level)).toBe(false);
    }
  });
});
