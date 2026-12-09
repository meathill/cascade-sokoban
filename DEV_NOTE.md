# 开发笔记

## 关卡从哪来

- 战役 30 关是固定数据 `src/data/levels.ts`，由 `scripts/build-levels.ts` 离线生成，
  改关卡设计就改 `src/data/campaign-design.ts` 再重跑脚本（`node --experimental-strip-types scripts/build-levels.ts`）。
- 自由模式运行时现场生成（`demo/free-mode.ts`），随机脚本、尺寸和机关组合。
- 旧的 `src/generator/index.ts` 运行时生成器已经不在游戏路径里，只留作兜底和测试。

## 玩法规则

- 石箱不能直接推：必须先执行一次「大力」（POWER），推一次石头就用掉。
  生成器只在一处会推石头（`placePit` 填坑），所以参考解里会紧跟着插入 POWER；
  活塞推石头不受影响。浪费掉大力就只能悔棋或重置，这是有意的难度。
- 指令在界面上全部是图标。方向图标会跟着镜头转：`Stage.directionAngle()` 算出网格方向此刻在
  屏幕上的角度，`main.ts` 写进 `--rot-*` CSS 变量，图标贴图本身已经朝网格方向，所以只补差值。

## 3D 表现层（demo/stage3d）

- 引擎（`src/`）与表现层完全解耦：`Stage.sync(state, events, options)` 只吃 `GameState` 和上一步的 `GameEvent[]`，
  自己维护实体位置做 diff，再播放补间动画。`PlaySession.lastEvents` 是这两层之间唯一的契约。
- `instant: true` 用于重置、悔棋、安全绳回退，直接落位不做动画。
- 网格是 24×24 且可玩区域集中在角落，3D 只渲染包围盒内的格子（外墙再扩一格）。
- 机位用「投影角点二分」求最近距离；`setInsets(上, 下)` 告诉舞台顶栏和底部托盘挡住了多少像素，
  棋盘会在剩下的安全区里取景。封面模式镜头拉远并缓慢环绕，离开封面时角度复位。
- three 0.187：`PCFSoftShadowMap` 已移除，用 `PCFShadowMap` + `shadow.radius` 做软阴影；
  色调映射用 `NeutralToneMapping`，比 ACES 更能保住糖果色。
- 指令筹码是 Canvas 贴图。圆柱顶面贴图的「上」默认指向 +x，筹码统一转 90° 才对上网格的「上」。
- 海面是自写的卡通水体 shader（浅滩渐变 + 向外扩散的浪花圈），小岛是 Lathe 沙岛 + 棕榈/礁石/灌木/沙滩球。

## demo 的 UI 层

- `runtime.ts` 持有唯一的可变状态（`game`）、`Stage` 和商店缩略图；`shell.ts` 收拢所有 DOM 节点；
  `flow.ts` 是执行队列、结算、路标、悔棋等玩法流程；`main.ts` 只负责界面切换、关卡装载、商店和设置。
- 库存按指令种类堆叠显示，取走一个不会让其它筹码挪位，所以可以放心连点；
  指令用「飞行」动画从库存移到队列（`fly.ts`，Web Animations）。
- 商店缩略图是用游戏内 3D 资产离屏渲染出来的（`thumbs.ts`），不是图片资源。
- 音效是 WebAudio 合成（`sfx.ts`），设置里可以关。

## 常用命令

- `pnpm demo` 起 3D demo（127.0.0.1:5173）
- `pnpm test` / `pnpm typecheck` / `pnpm run format` / `pnpm build`
- `pnpm debug` 终端 ASCII 看关卡
