import type { CommandType } from '../../src/types/game.ts';

export const PALETTE = {
  skyTop: '#6fc3ff',
  skyBottom: '#ffe9c7',
  seaDeep: '#1f7fd1',
  seaShallow: '#4fd0e8',
  foam: '#ffffff',
  sand: '#f8e2a6',
  sandWet: '#e9cf8c',
  palmTrunk: '#b98552',
  palmLeaf: '#3fbf6b',
  coconut: '#7a5234',
  rock: '#a9b1c2',
  bush: '#58c96d',
  cloud: '#ffffff',
  gold: '#ffd447',
  tray: '#c98d58',
  floorA: '#fff7e4',
  floorB: '#ffe9c2',
  wallA: '#93a8ff',
  wallB: '#7f95f5',
  pitRim: '#4a3970',
  pit: '#1f1733',
  filledPit: '#f3d59d',
  ice: '#c6f2ff',
  target: '#ff5d73',
  resourceBody: '#ffc93c',
  resourceBand: '#ff9838',
  stoneBody: '#97a3bb',
  stoneBand: '#b7c2d6',
  bonusBody: '#b46bff',
  bonusBand: '#ffd447',
  player: '#ff7a2f',
  scarf: '#ff3d6e',
  playerBelly: '#fff1dc',
  playerDark: '#3b2a40',
  blush: '#ff8fa8',
  white: '#ffffff',
  holdButton: '#ff7ab8',
  oncePlate: '#35d6a2',
  gate: '#ff5d73',
  piston: '#5b8cff',
  crusher: '#ffb020',
  crusherBand: '#e07a10',
} as const;

/** 指定目标点的箱子与目标点用同一组颜色配对 */
export const TARGET_COLORS = [
  '#ff5d73',
  '#22c7c7',
  '#9b6bff',
  '#ff9f1c',
] as const;

export const COMMAND_COLOR: Record<CommandType, string> = {
  UP: '#ff6b81',
  DOWN: '#4dabf7',
  LEFT: '#ffa94d',
  RIGHT: '#51cf66',
  WAIT: '#9aa0b4',
  DASH: '#20c9bd',
  LOOP_2: '#b46bff',
  POWER: '#e8590c',
};

export function targetColor(
  targetId: string | undefined,
  index: number,
): string {
  if (!targetId) return PALETTE.target;
  return TARGET_COLORS[index % TARGET_COLORS.length];
}
