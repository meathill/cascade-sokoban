import { pathToFileURL } from 'node:url';
import { createInitialState, step } from './engine/simulator.ts';
import { generateLevel } from './generator/index.ts';
import type {
  CommandType,
  GameState,
  GenerationProfile,
  LevelConfig,
  TileType,
} from './types/game.ts';

interface CliArgs {
  crates: number;
  chapter: number;
  seed: number;
  bonus: number;
  animate: boolean;
}

const TILE_GLYPH: Record<TileType, string> = {
  WALL: '#',
  FLOOR: '.',
  PIT: '^',
  FILLED_PIT: 'o',
  ICE: '~',
  TARGET_CRUSH: 'X',
  VOID: ' ',
  WATER: '~',
  SAND: ':',
};

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    crates: 3,
    chapter: 1,
    seed: 1,
    bonus: 0,
    animate: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === '--animate') {
      args.animate = true;
      continue;
    }
    const value = Number(argv[index + 1]);
    if (token === '--crates') args.crates = value;
    else if (token === '--chapter') args.chapter = value;
    else if (token === '--seed') args.seed = value;
    else if (token === '--bonus') args.bonus = value;
    else continue;
    index += 1;
  }
  return args;
}

function profileFor(args: CliArgs): GenerationProfile {
  const shared = {
    crateCount: args.crates,
    bonusCrateCount: args.bonus,
    seed: args.seed,
    chapter: args.chapter,
  };
  if (args.chapter <= 1) {
    return {
      ...shared,
      maxChainConcurrency: 1,
      enabledMechanics: [],
      maxMechanismDepth: 0,
      commandRedundancy: 2,
    };
  }
  if (args.chapter === 2) {
    return {
      ...shared,
      maxChainConcurrency: 1,
      enabledMechanics: ['PIT'],
      maxMechanismDepth: 0,
      commandRedundancy: 2,
    };
  }
  if (args.chapter === 3) {
    return {
      ...shared,
      maxChainConcurrency: 1,
      enabledMechanics: ['PIT', 'GATE'],
      maxMechanismDepth: 1,
      commandRedundancy: 1,
    };
  }
  if (args.chapter === 4) {
    return {
      ...shared,
      maxChainConcurrency: 2,
      enabledMechanics: ['PIT', 'GATE', 'PISTON'],
      maxMechanismDepth: 1,
      commandRedundancy: 1,
    };
  }
  if (args.chapter === 5) {
    return {
      ...shared,
      maxChainConcurrency: 2,
      enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON'],
      maxMechanismDepth: 2,
      commandRedundancy: 1,
    };
  }
  return {
    ...shared,
    maxChainConcurrency: 3,
    enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON', 'REMOTE_CRUSHER'],
    maxMechanismDepth: 3,
    commandRedundancy: 0,
  };
}

export function renderState(state: GameState): string {
  return state.grid
    .map((row, y) =>
      row
        .map((tile, x) => {
          if (state.player.x === x && state.player.y === y) return '@';
          const crate = state.crates.find(
            (item) => item.x === x && item.y === y,
          );
          if (crate?.type === 'RESOURCE') return 'R';
          if (crate?.type === 'STONE') return 'S';
          if (crate?.type === 'BONUS') return 'B';
          return TILE_GLYPH[tile];
        })
        .join(''),
    )
    .join('\n');
}

function printLevel(level: LevelConfig): void {
  console.log(
    `${level.id}  章节 ${level.chapter}  难度 ${level.difficultyScore}`,
  );
  console.log(
    '图例  #墙  .地板  ^坑  o已填坑  ~冰  X碎箱点  @玩家  R资源箱  S石箱  B支线箱',
  );
  console.log(renderState(createInitialState(level)));
  console.log('');
  console.log('机关');
  if (level.mechanisms.length === 0) console.log('（无）');
  for (const mechanism of level.mechanisms) {
    const trigger = mechanism.trigger;
    const actuator = mechanism.actuator;
    const direction = actuator.pushDirection
      ? ` 推向 ${actuator.pushDirection}`
      : '';
    console.log(
      `${mechanism.id}  ${trigger.type} (${trigger.x},${trigger.y}) -> ${actuator.type} (${actuator.x},${actuator.y})${direction}`,
    );
  }
  console.log('');
  console.log('箱子掉落');
  for (const crate of level.crates) {
    const drops = crate.drops.length > 0 ? crate.drops.join(' ') : '（无）';
    console.log(
      `${crate.id}  ${crate.type}  (${crate.x},${crate.y})  ${drops}`,
    );
  }
}

async function play(level: LevelConfig, animate: boolean): Promise<void> {
  console.log('');
  console.log('参考解回放');
  let state = createInitialState(level);
  const commands = level.referenceSolution.commandSegments.flat();
  console.log(`--- 初始 ---`);
  console.log(renderState(state));
  for (let index = 0; index < commands.length; index += 1) {
    const command: CommandType = commands[index];
    const result = step(state, command);
    state = result.state;
    console.log('');
    console.log(`--- 步 ${index + 1} ${command}  ${state.status} ---`);
    console.log(renderState(state));
    if (animate) await new Promise((resolve) => setTimeout(resolve, 80));
    if (state.status === 'VICTORY' || state.status.startsWith('FAILED')) break;
  }
  console.log('');
  console.log(
    `结果 ${state.status}  已摧毁 ${state.destroyedCrateIds.join(', ') || '（无）'}`,
  );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const level = generateLevel(profileFor(args));
  printLevel(level);
  await play(level, args.animate);
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  await main();
}
