import { describe, expect, it } from 'vitest';
import { replay } from '../engine/simulator.ts';
import { buildLevel, type LevelDesign } from '../generator/level-builder.ts';
import { generateMap, MAP_SCRIPTS } from '../generator/map.ts';

function design(overrides: Partial<LevelDesign> = {}): LevelDesign {
  return {
    crates: 2,
    bonusCrates: 0,
    methods: ['PUSH'],
    stars: 2,
    starStyle: 'crate',
    redundancy: 1,
    openingSteps: 5,
    ...overrides,
  };
}

function build(seed: number, spec: Partial<LevelDesign> = {}, size = 12) {
  for (const script of MAP_SCRIPTS) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const map = generateMap({
        script,
        width: size,
        height: size,
        openness: 0.55,
        seed: seed + attempt,
      });
      const built = buildLevel(map, design(spec), seed * 13 + attempt);
      if (built) return built;
    }
  }
  return null;
}

describe('关卡摆放与求解', () => {
  it('摆出来的关卡参考解一定能通关', () => {
    const built = build(3);
    expect(built).not.toBeNull();
    if (!built) return;
    const { level } = built;
    expect(replay(level, level.referenceSolution.commandSegments).status).toBe(
      'VICTORY',
    );
    expect(level.winCondition.requiredDestroyedCrates).toHaveLength(2);
    expect(level.initialCommands.length).toBeGreaterThan(0);
  });

  it('抽掉一条初始指令就不能通关', () => {
    const built = build(5);
    expect(built).not.toBeNull();
    if (!built) return;
    const starved = structuredClone(built.level);
    starved.initialCommands = starved.initialCommands.slice(0, -1);
    expect(
      replay(starved, built.level.referenceSolution.commandSegments).status,
    ).not.toBe('VICTORY');
  });

  it('机关关卡也能摆出来并通关', () => {
    const built = build(9, {
      crates: 4,
      bonusCrates: 1,
      methods: ['PUSH', 'GATE', 'PISTON', 'CRUSHER'],
      stars: 3,
      starStyle: 'mixed',
    });
    expect(built).not.toBeNull();
    if (!built) return;
    expect(built.level.mechanisms.length).toBeGreaterThan(0);
    expect(
      replay(built.level, built.level.referenceSolution.commandSegments).status,
    ).toBe('VICTORY');
  });

  it('星星数量符合设计，藏在箱子里的会随箱子一起收集', () => {
    const built = build(11, { stars: 3, starStyle: 'crate' });
    expect(built).not.toBeNull();
    if (!built) return;
    const { level } = built;
    expect(level.stars).toHaveLength(3);
    for (const star of level.stars ?? []) {
      expect(star.crateId).toBeDefined();
    }
    const result = replay(level, level.referenceSolution.commandSegments);
    expect(result.state.collectedStarIds).toHaveLength(3);
  });

  it('同种子可复现', () => {
    const map = generateMap({
      script: 'hall',
      width: 12,
      height: 12,
      openness: 0.55,
      seed: 21,
    });
    const first = buildLevel(map, design(), 77);
    const again = buildLevel(map, design(), 77);
    expect(first?.plan).toEqual(again?.plan);
  });

  it('摆不下就返回 null，不抛错', () => {
    const map = generateMap({
      script: 'hall',
      width: 6,
      height: 6,
      openness: 0.7,
      seed: 4,
    });
    expect(buildLevel(map, design({ crates: 12, stars: 9 }), 5)).toBeNull();
  });
});
