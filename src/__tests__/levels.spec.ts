import { describe, expect, it } from 'vitest';
import { LEVELS, levelEntry, toLevelConfig } from '../data/index.ts';
import { replay } from '../engine/simulator.ts';
import { isPlayableTile } from '../generator/map.ts';

describe('关卡数据', () => {
  it('一共 30 关，每关 3 个变体', () => {
    expect(LEVELS).toHaveLength(30);
    for (const entry of LEVELS) {
      expect(entry.variants.length).toBe(3);
      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.blurb.length).toBeGreaterThan(0);
    }
  });

  it('前 20 关基础配置一定能通关', () => {
    for (const entry of LEVELS.filter((item) => !item.requiresShop)) {
      for (const variant of entry.variants) {
        const level = toLevelConfig(entry, variant);
        const result = replay(level, level.referenceSolution.commandSegments);
        expect(result.status, `第 ${entry.id} 关`).toBe('VICTORY');
        expect(variant.shopNeeds).toEqual([]);
      }
    }
  });

  it('后 10 关基础配置不通关，补齐商店指令后通关', () => {
    const shopLevels = LEVELS.filter((item) => item.requiresShop);
    expect(shopLevels).toHaveLength(10);
    for (const entry of shopLevels) {
      for (const variant of entry.variants) {
        expect(variant.shopNeeds.length).toBeGreaterThan(0);
        const level = toLevelConfig(entry, variant);
        expect(
          replay(level, level.referenceSolution.commandSegments).status,
          `第 ${entry.id} 关基础配置`,
        ).not.toBe('VICTORY');
        const boosted = structuredClone(level);
        boosted.initialCommands = [
          ...boosted.initialCommands,
          ...variant.shopNeeds,
        ];
        expect(
          replay(boosted, boosted.referenceSolution.commandSegments).status,
          `第 ${entry.id} 关补齐后`,
        ).toBe('VICTORY');
      }
    }
  });

  it('开局指令比参考解多几条，留出试错余地', () => {
    for (const entry of LEVELS.filter((item) => !item.requiresShop)) {
      const variant = entry.variants[0];
      if (!variant) continue;
      const first = variant.referenceSolution.commandSegments[0] ?? [];
      expect(
        variant.initialCommands.length,
        `第 ${entry.id} 关`,
      ).toBeGreaterThan(first.length);
    }
  });

  it('出生点上不摆箱子和终点', () => {
    for (const entry of LEVELS) {
      for (const variant of entry.variants) {
        const level = toLevelConfig(entry, variant);
        const { x, y } = level.playerStart;
        expect(
          level.crates.some((crate) => crate.x === x && crate.y === y),
          `第 ${entry.id} 关`,
        ).toBe(false);
        expect(level.grid.tiles[y]?.[x], `第 ${entry.id} 关`).not.toBe(
          'TARGET_CRUSH',
        );
      }
    }
  });

  it('每关都有星星，外框完整', () => {
    for (const entry of LEVELS) {
      for (const variant of entry.variants) {
        expect(variant.stars.length, `第 ${entry.id} 关`).toBeGreaterThan(0);
        const level = toLevelConfig(entry, variant);
        for (let x = 0; x < level.grid.width; x += 1) {
          expect(isPlayableTile(level.grid.tiles[0]?.[x])).toBe(false);
          const lastRow = level.grid.tiles[level.grid.height - 1];
          expect(isPlayableTile(lastRow?.[x])).toBe(false);
        }
      }
    }
  });

  it('levelEntry 找不到时抛错', () => {
    expect(() => levelEntry(31)).toThrow();
    expect(levelEntry(1).title).toBe('起步');
  });
});
