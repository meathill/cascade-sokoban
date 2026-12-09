import type { LevelConfig } from '../types/game.ts';
import { LEVELS } from './levels.ts';
import { CHAR_TILES, type LevelEntry, type LevelVariant } from './types.ts';

export { CHAR_TILES, TILE_CHARS } from './types.ts';
export type { LevelEntry, LevelVariant };
export { LEVELS };

export const LEVEL_COUNT = LEVELS.length;

export function levelEntry(id: number): LevelEntry {
  const entry = LEVELS.find((item) => item.id === id);
  if (!entry) throw new Error(`没有第 ${id} 关`);
  return entry;
}

/** 进入关卡时随机抽一个变体 */
export function pickVariant(
  entry: LevelEntry,
  random: () => number = Math.random,
): LevelVariant {
  const index = Math.min(
    entry.variants.length - 1,
    Math.floor(random() * entry.variants.length),
  );
  return entry.variants[index] as LevelVariant;
}

export function toLevelConfig(
  entry: LevelEntry,
  variant: LevelVariant,
): LevelConfig {
  return {
    id: `level-${entry.id}`,
    chapter: 1,
    difficultyScore: 0,
    grid: {
      width: variant.tiles[0]?.length ?? 0,
      height: variant.tiles.length,
      tiles: variant.tiles.map((row) =>
        Array.from(row, (char) => CHAR_TILES[char] ?? 'WALL'),
      ),
    },
    playerStart: { ...variant.playerStart },
    initialCommands: [...variant.initialCommands],
    crates: variant.crates.map((crate) => ({
      ...crate,
      drops: [...crate.drops],
    })),
    mechanisms: variant.mechanisms.map((mechanism) => ({
      ...mechanism,
      trigger: { ...mechanism.trigger },
      actuator: { ...mechanism.actuator },
    })),
    stars: variant.stars.map((star) => ({ ...star })),
    winCondition: {
      requiredDestroyedCrates: variant.crates
        .filter((crate) => crate.type === 'RESOURCE')
        .map((crate) => crate.id),
      bonusCrateIds: variant.crates
        .filter((crate) => crate.type === 'BONUS')
        .map((crate) => crate.id),
    },
    referenceSolution: {
      totalSteps: variant.referenceSolution.totalSteps,
      commandSegments: variant.referenceSolution.commandSegments.map(
        (segment) => [...segment],
      ),
      bonusAchieved: variant.referenceSolution.bonusAchieved,
    },
  };
}
