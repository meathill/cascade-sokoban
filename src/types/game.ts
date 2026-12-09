export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type CommandType = Direction | 'WAIT' | 'LOOP_2' | 'DASH' | 'POWER';

export type TileType =
  | 'VOID'
  | 'WALL'
  | 'FLOOR'
  | 'PIT'
  | 'FILLED_PIT'
  | 'ICE'
  | 'TARGET_CRUSH'
  /** 水域：不可通行 */
  | 'WATER'
  /** 沙地：人能走，箱子推上去就卡住 */
  | 'SAND';

export interface Cell {
  x: number;
  y: number;
}

/** 星星：实体静止在它上面就收集；crateId 表示它藏在某只箱子里，箱子碎掉才算拿到 */
export interface Star extends Cell {
  id: string;
  crateId?: string;
}

/** 传送门：a 进 b 出，对玩家和箱子都生效 */
export interface Portal {
  id: string;
  a: Cell;
  b: Cell;
}

/** 单向通道：只能按 direction 方向进入 */
export interface OneWay extends Cell {
  direction: Direction;
}

export type CrateType = 'RESOURCE' | 'STONE' | 'BONUS';

export interface Crate {
  id: string;
  type: CrateType;
  x: number;
  y: number;
  /** 破碎时掉落的指令列表（仅 RESOURCE / BONUS 有效） */
  drops: CommandType[];
  /** 指定该箱子必须推入特定 ID 的目标点（为空则任意 TARGET_CRUSH 均可） */
  targetId?: string;
}

export type TriggerType = 'HOLD_BUTTON' | 'ONCE_PLATE';
export type ActuatorType = 'GATE' | 'PISTON' | 'REMOTE_CRUSHER';

export interface MechanismLink {
  id: string;
  trigger: {
    type: TriggerType;
    x: number;
    y: number;
  };
  actuator: {
    type: ActuatorType;
    x: number;
    y: number;
    /** 仅 PISTON（气动推板）需要：激活时向哪个方向推出 1 格 */
    pushDirection?: Direction;
  };
}

export interface LevelConfig {
  id: string;
  chapter: number;
  difficultyScore: number;
  grid: {
    width: number;
    height: number;
    tiles: TileType[][];
    targetIds?: Record<string, string>;
  };
  playerStart: { x: number; y: number };
  initialCommands: CommandType[];
  crates: Crate[];
  mechanisms: MechanismLink[];
  stars?: Star[];
  portals?: Portal[];
  oneWays?: OneWay[];
  /** 通关条件：所有主线 RESOURCE 箱子被摧毁 */
  winCondition: {
    requiredDestroyedCrates: string[];
    bonusCrateIds: string[];
  };
  /** 生成器自带的标准参考解 */
  referenceSolution: {
    totalSteps: number;
    /** 按阶段划分的指令序列，每当触发破箱暂停时衔接下一段 */
    commandSegments: CommandType[][];
    bonusAchieved: boolean;
  };
}

export type MechanicKind = 'PIT' | 'ICE' | 'GATE' | 'PISTON' | 'REMOTE_CRUSHER';

export interface GenerationProfile {
  crateCount: number;
  bonusCrateCount: number;
  maxChainConcurrency: number;
  enabledMechanics: MechanicKind[];
  maxMechanismDepth: number;
  commandRedundancy: number;
  chapter?: number;
  seed?: number;
}

export type EngineStatus =
  | 'READY'
  | 'PAUSED_FOR_INPUT'
  | 'VICTORY'
  | 'OUT_OF_COMMANDS'
  | 'FAILED_FELL_IN_PIT'
  | 'FAILED_CRUSHED_BY_GATE';

export type DestroyReason = 'TARGET_CRUSH' | 'GATE_SQUEEZE' | 'REMOTE_CRUSHER';

export type GameEvent =
  | {
      type: 'CRATE_DESTROYED';
      crateId: string;
      reason: DestroyReason;
      drops: CommandType[];
    }
  | { type: 'CRATE_WASTED'; crateId: string; x: number; y: number }
  | { type: 'STAR_COLLECTED'; starId: string }
  | { type: 'MECHANISM_TRIGGERED'; mechanismId: string }
  | { type: 'PLAYER_FELL' }
  | { type: 'PLAYER_CRUSHED' }
  | { type: 'VICTORY'; bonusDestroyed: number };

export interface GameState {
  grid: TileType[][];
  width: number;
  height: number;
  player: { x: number; y: number; facing: Direction };
  crates: Crate[];
  mechanisms: MechanismLink[];
  stars: Star[];
  collectedStarIds: string[];
  portals: Portal[];
  oneWays: OneWay[];
  mechanismActive: Record<string, boolean>;
  availableCommands: CommandType[];
  destroyedCrateIds: string[];
  wastedCrateIds: string[];
  targetIds: Record<string, string>;
  winCondition: LevelConfig['winCondition'];
  status: EngineStatus;
  stepsConsumed: number;
  bonusDestroyed: number;
  /** 是否持有一次「大力」：有它才能推动石箱，推一次就用掉 */
  power: boolean;
}

export interface StepResult {
  state: GameState;
  status: EngineStatus;
  events: GameEvent[];
}

export interface ReplayResult {
  state: GameState;
  status: EngineStatus;
  events: GameEvent[];
  stepsConsumed: number;
}

export type RunMode = 'continuous' | 'pause-on-drop';
