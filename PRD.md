# 产品与核心算法技术需求文档 (PRD)

**项目代号**：Project Cascade Sokoban（动态资源流编程推箱子）

**文档目标**：定义游戏核心状态机引擎、任意规模（$N$ 箱子）参数化关卡生成算法（PCG）及自动化验证测试套件规范，供 AI Agent 直接实现并验证算法可靠性。

---

## 1. 核心玩法哲学与设计范式

### 1.1 核心循环（The Core Loop）

本游戏不是传统的“寻找单一静态路径”或“穷举物品组合”的推箱子，而是“动态生产力收集 + 资源调度 + 空间机关解谜”：

1. **初始资本（Initial Capital）**：玩家开局仅拥有极少量的基础指令块（如 2~3 个方向块）。
2. **消费与生产（Consume & Produce）**：玩家编排指令队列驱动角色移动、推箱、触发机关；当特定的资源箱（Resource Crate）被推入目标槽位或被机关摧毁时，箱子破碎并释放新的指令块（生产力）进入玩家可用池。
3. **滚雪球扩展（Snowballing）**：玩家利用新获得的指令块解锁更深层的区域、填补地形障碍、激活多重机关，进而拆解更多箱子（支持从 2 个箱子到 10+ 个箱子的超长资源链），直至完成所有主线目标与可选的支线奖励任务。

### 1.2 核心交互模式（支持双模式兼容的底层状态机）

状态机需支持“分段中断式编排（Pause-on-Drop）”：

* 玩家编排当前可用指令队列 $\rightarrow$ 点击执行 (`RUN`) $\rightarrow$ 角色逐步执行指令。
* 一旦触发**箱子破碎掉落新指令**，执行引擎进入 `PAUSED_FOR_INPUT` 状态，将新掉落的指令块加入玩家的 `inventory`（可用指令池），允许玩家调整剩余队列并插入新指令后继续 `RESUME`。
* *(注：若玩家开局前已通过占位符预排好全队列且不需中断，引擎亦支持一次性连续执行到底)*。

---

## 2. 标准化数据结构协议（TypeScript Interface）

Agent 必须严格基于以下数据结构实现引擎与生成器，确保前端渲染、求解器与测试套件完全解耦。

```typescript
export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type CommandType =
  | Direction
  | 'WAIT'          // 原地等待 1 Tick（用于配合自动机关时序）
  | 'LOOP_2'        // 特殊指令：重复执行接下来的 2 条指令 2 次
  | 'DASH';         // 特殊指令：向当前朝向冲刺直到撞墙或推箱

export type TileType =
  | 'VOID'          // 虚空/不可达外部
  | 'WALL'          // 不可破坏墙壁
  | 'FLOOR'         // 普通可通行地板
  | 'PIT'           // 坑洞：角色进入即失败；推入任意箱子可填平为 FILLED_PIT
  | 'FILLED_PIT'    // 已填平的坑洞（等价于 FLOOR）
  | 'ICE'           // 冰面：角色或箱子进入后沿同方向免费滑行，直到撞墙/撞箱/离开冰面
  | 'TARGET_CRUSH'; // 碎箱目标点：资源箱推入此处立即破碎并掉落指令

export type CrateType =
  | 'RESOURCE'      // 资源箱：推入 TARGET_CRUSH 或被远程破箱器击中时破碎，掉落指令
  | 'STONE'         // 石箱：不可破碎掉落指令，专用于填坑（PIT）或长期压住重压开关
  | 'BONUS';        // 支线奖励箱：非主线必需，推入任意 TARGET_CRUSH 破碎后掉落星级徽章/高阶指令

export interface Crate {
  id: string;
  type: CrateType;
  x: number;
  y: number;
  /** 破碎时掉落的指令列表（仅 RESOURCE / BONUS 有效） */
  drops: CommandType[];
  /** 可选：指定该箱子必须推入特定 ID 的目标点（为空则任意 TARGET_CRUSH 均可） */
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
  chapter: number; // 1 ~ 6
  difficultyScore: number;
  grid: {
    width: number;
    height: number;
    tiles: TileType[][]; // [y][x]
    targetIds?: Record<string, string>; // "x,y" -> targetId
  };
  playerStart: { x: number; y: number };
  initialCommands: CommandType[];
  crates: Crate[];
  mechanisms: MechanismLink[];
  /** 通关条件：通常为所有主线 RESOURCE 箱子被摧毁，且所有指定目标点均已激活 */
  winCondition: {
    requiredDestroyedCrates: string[]; // Crate IDs
    bonusCrateIds: string[];           // 支线奖励箱 IDs
  };
  /** 生成器自带的标准参考解（用于校验与提示） */
  referenceSolution: {
    totalSteps: number;
    /** 按阶段划分的指令序列，每当触发破箱暂停时衔接下一段 */
    commandSegments: CommandType[][];
    bonusAchieved: boolean;
  };
}

```

