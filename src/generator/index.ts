import { createInitialState, replay, step } from '../engine/simulator.ts';
import type {
  CommandType,
  GenerationProfile,
  LevelConfig,
} from '../types/game.ts';
import {
  buildResourceDag,
  type DagNode,
  type ResourceDag,
} from './dag-builder.ts';
import {
  placeChain,
  placeCrusher,
  placeGateSqueeze,
  placePiston,
} from './mechanic-injector.ts';
import {
  carveDeadEnds,
  LevelDraft,
  placePit,
  placePush,
} from './spatial-carver.ts';

export function resolveChapter(profile: GenerationProfile): number {
  if (profile.chapter) return profile.chapter;
  if (profile.maxMechanismDepth >= 3 || profile.crateCount >= 10) return 6;
  if (profile.maxMechanismDepth >= 2) return 5;
  if (profile.enabledMechanics.length >= 3) return 4;
  if (profile.enabledMechanics.length >= 1) return 3;
  if (profile.crateCount >= 4) return 2;
  return 1;
}

function difficultyScore(profile: GenerationProfile): number {
  return (
    profile.crateCount * 10 +
    profile.bonusCrateCount * 5 +
    profile.enabledMechanics.length * 8 +
    profile.maxMechanismDepth * 12 +
    (2 - profile.commandRedundancy) * 3 +
    profile.maxChainConcurrency * 4
  );
}

function placeNode(
  draft: LevelDraft,
  node: DagNode,
  approach: number,
  depth: number,
  isLast: boolean,
): void {
  if (node.method === 'PUSH' || node.method === 'ICE') {
    placePush(
      draft,
      node.id,
      'RESOURCE',
      true,
      approach,
      node.method === 'ICE',
      isLast,
    );
    return;
  }
  if (node.method === 'GATE') {
    placeGateSqueeze(draft, node.id);
    return;
  }
  if (node.method === 'PISTON') {
    placePiston(draft, node.id, isLast);
    return;
  }
  if (node.method === 'CRUSHER') {
    placeCrusher(draft, node.id, isLast);
    return;
  }
  placeChain(draft, node.id, depth, isLast);
}

function assemble(
  draft: LevelDraft,
  profile: GenerationProfile,
  dag: ResourceDag,
  seed: number,
): LevelConfig {
  const ending = new Set(
    dag.nodes.filter((node) => node.endsSegment).map((node) => node.id),
  );
  const splits = draft.destructions.filter(
    (mark) => mark.required && ending.has(mark.id),
  );
  const segments: CommandType[][] = [];
  let cursor = 0;
  for (const split of splits) {
    if (split.index < cursor) throw new Error(`${split.id} 的段界在上一段之前`);
    segments.push(draft.commands.slice(cursor, split.index + 1));
    cursor = split.index + 1;
  }
  if (cursor !== draft.commands.length) {
    throw new Error(`胜利后还剩 ${draft.commands.length - cursor} 条指令`);
  }
  if (
    segments.length === 0 ||
    segments[0].length < 2 ||
    segments[0].length > 4
  ) {
    throw new Error(`初始指令长度是 ${segments[0]?.length ?? 0}`);
  }

  for (let index = 0; index < splits.length; index += 1) {
    const crate = draft.crates.find((item) => item.id === splits[index].id);
    if (!crate) throw new Error(`找不到 ${splits[index].id}`);
    crate.drops = [...(segments[index + 1] ?? [])];
    for (let extra = 0; extra < profile.commandRedundancy; extra += 1)
      crate.drops.push('WAIT');
  }
  for (const mark of draft.destructions) {
    if (!mark.required || ending.has(mark.id)) continue;
    const crate = draft.crates.find((item) => item.id === mark.id);
    if (!crate) continue;
    crate.drops = Array.from(
      { length: profile.commandRedundancy },
      () => 'WAIT',
    );
  }
  for (const crate of draft.crates) {
    if (crate.type === 'BONUS') crate.drops = ['WAIT'];
  }

  const required = dag.nodes.map((node) => node.id);
  const bonus = draft.crates
    .filter((crate) => crate.type === 'BONUS')
    .map((crate) => crate.id);
  return {
    id: `gen-${seed}-c${profile.crateCount}`,
    chapter: resolveChapter(profile),
    difficultyScore: difficultyScore(profile),
    grid: {
      width: draft.size,
      height: draft.size,
      tiles: draft.tiles.map((row) => row.slice()),
    },
    playerStart: { x: 1, y: 1 },
    initialCommands: [...segments[0]],
    crates: draft.crates,
    mechanisms: draft.mechanisms,
    winCondition: {
      requiredDestroyedCrates: required,
      bonusCrateIds: bonus,
    },
    referenceSolution: {
      totalSteps: draft.commands.length,
      commandSegments: segments,
      bonusAchieved: bonus.length > 0,
    },
  };
}

