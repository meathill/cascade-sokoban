import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CAMPAIGN, type CampaignSpec } from '../src/data/campaign-design.ts';
import {
  CHAR_TILES,
  type LevelEntry,
  type LevelVariant,
  TILE_CHARS,
} from '../src/data/types.ts';
import { replay } from '../src/engine/simulator.ts';
import {
  buildLevel,
  type LevelDesign,
} from '../src/generator/level-builder.ts';
import { generateMap, MAP_SCRIPTS } from '../src/generator/map.ts';
import { createRandom } from '../src/generator/rng.ts';
import type { CommandType, LevelConfig } from '../src/types/game.ts';

/** 商店能买到的指令，扣掉落时只能扣这些 */
const PURCHASABLE: CommandType[] = [
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'WAIT',
  'DASH',
  'LOOP_2',
];

function toVariant(level: LevelConfig): LevelVariant {
  return {
    tiles: level.grid.tiles.map((row) =>
      row.map((tile) => TILE_CHARS[tile]).join(''),
    ),
    playerStart: { ...level.playerStart },
    crates: level.crates.map((crate) => ({
      ...crate,
      drops: [...crate.drops],
    })),
    mechanisms: level.mechanisms.map((mechanism) => ({
      ...mechanism,
      trigger: { ...mechanism.trigger },
      actuator: { ...mechanism.actuator },
    })),
    stars: (level.stars ?? []).map((star) => ({ ...star })),
    initialCommands: [...level.initialCommands],
    referenceSolution: {
      totalSteps: level.referenceSolution.totalSteps,
      commandSegments: level.referenceSolution.commandSegments.map(
        (segment) => [...segment],
      ),
      bonusAchieved: level.referenceSolution.bonusAchieved,
    },
    shopNeeds: [],
  };
}

function toLevelConfig(variant: LevelVariant, id: number): LevelConfig {
  return {
    id: `level-${id}`,
    chapter: 1,
    difficultyScore: 0,
    grid: {
      width: variant.tiles[0]?.length ?? 0,
      height: variant.tiles.length,
      tiles: variant.tiles.map((row) =>
        Array.from(row, (char) => CHAR_TILES[char] ?? 'WALL'),
      ),
    },
    playerStart: variant.playerStart,
    initialCommands: variant.initialCommands,
    crates: variant.crates,
    mechanisms: variant.mechanisms,
    stars: variant.stars,
    winCondition: {
      requiredDestroyedCrates: variant.crates
        .filter((crate) => crate.type === 'RESOURCE')
        .map((crate) => crate.id),
      bonusCrateIds: variant.crates
        .filter((crate) => crate.type === 'BONUS')
        .map((crate) => crate.id),
    },
    referenceSolution: variant.referenceSolution,
  };
}

/** 从掉落里扣掉几条指令，变成必须去商店补的缺口 */
function withhold(variant: LevelVariant, count: number): CommandType[] {
  const taken: CommandType[] = [];
  for (const crate of variant.crates) {
    while (taken.length < count) {
      const index = crate.drops.findIndex((drop) => PURCHASABLE.includes(drop));
      if (index < 0) break;
      const [drop] = crate.drops.splice(index, 1);
      if (drop) taken.push(drop);
    }
    if (taken.length >= count) break;
  }
  return taken;
}

function verify(variant: LevelVariant, spec: CampaignSpec): boolean {
  const level = toLevelConfig(variant, spec.id);
  const segments = level.referenceSolution.commandSegments;
  const base = replay(level, segments);
  if (!spec.requiresShop) return base.status === 'VICTORY';
  if (base.status === 'VICTORY') return false;
  if (variant.shopNeeds.length === 0) return false;
  const boosted = structuredClone(level);
  boosted.initialCommands = [...boosted.initialCommands, ...variant.shopNeeds];
  return replay(boosted, segments).status === 'VICTORY';
}