---

## 3. 确定性游戏状态机规范（Headless Engine）

状态机函数签名：`step(state: GameState, cmd: CommandType): StepResult`。

所有动作必须在单一 Tick 内按严格的结算优先级（Resolution Order）执行，杜绝任何二义性：

### 单步结算优先级（严格顺序）

1. **指令解析与位移计算**：
* 消耗 1 个 `cmd`（若为 `WAIT`，位置不变，直接跳至第 4 步机关结算）。
* 计算目标坐标 `(nx, ny)`。若前方是 `WALL`、关闭状态的 `GATE` 或边界，角色原地不动（碰撞不报错，浪费 1 步）。
* 若前方有 `Crate`：检查箱子前方 `(nnx, nny)` 是否为空地（`FLOOR`、`FILLED_PIT`、`PIT`、`ICE`、`TARGET_CRUSH` 且无其他箱子、无关闭的 `GATE`）。若可推动，箱子移动至 `(nnx, nny)`，角色移动至 `(nx, ny)`；否则双方均不动。


2. **环境滑行结算（Ice / Free Move）**：
* 若角色或被推动的箱子落入 `ICE` 格子，立即沿原方向持续滑行 1 格，直到下一格非 `ICE` 或前方受阻（滑行过程不消耗额外指令）。


3. **地形与箱子即时交互**：
* **填坑（Pit Filling）**：若任意箱子进入 `PIT`，该箱子从地图移除（若为 `RESOURCE` 箱，**不触发**掉落！属于资源浪费惩罚），该格子永久变为 `FILLED_PIT`。若角色直接走入 `PIT`，状态标记为 `FAILED_FELL_IN_PIT`。
* **目标点碎箱（Target Crush）**：若 `RESOURCE` 或 `BONUS` 箱进入 `TARGET_CRUSH`（且满足 `targetId` 匹配），箱子销毁，将其 `drops` 注入 `state.availableCommands`，触发事件 `CRATE_DESTROYED`。


4. **自动机关结算（Mechanisms）**：
* **扫描所有 `Trigger**`：
* `HOLD_BUTTON`：当前格子上有角色或任意箱子，则 `active = true`，否则 `false`。
* `ONCE_PLATE`：一旦有角色或箱子踩上，永久 `active = true`。


* **驱动对应 `Actuator**`：
* `GATE`：`active === true` 时开启（可通行）；`active === false` 时关闭。**特殊规则**：若门从开启变为关闭时，门格子上恰好有箱子，该箱子被**挤碎**（若是 `RESOURCE` 箱，正常触发掉落！）。
* `PISTON`：当 Trigger 从 `false` 变为 `true` 的上升沿瞬间，若执行器格子上有角色或箱子，将其向 `pushDirection` 强制推 1 格（遵循第 1~3 步的碰撞与掉坑/碎箱规则）。
* `REMOTE_CRUSHER`：当 Trigger 激活瞬间，若执行器格子上有箱子，立即摧毁该箱子（若是 `RESOURCE` 或 `BONUS` 箱，正常触发指令掉落！）。




5. **胜负判定**：
* 若 `winCondition.requiredDestroyedCrates` 全部已销毁，返回 `VICTORY`（同时记录 `bonusCrateIds` 的摧毁数量作为星级/分支奖励）。
* 若指令耗尽且未满足胜利条件，返回 `OUT_OF_COMMANDS`。



---

## 4. 任意规模关卡生成算法（PCG）架构

为支持从 **3 个箱子到 10+ 个箱子**的任意规模扩展，以及 **6 大关渐进式机制**，算法不能依赖“先随机摆图再暴力搜索求解”，而必须采用“资源流 DAG 规划 + 幽灵特工逆向雕刻（Reverse-Simulation Carving）”。

### 4.1 章节配置参数表（Generation Profile）

调用生成器 `generateLevel(profile: GenerationProfile): LevelConfig` 时，支持传入任意规模配置：

| 参数字段 | 说明 | 示例（第1章 Lv.3） | 示例（第3章 Lv.13） | 示例（第6章超大规模挑战） |
| --- | --- | --- | --- | --- |
| `crateCount` | 主线资源箱总数（支持 2 ~ 15+） | `3` | `5` | `10` |
| `bonusCrateCount` | 支线奖励箱数量 | `1` | `1` | `2` |
| `maxChainConcurrency` | 最大并发解锁分支数（1=纯线性链，3=多线并行收集） | `1` | `2` | `3` |
| `enabledMechanics` | 允许生成的机关/地形集合 | `[]` | `['PIT', 'GATE', 'PISTON']` | `['PIT', 'ICE', 'GATE', 'PISTON', 'REMOTE_CRUSHER']` |
| `maxMechanismDepth` | 最大机关嵌套重数（0 ~ 3 重） | `0` | `1` | `3` |
| `commandRedundancy` | 掉落指令冗余度（0=零浪费硬核，2=宽容） | `2` | `1` | `0` |

