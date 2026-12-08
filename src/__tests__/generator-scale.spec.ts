import { describe, expect, it } from 'vitest';
import { replay } from '../engine/simulator.ts';
import { generateLevel } from '../generator/index.ts';
import type {
  GenerationProfile,
  LevelConfig,
  TileType,
} from '../types/game.ts';

function hasTile(level: LevelConfig, tile: TileType): boolean {
  return level.grid.tiles.some((row) => row.includes(tile));
}

function assertLayout(level: LevelConfig): void {
  const occupied = new Set<string>();
  for (const crate of level.crates) {
    expect(crate.x).toBeGreaterThanOrEqual(0);
    expect(crate.y).toBeGreaterThanOrEqual(0);
    expect(crate.x).toBeLessThan(level.grid.width);
    expect(crate.y).toBeLessThan(level.grid.height);
    const key = `${crate.x},${crate.y}`;
    expect(occupied.has(key)).toBe(false);
    occupied.add(key);
    const tile = level.grid.tiles[crate.y][crate.x];
    expect(tile).not.toBe('WALL');
    expect(tile).not.toBe('VOID');
  }
  expect(occupied.has(`${level.playerStart.x},${level.playerStart.y}`)).toBe(
    false,
  );
  for (const mechanism of level.mechanisms) {
    expect(mechanism.trigger.x).toBeGreaterThanOrEqual(0);
    expect(mechanism.trigger.y).toBeGreaterThanOrEqual(0);
    expect(mechanism.trigger.x).toBeLessThan(level.grid.width);
    expect(mechanism.actuator.y).toBeLessThan(level.grid.height);
  }
}

function assertReference(level: LevelConfig, bonusToo: boolean): void {
  const result = replay(level, level.referenceSolution.commandSegments);
  expect(result.status).toBe('VICTORY');
  for (const id of level.winCondition.requiredDestroyedCrates) {
    expect(result.state.destroyedCrateIds).toContain(id);
  }
  if (!bonusToo) return;
  for (const id of level.winCondition.bonusCrateIds) {
    expect(result.state.destroyedCrateIds).toContain(id);
  }
}

const smallProfile = (seed: number): GenerationProfile => ({
  crateCount: 3,
  bonusCrateCount: 0,
  maxChainConcurrency: 1,
  enabledMechanics: [],
  maxMechanismDepth: 0,
  commandRedundancy: 2,
  seed,
});

describe('任意规模生成压力', () => {
  it('连续生成 50 张 3 箱地图，全部成功且平均耗时低于 50ms', () => {
    const started = performance.now();
    const levels = Array.from({ length: 50 }, (_, index) =>
      generateLevel(smallProfile(index + 1)),
    );
    const average = (performance.now() - started) / levels.length;
    expect(average).toBeLessThan(50);
    for (const level of levels) {
      expect(
        level.crates.filter((crate) => crate.type === 'RESOURCE'),
      ).toHaveLength(3);
      expect(level.initialCommands.length).toBeGreaterThanOrEqual(2);
      expect(level.initialCommands.length).toBeLessThanOrEqual(4);
      assertReference(level, false);
    }
  });

  it('50 张中等地图都含坑、门和活塞，并且重放胜利', () => {
    for (let index = 0; index < 50; index += 1) {
      const level = generateLevel({
        crateCount: 6,
        bonusCrateCount: 1,
        maxChainConcurrency: 2,
        enabledMechanics: ['PIT', 'GATE', 'PISTON'],
        maxMechanismDepth: 1,
        commandRedundancy: 1,
        seed: 200 + index,
      });
      expect(hasTile(level, 'PIT')).toBe(true);
      expect(
        level.mechanisms.some(
          (mechanism) => mechanism.actuator.type === 'GATE',
        ),
      ).toBe(true);
      expect(
        level.mechanisms.some(
          (mechanism) => mechanism.actuator.type === 'PISTON',
        ),
      ).toBe(true);
      assertReference(level, true);
    }
  });

  it('20 张 10 到 12 箱地图无重叠，主线和支线都能按参考解摧毁', () => {
    for (let index = 0; index < 20; index += 1) {
      const level = generateLevel({
        crateCount: 10 + (index % 3),
        bonusCrateCount: 2,
        maxChainConcurrency: 3,
        enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON', 'REMOTE_CRUSHER'],
        maxMechanismDepth: 3,
        commandRedundancy: 0,
        seed: 500 + index,
      });
      assertLayout(level);
      expect(hasTile(level, 'PIT')).toBe(true);
      expect(hasTile(level, 'ICE')).toBe(true);
      expect(
        level.mechanisms.some(
          (mechanism) => mechanism.actuator.type === 'GATE',
        ),
      ).toBe(true);
      expect(
        level.mechanisms.some(
          (mechanism) => mechanism.actuator.type === 'PISTON',
        ),
      ).toBe(true);
      expect(
        level.mechanisms.some(
          (mechanism) => mechanism.actuator.type === 'REMOTE_CRUSHER',
        ),
      ).toBe(true);
      expect(level.winCondition.bonusCrateIds).toHaveLength(2);
      assertReference(level, true);
    }
  });
});
