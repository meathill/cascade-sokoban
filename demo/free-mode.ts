import {
  buildLevel,
  type DestroyMethod,
} from '../src/generator/level-builder.ts';
import { generateMap, MAP_SCRIPTS } from '../src/generator/map.ts';
import { createRandom } from '../src/generator/rng.ts';
import type { LevelConfig } from '../src/types/game.ts';

export interface FreeLevel {
  level: LevelConfig;
  title: string;
  attempts: number;
  ms: number;
}

const METHODS: DestroyMethod[] = [
  'PUSH',
  'ICE',
  'PIT',
  'GATE',
  'PISTON',
  'CRUSHER',
];

const SCRIPT_NAME: Record<string, string> = {
  hall: '大厅',
  ring: '回廊',
  isles: '群岛',
  rooms: '房间',
  canyon: '峡谷',
  ruins: '遗迹',
};

/**
 * 运行时现场生成一张图：随机脚本、随机尺寸和机关组合。
 * 每次尝试只要几毫秒，失败就换种子重来，所以整体在几十到一两百毫秒内完成。
 */
export function generateFreeLevel(seed: number = Date.now()): FreeLevel | null {
  const rng = createRandom(seed);
  const script = rng.pick(MAP_SCRIPTS);
  const size = rng.range(10, 15);
  const crates = rng.range(3, 7);
  const methods: DestroyMethod[] = [
    rng.pick(METHODS),
    rng.pick(METHODS),
    'PUSH',
  ];
  const stars = rng.range(2, 5);
  const started = performance.now();

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const attemptSeed = seed + attempt * 31;
    const map = generateMap({
      script,
      width: size,
      height: size,
      openness: 0.55,
      seed: attemptSeed,
      terrain: {
        sand: rng.chance(0.4) ? 0.08 : 0,
        ice: rng.chance(0.4) ? 0.08 : 0,
      },
    });
    const built = buildLevel(
      map,
      {
        crates,
        bonusCrates: rng.chance(0.3) ? 1 : 0,
        methods,
        stars,
        starStyle: 'mixed',
        redundancy: 2,
        openingSteps: 5,
        maxSegment: 6,
        extraStones: 1,
      },
      attemptSeed,
    );
    if (!built) continue;
    return {
      level: built.level,
      title: `${SCRIPT_NAME[script] ?? script} ${size}×${size} · ${crates} 箱`,
      attempts: attempt + 1,
      ms: performance.now() - started,
    };
  }
  return null;
}
