import type {
  CommandType,
  Crate,
  MechanismLink,
  Star,
  TileType,
} from '../types/game.ts';

export interface LevelVariant {
  /** 每行一个字符串，用 TILE_CHARS 编码 */
  tiles: string[];
  playerStart: { x: number; y: number };
  crates: Crate[];
  mechanisms: MechanismLink[];
  stars: Star[];
  initialCommands: CommandType[];
  referenceSolution: {
    totalSteps: number;
    commandSegments: CommandType[][];
    bonusAchieved: boolean;
  };
  /** 这一关需要从商店补的指令；前 20 关为空 */
  shopNeeds: CommandType[];
}

export interface LevelEntry {
  id: number;
  title: string;
  blurb: string;
  requiresShop: boolean;
  variants: LevelVariant[];
}

export const TILE_CHARS: Record<TileType, string> = {
  VOID: ' ',
  WALL: '#',
  FLOOR: '.',
  PIT: '^',
  FILLED_PIT: 'o',
  ICE: '=',
  TARGET_CRUSH: 'X',
  WATER: '~',
  SAND: ':',
};

export const CHAR_TILES: Record<string, TileType> = Object.fromEntries(
  Object.entries(TILE_CHARS).map(([tile, char]) => [char, tile as TileType]),
);