function render(level: LevelConfig): string {
  return level.grid.tiles
    .map((row, y) =>
      row
        .map((tile, x) => {
          if (level.playerStart.x === x && level.playerStart.y === y)
            return '@';
          const crate = level.crates.find(
            (item) => item.x === x && item.y === y,
          );
          if (crate?.type === 'RESOURCE') return 'R';
          if (crate?.type === 'STONE') return 'S';
          if (crate?.type === 'BONUS') return 'B';
          if (tile === 'WALL') return '#';
          if (tile === 'PIT') return '^';
          if (tile === 'ICE') return '~';
          if (tile === 'TARGET_CRUSH') return 'X';
          return '.';
        })
        .join(''),
    )
    .join('\n');
}

function trace(level: LevelConfig): string {
  let state = createInitialState(level);
  const lines: string[] = [];
  const commands = level.referenceSolution.commandSegments.flat();
  for (let index = 0; index < commands.length && index < 60; index += 1) {
    const result = step(state, commands[index]);
    lines.push(
      `${index} ${commands[index]} -> ${result.state.player.x},${result.state.player.y} ${result.status}`,
    );
    state = result.state;
    if (result.status === 'VICTORY' || result.status.startsWith('FAILED'))
      break;
  }
  return lines.join('\n');
}

function assertLayout(level: LevelConfig): void {
  const occupied = new Set<string>();
  for (const crate of level.crates) {
    if (
      crate.x < 0 ||
      crate.y < 0 ||
      crate.x >= level.grid.width ||
      crate.y >= level.grid.height
    ) {
      throw new Error(`${crate.id} 越界`);
    }
    const key = `${crate.x},${crate.y}`;
    if (occupied.has(key)) throw new Error(`${crate.id} 与其他箱子重叠`);
    occupied.add(key);
    const tile = level.grid.tiles[crate.y][crate.x];
    if (tile === 'WALL' || tile === 'VOID' || tile === 'PIT') {
      throw new Error(`${crate.id} 站在 ${tile} 上`);
    }
  }
  const playerKey = `${level.playerStart.x},${level.playerStart.y}`;
  if (occupied.has(playerKey)) throw new Error('玩家和箱子重叠');
  if (level.grid.tiles[level.playerStart.y][level.playerStart.x] === 'WALL') {
    throw new Error('玩家站在墙上');
  }
}

function verify(level: LevelConfig): void {
  const solved = replay(level, level.referenceSolution.commandSegments);
  if (solved.status !== 'VICTORY') {
    throw new Error(
      `${level.id} 重放结果是 ${solved.status}\n${render(level)}\n${trace(level)}`,
    );
  }
  for (const id of level.winCondition.requiredDestroyedCrates) {
    if (!solved.state.destroyedCrateIds.includes(id)) {
      throw new Error(`${level.id} 没有摧毁 ${id}`);
    }
  }
  for (const id of level.winCondition.bonusCrateIds) {
    if (!solved.state.destroyedCrateIds.includes(id)) {
      throw new Error(`${level.id} 没有摧毁支线 ${id}`);
    }
  }

  for (let index = 0; index < level.mechanisms.length; index += 1) {
    const broken = structuredClone(level);
    const removed = broken.mechanisms.splice(index, 1)[0];
    const result = replay(broken, level.referenceSolution.commandSegments);
    if (result.status === 'VICTORY') {
      throw new Error(`${level.id} 删掉 ${removed?.id} 后仍然胜利`);
    }
  }

  const starved = structuredClone(level);
  starved.initialCommands = starved.initialCommands.slice(0, -1);
  if (
    replay(starved, level.referenceSolution.commandSegments).status ===
    'VICTORY'
  ) {
    throw new Error(`${level.id} 抽走一条初始指令后仍然胜利`);
  }
  assertLayout(level);
}

export function generateLevel(profile: GenerationProfile): LevelConfig {
  const seed = profile.seed ?? 1;
  const seeded = { ...profile, seed };
  const dag = buildResourceDag(seeded);
  const draft = new LevelDraft();
  const last = dag.nodes.length - 1;
  placeNode(
    draft,
    dag.nodes[0],
    dag.initialBudget - 1,
    seeded.maxMechanismDepth,
    false,
  );
  if (seeded.enabledMechanics.includes('PIT')) placePit(draft);
  for (let index = 1; index < last; index += 1) {
    placeNode(draft, dag.nodes[index], 1, seeded.maxMechanismDepth, false);
  }
  for (let index = 0; index < seeded.bonusCrateCount; index += 1) {
    placePush(draft, `bonus-${index}`, 'BONUS', false, 1, false, false);
  }
  placeNode(draft, dag.nodes[last], 1, seeded.maxMechanismDepth, true);
  carveDeadEnds(draft, seed + 17);
  const level = assemble(draft, seeded, dag, seed);
  verify(level);
  return level;
}