function buildVariant(
  spec: CampaignSpec,
  scriptIndex: number,
  seed: number,
): LevelVariant | null {
  const script = MAP_SCRIPTS[scriptIndex % MAP_SCRIPTS.length];
  const design: LevelDesign = {
    crates: spec.crates,
    bonusCrates: spec.bonusCrates,
    methods: spec.methods,
    stars: spec.stars,
    starStyle: spec.starStyle,
    redundancy: spec.redundancy,
    openingSteps: spec.openingSteps,
    maxSegment: spec.maxSegment,
    extraStones:
      spec.starStyle === 'stone' || spec.starStyle === 'mixed' ? 1 : 0,
  };
  for (let attempt = 0; attempt < 240; attempt += 1) {
    const map = generateMap({
      script,
      width: spec.size,
      height: spec.size,
      openness: spec.openness,
      seed: seed + attempt * 101,
      terrain: spec.terrain,
    });
    const built = buildLevel(map, design, seed + attempt * 101);
    if (!built) continue;
    const variant = toVariant(built.level);
    if (spec.requiresShop) {
      variant.shopNeeds = withhold(variant, spec.shopNeeds);
    }
    if (!verify(variant, spec)) continue;
    return variant;
  }
  return null;
}

function buildEntry(spec: CampaignSpec): LevelEntry {
  const rng = createRandom(spec.id * 977);
  const order = rng.shuffle(MAP_SCRIPTS.map((_, index) => index));
  const variants: LevelVariant[] = [];
  for (const scriptIndex of order) {
    if (variants.length >= spec.variants) break;
    const variant = buildVariant(
      spec,
      scriptIndex,
      spec.id * 1000 + scriptIndex,
    );
    if (variant) variants.push(variant);
  }
  if (variants.length < spec.variants) {
    throw new Error(
      `第 ${spec.id} 关只生成了 ${variants.length}/${spec.variants} 个变体`,
    );
  }
  return {
    id: spec.id,
    title: spec.title,
    blurb: spec.blurb,
    requiresShop: spec.requiresShop,
    variants,
  };
}

function format(value: unknown, depth = 0): string {
  const pad = ' '.repeat(depth * 2);
  const inner = ' '.repeat((depth + 1) * 2);
  if (Array.isArray(value)) {
    const flat = value.every(
      (item) => item === null || typeof item !== 'object',
    );
    if (flat)
      return `[${value.map((item) => JSON.stringify(item)).join(', ')}]`;
    const items = value.map((item) => `${inner}${format(item, depth + 1)}`);
    return `[\n${items.join(',\n')}\n${pad}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).map(
      ([key, item]) =>
        `${inner}${JSON.stringify(key)}: ${format(item, depth + 1)}`,
    );
    return `{\n${entries.join(',\n')}\n${pad}}`;
  }
  return JSON.stringify(value);
}

function serialize(entries: LevelEntry[]): string {
  return `// 由 scripts/build-levels.ts 生成，请勿手改\nimport type { LevelEntry } from './types.ts';\n\nexport const LEVELS: LevelEntry[] = ${format(entries)};\n`;
}

const entries = CAMPAIGN.map(buildEntry);
const output = fileURLToPath(new URL('../src/data/levels.ts', import.meta.url));
writeFileSync(output, serialize(entries), 'utf8');

const variantCount = entries.reduce(
  (sum, entry) => sum + entry.variants.length,
  0,
);
console.log(
  `已生成 ${entries.length} 关，共 ${variantCount} 个变体 -> ${output}`,
);
for (const entry of entries) {
  const scripts = entry.variants
    .map(
      (variant) => `${variant.tiles.length}x${variant.tiles[0]?.length ?? 0}`,
    )
    .join(' ');
  console.log(
    `  第 ${String(entry.id).padStart(2)} 关 ${entry.title.padEnd(6)} ${scripts}${entry.requiresShop ? '  需要商店' : ''}`,
  );
}
