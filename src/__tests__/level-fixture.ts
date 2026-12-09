import type {
  CommandType,
  Crate,
  LevelConfig,
  MechanismLink,
  OneWay,
  Portal,
  Star,
  TileType,
} from '../types/game.ts';

export function row(
  width: number,
  cells: Record<number, TileType> = {},
): TileType[] {
  return Array.from({ length: width }, (_, x) => cells[x] ?? 'FLOOR');
}

export function makeLevel(options: {
  tiles: TileType[][];
  player: { x: number; y: number };
  crates?: Crate[];
  mechanisms?: MechanismLink[];
  initialCommands?: CommandType[];
  required?: string[];
  bonus?: string[];
  targetIds?: Record<string, string>;
  stars?: Star[];
  portals?: Portal[];
  oneWays?: OneWay[];
}): LevelConfig {
  const height = options.tiles.length;
  const width = options.tiles[0]?.length ?? 0;
  return {
    id: 'test',
    chapter: 1,
    difficultyScore: 0,
    grid: {
      width,
      height,
      tiles: options.tiles,
      targetIds: options.targetIds,
    },
    playerStart: options.player,
    initialCommands: options.initialCommands ?? [],
    crates: options.crates ?? [],
    mechanisms: options.mechanisms ?? [],
    stars: options.stars ?? [],
    portals: options.portals ?? [],
    oneWays: options.oneWays ?? [],
    winCondition: {
      requiredDestroyedCrates: options.required ?? [],
      bonusCrateIds: options.bonus ?? [],
    },
    referenceSolution: {
      totalSteps: 0,
      commandSegments: [],
      bonusAchieved: false,
    },
  };
}

export function resource(
  id: string,
  x: number,
  y: number,
  drops: CommandType[] = [],
): Crate {
  return { id, type: 'RESOURCE', x, y, drops };
}