### 4.2 四阶段生成流水线（Pipeline）

#### 阶段一：构建资源生产有向无环图（Resource DAG）

在生成地图网格前，先在逻辑层构建一棵包含 `crateCount` 个节点的解锁树：

1. 生成初始指令池 `initialCommands`（长度为 `2 ~ 4`）。
2. 将 `crateCount` 个主线箱子划分为若干波次（Waves）：
* 节点 $C_i$ 消耗上一波次产出的 $K$ 条指令，并在破碎后产出 $M$ 条新指令（$M \ge K$，确保全局生产力正循环）。
* 若 `maxChainConcurrency > 1`，允许波次内出现**分叉**：例如拆掉 $C_1$ 掉落的指令，必须同时分配给 $C_2$（主路）和 $C_3$（侧路），两者都拆掉后攒够的指令才能推动 $C_4$。
* 挂载 `bonusCrateCount` 个支线节点 $B_j$，其消耗的指令来自主线节点额外产出的 `commandRedundancy`（冗余指令），形成可选的分支资源博弈。



#### 阶段二：幽灵特工空间雕刻（Agent Spatial Carving）

在一个动态可扩展的二维网格（如 $12 \times 12$ 至 $24 \times 24$，支持 10+ 箱子不拥挤）中，让虚拟特工按 DAG 拓扑顺序执行模拟：

1. **安全区声明（Reservation Mask）**：维护一张 `protectedTiles` 集合，记录特工走过的每一格、箱子被推过的每一格，严禁后续生成墙壁阻断。
2. **箱子实例化与推动模拟**：
* 当 DAG 轮到生成箱子 $C_i$ 时，特工在当前可达的空地上执行一段随机合法行走，在前方空地凭空实例化 $C_i$（并预留箱子背后的“推箱站位格”）。
* 特工推动 $C_i$ 移动 $1 \sim 4$ 格，将终点格标记为 `TARGET_CRUSH`，模拟 $C_i$ 破碎并将 DAG 中预设的 `drops` 注入特工指令池。


3. **动态扩容**：当 `crateCount >= 8` 时，采用**分区块漫步策略（Sector-based Random Walk）**，引导特工逐步向未探索的象限推进，避免所有箱子堆叠在出生点附近导致路径死锁。

#### 阶段三：机关与地形逆向注入（Mechanic Injection Operators）

根据 `enabledMechanics` 和 `maxMechanismDepth`，在已雕刻出的黄金路径上执行“破坏-补偿”算子：

1. **坑洞注入算子（Pit Injector）**：
* 在黄金路径的直道上选一格改为 `PIT`。
* 在附近 $2 \sim 4$ 格内的空地生成一个 `STONE`（石箱），并在特工的历史指令序列中插入“推石箱填坑”的子序列，同时把这段额外消耗的指令追加到前置资源箱的 `drops` 中。


2. **一重/多重机关注入算子（Mechanism Injector）**：
* **门与开关（Gate & Switch）**：在黄金路径某处强行放置关闭的 `GATE`；向侧方开辟一条 $2 \sim 3$ 格的岔路放置 `HOLD_BUTTON` 和一个 `STONE` 箱（或复用当前正在推的箱子先压开关），将推箱压开关的指令补入前置掉落池。
* **远程破箱器（Remote Crusher）**：当生成第 $k$ 个资源箱 $C_k$ 时，故意将其生成在**四面被墙包围的孤岛**中，紧邻放置 `REMOTE_CRUSHER`；在特工当前主区域放置 `ONCE_PLATE` 并建立 `MechanismLink`。特工只需踩下或推箱压过踏板，即可隔空震碎 $C_k$ 获取指令。
* **多重嵌套（Multi-depth）**：当 `maxMechanismDepth >= 2` 时，允许“打开门 A 的开关，位于门 B 之后”或“气动推板将石箱推上重压开关，从而触发远程破箱器”。



#### 阶段四：环境填充、防逃课加墙与求解器验证（Hardening & Verification）

1. **墙壁填充与干扰死胡同**：所有未标记的格子设为 `WALL`；在主路径周围随机挖出 $15\% \sim 25\%$ 的死胡同（用于放置 `BONUS` 支线箱或制造视觉迷惑）。
2. **确定性重放验证（Replay Check）**：将生成器记录的 `referenceSolution` 喂给第 3 节编写的 Headless Engine 从头跑一遍，**必须 100% 达成 `VICTORY` 且严格消耗完预设主线资源**。
3. **防逃课校验（Anti-Bypass Solver）**：运行剪枝 BFS 求解器，验证“在不摧毁前置箱子 / 不触发指定机关的情况下，是否存在更短路径直接通关”。若检测到逃课捷径，自动在捷径关键格补置 `WALL` 并重新验证。

---

## 5. 自动化测试与质量保障规范（TDD Suite）

AI Agent 在完成代码编写后，**必须编写并全量通过以下 4 组自动化测试（使用 Vitest / Jest）**，否则不得交付：

### 测试组 1：状态机核心规则单元测试 (`engine.spec.ts`)

* **基础推箱与碰撞**：验证推箱撞墙不动、两箱紧挨推不动、指令耗尽准确返回 `OUT_OF_COMMANDS`。
* **资源箱破碎与指令注入**：验证 `RESOURCE` 箱进入 `TARGET_CRUSH` 后销毁，且 `drops` 精确加入可用池；验证 `STONE` 箱进入 `TARGET_CRUSH` **不会**破碎掉落。
* **填坑惩罚机制**：验证 `RESOURCE` 箱被推入 `PIT` 后填平坑洞，但**不掉落**指令（验证资源毁坏逻辑）。
* **复合机关时序**：
* 测试 `HOLD_BUTTON` 控制 `GATE`：箱子压上开门，箱子推走后门自动关闭；若关闭瞬间门上有箱子，验证箱子被挤碎并触发掉落。
* 测试 `PISTON` 推板：触发瞬间将前方箱子推入 `TARGET_CRUSH` 或 `PIT`，验证连锁结算。
* 测试 `REMOTE_CRUSHER`：触发瞬间隔空摧毁孤岛上的 `RESOURCE` 箱并获得指令。



### 测试组 2：任意规模生成压力测试 (`generator-scale.spec.ts`)

* **小规模关卡（3 箱子）**：连续生成 50 张地图，生成成功率必须为 100%，平均单张生成耗时 `< 50ms`。
* **中规模关卡（6 箱子 + 一重机关 + 坑洞）**：连续生成 50 张地图，100% 包含指定机关，且 100% 通过状态机重放验证。
* **大规模关卡（10 ~ 12 箱子 + 多重机关 + 冰面/坑洞混合）**：连续生成 20 张超长资源链地图，验证：
1. 无地图边界溢出或坐标重叠（箱子与墙/其他箱子初始位置不重叠）；
2. 所有 `requiredDestroyedCrates` 均可按 `referenceSolution` 顺利摧毁；
3. 支线 `BONUS` 箱在额外路径下亦可被成功摧毁。



### 测试组 3：防死锁与防逃课健壮性测试 (`solver-integrity.spec.ts`)

* 随机抽取 30 张生成关卡，故意移除某个机关连线或减少 1 个初始指令，验证引擎不会错误判定为 `VICTORY`。
* 运行剪枝 BFS 求解器检测随机生成的 20 张 Lv.1~Lv.10 关卡，确保不存在“完全无视箱子直接走到终点”的退化解。

### 测试组 4：CLI 视觉化调试工具 (`debug-cli.ts`)

* 要求 Agent 提供一个命令行调试脚本（如 `npx tsx src/debug-cli.ts --crates 8 --chapter 4`），能在终端用清晰的 ASCII 字符打印出生成的地图布局、机关连线坐标、每个箱子的掉落指令表，以及逐步回放的动画帧，方便人工抽检手感。

---

## 6. 给 AI Agent 的工程目录建议

建议让 Agent 按以下清晰结构组织代码（纯 TypeScript，零外部重型依赖）：

```text
src/
├── types/
│   └── game.ts              # 第 2 节定义的全部标准化接口
├── engine/
│   ├── simulator.ts         # 第 3 节的确定性状态机 step() 与 replay()
│   └── solver.ts            # 轻量级剪枝 BFS 校验器（防逃课检测）
├── generator/
│   ├── dag-builder.ts       # 阶段一：任意数量箱子的资源生产 DAG 构建器
│   ├── spatial-carver.ts    # 阶段二：幽灵特工空间雕刻器
│   ├── mechanic-injector.ts # 阶段三：坑洞/冰面/一重与多重机关逆向注入器
│   └── index.ts             # 完整流水线组装与难易度评分器
├── debug-cli.ts             # 第 5 节要求的终端 ASCII 地图预览与逐步回放器
└── __tests__/
    ├── engine.spec.ts
    ├── generator-scale.spec.ts
    └── solver-integrity.spec.ts

```
