import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  replay,
  runCommands,
  step,
} from '../engine/simulator.ts';
import type { CommandType } from '../types/game.ts';
import { makeLevel, resource, row } from './level-fixture.ts';

describe('状态机核心规则', () => {
  it('推箱撞墙时双方都不动', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'WALL' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0)],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.state.player).toMatchObject({ x: 0, y: 0 });
    expect(result.state.crates[0]).toMatchObject({ x: 1, y: 0 });
  });

  it('两只箱子紧挨时推不动', () => {
    const level = makeLevel({
      tiles: [row(4)],
      player: { x: 0, y: 0 },
      crates: [resource('a', 1, 0), resource('b', 2, 0)],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.state.player.x).toBe(0);
    expect(result.state.crates.map((crate) => crate.x)).toEqual([1, 2]);
  });

  it('指令耗尽且未胜利时返回 OUT_OF_COMMANDS', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0, ['UP'])],
      initialCommands: ['WAIT'],
      required: ['box'],
    });
    const result = replay(level, [['WAIT']]);
    expect(result.status).toBe('OUT_OF_COMMANDS');
    expect(result.state.player).toMatchObject({ x: 0, y: 0 });
    expect(result.state.crates).toHaveLength(1);
  });

  it('资源箱进入目标点后销毁、注入指令并胜利', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0, ['UP', 'LEFT'])],
      initialCommands: ['RIGHT'],
      required: ['box'],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.status).toBe('VICTORY');
    expect(result.state.crates).toHaveLength(0);
    expect(result.state.destroyedCrateIds).toEqual(['box']);
    expect(result.state.availableCommands).toEqual(['RIGHT', 'UP', 'LEFT']);
    expect(result.events).toContainEqual({
      type: 'CRATE_DESTROYED',
      crateId: 'box',
      reason: 'TARGET_CRUSH',
      drops: ['UP', 'LEFT'],
    });
  });

  it('石箱进入目标点不会破碎', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [{ id: 'rock', type: 'STONE', x: 1, y: 0, drops: ['UP'] }],
      initialCommands: ['POWER', 'RIGHT'],
    });
    const charged = step(createInitialState(level), 'POWER');
    const result = step(charged.state, 'RIGHT');
    expect(result.state.crates).toEqual([
      expect.objectContaining({ id: 'rock', x: 2, y: 0 }),
    ]);
    expect(result.state.availableCommands).toEqual(['POWER', 'RIGHT']);
    expect(result.state.destroyedCrateIds).toEqual([]);
  });

  it('没有大力推不动石箱，资源箱不受影响', () => {
    const level = makeLevel({
      tiles: [row(3)],
      player: { x: 0, y: 0 },
      crates: [{ id: 'rock', type: 'STONE', x: 1, y: 0, drops: [] }],
    });
    const blocked = step(createInitialState(level), 'RIGHT');
    expect(blocked.state.player).toMatchObject({ x: 0, y: 0 });
    expect(blocked.state.crates[0]).toMatchObject({ x: 1, y: 0 });

    const box = makeLevel({
      tiles: [row(3)],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0)],
    });
    const pushed = step(createInitialState(box), 'RIGHT');
    expect(pushed.state.crates[0]).toMatchObject({ x: 2, y: 0 });
  });

  it('大力只能用一次，推完石头就失效', () => {
    const level = makeLevel({
      tiles: [row(5)],
      player: { x: 0, y: 0 },
      crates: [
        { id: 'a', type: 'STONE', x: 1, y: 0, drops: [] },
        { id: 'b', type: 'STONE', x: 3, y: 0, drops: [] },
      ],
    });
    const charged = step(createInitialState(level), 'POWER');
    const first = step(charged.state, 'RIGHT');
    expect(first.state.crates[0]).toMatchObject({ id: 'a', x: 2, y: 0 });
    expect(first.state.power).toBe(false);
    const second = step(first.state, 'RIGHT');
    expect(second.state.player).toMatchObject({ x: 1, y: 0 });
    expect(second.state.crates[1]).toMatchObject({ id: 'b', x: 3, y: 0 });
  });

  it('targetId 不匹配时资源箱停在目标点上但不破碎', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [{ ...resource('box', 1, 0, ['UP']), targetId: 'A' }],
      targetIds: { '2,0': 'B' },
      required: ['box'],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.status).not.toBe('VICTORY');
    expect(result.state.crates[0]).toMatchObject({ id: 'box', x: 2, y: 0 });
    expect(result.state.availableCommands).toEqual([]);
  });

  it('资源箱推进坑会填平且不掉落、不算通关', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'PIT' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0, ['LEFT'])],
      initialCommands: ['RIGHT'],
      required: ['box'],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.state.grid[0][2]).toBe('FILLED_PIT');
    expect(result.state.crates).toHaveLength(0);
    expect(result.state.wastedCrateIds).toEqual(['box']);
    expect(result.state.destroyedCrateIds).toEqual([]);
    expect(result.state.availableCommands).toEqual(['RIGHT']);
    expect(result.status).not.toBe('VICTORY');
  });

  it('填平后的坑可以走上去', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'PIT' })],
      player: { x: 0, y: 0 },
      crates: [{ id: 'rock', type: 'STONE', x: 1, y: 0, drops: [] }],
    });
    const first = step(step(createInitialState(level), 'POWER').state, 'RIGHT');
    const second = step(first.state, 'RIGHT');
    expect(second.state.player).toMatchObject({ x: 2, y: 0 });
    expect(second.status).toBe('READY');
  });

  it('水域不可通行，箱子也推不进去', () => {
    const level = makeLevel({
      tiles: [row(3, { 1: 'WATER' })],
      player: { x: 0, y: 0 },
    });
    expect(step(createInitialState(level), 'RIGHT').state.player).toMatchObject(
      {
        x: 0,
        y: 0,
      },
    );

    const withCrate = makeLevel({
      tiles: [row(3, { 2: 'WATER' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0)],
    });
    const blocked = step(createInitialState(withCrate), 'RIGHT');
    expect(blocked.state.player).toMatchObject({ x: 0, y: 0 });
    expect(blocked.state.crates[0]).toMatchObject({ x: 1, y: 0 });
  });

  it('箱子推进沙地就卡住，只有大力能再推一格', () => {
    const level = makeLevel({
      tiles: [row(4, { 2: 'SAND' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0)],
    });
    const pushed = step(createInitialState(level), 'RIGHT');
    expect(pushed.state.crates[0]).toMatchObject({ x: 2, y: 0 });
    const stuck = step(pushed.state, 'RIGHT');
    expect(stuck.state.player).toMatchObject({ x: 1, y: 0 });
    expect(stuck.state.crates[0]).toMatchObject({ x: 2, y: 0 });

    const freed = step(step(stuck.state, 'POWER').state, 'RIGHT');
    expect(freed.state.crates[0]).toMatchObject({ x: 3, y: 0 });
    expect(freed.state.power).toBe(false);
  });

  it('传送门对玩家和箱子都生效，出口被占时进不去', () => {
    const portal = { id: 'p', a: { x: 2, y: 0 }, b: { x: 4, y: 0 } };
    const level = makeLevel({
      tiles: [row(5)],
      player: { x: 0, y: 0 },
      portals: [portal],
    });
    const first = step(createInitialState(level), 'RIGHT');
    const warped = step(first.state, 'RIGHT');
    expect(warped.state.player).toMatchObject({ x: 4, y: 0 });

    const withCrate = makeLevel({
      tiles: [row(5)],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0)],
      portals: [portal],
    });
    const crateWarped = step(createInitialState(withCrate), 'RIGHT');
    expect(crateWarped.state.crates[0]).toMatchObject({ x: 4, y: 0 });
    expect(crateWarped.state.player).toMatchObject({ x: 1, y: 0 });

    const occupied = makeLevel({
      tiles: [row(5)],
      player: { x: 0, y: 0 },
      crates: [resource('box', 4, 0)],
      portals: [portal],
    });
    const refused = step(createInitialState(occupied), 'RIGHT');
    expect(refused.state.player).toMatchObject({ x: 1, y: 0 });
    expect(refused.state.crates[0]).toMatchObject({ x: 4, y: 0 });
  });

  it('单向通道只允许指定方向进入', () => {
    const level = makeLevel({
      tiles: [row(4)],
      player: { x: 0, y: 0 },
      oneWays: [{ x: 2, y: 0, direction: 'RIGHT' }],
    });
    const forward = step(
      step(createInitialState(level), 'RIGHT').state,
      'RIGHT',
    );
    expect(forward.state.player).toMatchObject({ x: 2, y: 0 });

    const backward = step(forward.state, 'LEFT');
    expect(backward.state.player).toMatchObject({ x: 1, y: 0 });

    const fromFar = makeLevel({
      tiles: [row(4)],
      player: { x: 3, y: 0 },
      oneWays: [{ x: 2, y: 0, direction: 'RIGHT' }],
    });
    expect(
      step(createInitialState(fromFar), 'LEFT').state.player,
    ).toMatchObject({
      x: 3,
      y: 0,
    });
  });

  it('星星在实体停稳时收集，滑行经过不算', () => {
    const walked = makeLevel({
      tiles: [row(3)],
      player: { x: 0, y: 0 },
      stars: [{ id: 's1', x: 1, y: 0 }],
    });
    const stepped = step(createInitialState(walked), 'RIGHT');
    expect(stepped.state.collectedStarIds).toEqual(['s1']);
    expect(stepped.events).toContainEqual({
      type: 'STAR_COLLECTED',
      starId: 's1',
    });
    expect(step(stepped.state, 'LEFT').state.collectedStarIds).toEqual(['s1']);

    const pushed = makeLevel({
      tiles: [row(3)],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0)],
      stars: [{ id: 's2', x: 2, y: 0 }],
    });
    expect(
      step(createInitialState(pushed), 'RIGHT').state.collectedStarIds,
    ).toEqual(['s2']);

    const slid = makeLevel({
      tiles: [row(4, { 1: 'ICE', 2: 'ICE' })],
      player: { x: 0, y: 0 },
      stars: [{ id: 's3', x: 2, y: 0 }],
    });
    const afterSlide = step(createInitialState(slid), 'RIGHT');
    expect(afterSlide.state.player).toMatchObject({ x: 3, y: 0 });
    expect(afterSlide.state.collectedStarIds).toEqual([]);
  });

  it('活塞把箱子推到星星上也能收集', () => {
    const level = makeLevel({
      tiles: [row(4)],
      player: { x: 0, y: 0 },
      crates: [resource('box', 2, 0)],
      stars: [{ id: 's4', x: 3, y: 0 }],
      mechanisms: [
        {
          id: 'piston',
          trigger: { type: 'ONCE_PLATE', x: 1, y: 0 },
          actuator: { type: 'PISTON', x: 2, y: 0, pushDirection: 'RIGHT' },
        },
      ],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.state.crates[0]).toMatchObject({ x: 3, y: 0 });
    expect(result.state.collectedStarIds).toEqual(['s4']);
  });

  it('玩家走入坑判定失败', () => {
    const level = makeLevel({
      tiles: [row(2, { 1: 'PIT' })],
      player: { x: 0, y: 0 },
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.status).toBe('FAILED_FELL_IN_PIT');
    expect(result.state.player).toMatchObject({ x: 1, y: 0 });
  });

  it('箱子压住开关时开门，玩家随后离开开关时关门', () => {
    const level = makeLevel({
      tiles: [row(5), row(5, { 0: 'WALL', 1: 'WALL', 2: 'WALL', 4: 'WALL' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 2, 0)],
      mechanisms: [
        {
          id: 'gate',
          trigger: { type: 'HOLD_BUTTON', x: 3, y: 0 },
          actuator: { type: 'GATE', x: 4, y: 0 },
        },
      ],
    });
    let state = createInitialState(level);
    expect(state.mechanismActive.gate).toBe(false);
    state = step(state, 'RIGHT').state;
    state = step(state, 'RIGHT').state;
    expect(state.crates[0]).toMatchObject({ x: 3, y: 0 });
    expect(state.mechanismActive.gate).toBe(true);
    state = step(state, 'RIGHT').state;
    expect(state.player).toMatchObject({ x: 3, y: 0 });
    expect(state.crates[0]).toMatchObject({ x: 4, y: 0 });
    expect(state.mechanismActive.gate).toBe(true);
    const left = step(state, 'DOWN');
    expect(left.state.player).toMatchObject({ x: 3, y: 1 });
    expect(left.state.mechanismActive.gate).toBe(false);
  });

  it('门从开到关时挤碎门上的资源箱并掉落指令', () => {
    const level = makeLevel({
      tiles: [row(3), row(3)],
      player: { x: 0, y: 0 },
      crates: [resource('box', 2, 0, ['DOWN'])],
      mechanisms: [
        {
          id: 'gate',
          trigger: { type: 'HOLD_BUTTON', x: 0, y: 0 },
          actuator: { type: 'GATE', x: 2, y: 0 },
        },
      ],
      initialCommands: ['DOWN'],
      required: ['later'],
    });
    const opened = createInitialState(level);
    expect(opened.mechanismActive.gate).toBe(true);
    const result = step(opened, 'DOWN');
    expect(result.state.crates).toHaveLength(0);
    expect(result.state.destroyedCrateIds).toEqual(['box']);
    expect(result.state.availableCommands).toEqual(['DOWN', 'DOWN']);
    expect(result.events).toContainEqual({
      type: 'CRATE_DESTROYED',
      crateId: 'box',
      reason: 'GATE_SQUEEZE',
      drops: ['DOWN'],
    });
    expect(result.status).toBe('PAUSED_FOR_INPUT');
  });

  it('玩家走进正在关闭的门则失败', () => {
    const level = makeLevel({
      tiles: [row(2)],
      player: { x: 0, y: 0 },
      mechanisms: [
        {
          id: 'gate',
          trigger: { type: 'HOLD_BUTTON', x: 0, y: 0 },
          actuator: { type: 'GATE', x: 1, y: 0 },
        },
      ],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.status).toBe('FAILED_CRUSHED_BY_GATE');
  });

  it('关闭的门和墙一样挡住移动', () => {
    const level = makeLevel({
      tiles: [row(3)],
      player: { x: 0, y: 0 },
      mechanisms: [
        {
          id: 'gate',
          trigger: { type: 'HOLD_BUTTON', x: 2, y: 0 },
          actuator: { type: 'GATE', x: 1, y: 0 },
        },
      ],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.state.player).toMatchObject({ x: 0, y: 0 });
  });

  it('活塞上升沿把箱子推进目标点', () => {
    const level = makeLevel({
      tiles: [row(5, { 4: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 3, 0, ['UP'])],
      mechanisms: [
        {
          id: 'piston',
          trigger: { type: 'ONCE_PLATE', x: 1, y: 0 },
          actuator: { type: 'PISTON', x: 3, y: 0, pushDirection: 'RIGHT' },
        },
      ],
      required: ['box'],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.status).toBe('VICTORY');
    expect(result.state.player).toMatchObject({ x: 1, y: 0 });
    expect(result.state.crates).toHaveLength(0);
    expect(result.state.availableCommands).toEqual(['UP']);
  });

  it('活塞把箱子推进坑时填平且不掉落', () => {
    const level = makeLevel({
      tiles: [row(5, { 4: 'PIT' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 3, 0, ['UP'])],
      mechanisms: [
        {
          id: 'piston',
          trigger: { type: 'ONCE_PLATE', x: 1, y: 0 },
          actuator: { type: 'PISTON', x: 3, y: 0, pushDirection: 'RIGHT' },
        },
      ],
      initialCommands: ['RIGHT'],
      required: ['box'],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.state.grid[0][4]).toBe('FILLED_PIT');
    expect(result.state.wastedCrateIds).toEqual(['box']);
    expect(result.state.availableCommands).toEqual(['RIGHT']);
    expect(result.status).not.toBe('VICTORY');
  });

  it('远程破箱器在上升沿摧毁孤岛资源箱并掉落指令', () => {
    const level = makeLevel({
      tiles: [row(2), row(5)],
      player: { x: 0, y: 0 },
      crates: [resource('box', 4, 1, ['LEFT'])],
      mechanisms: [
        {
          id: 'crusher',
          trigger: { type: 'ONCE_PLATE', x: 1, y: 0 },
          actuator: { type: 'REMOTE_CRUSHER', x: 4, y: 1 },
        },
      ],
      required: ['box'],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.status).toBe('VICTORY');
    expect(result.state.crates).toHaveLength(0);
    expect(result.state.availableCommands).toEqual(['LEFT']);
  });

  it('破箱后可以暂停，连续执行则能一路打到胜利', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'TARGET_CRUSH' }), row(3, { 2: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [
        resource('first', 1, 0, ['LEFT', 'DOWN', 'RIGHT']),
        resource('second', 1, 1, ['WAIT']),
      ],
      initialCommands: ['RIGHT'],
      required: ['first', 'second'],
    });
    const commands: CommandType[] = ['RIGHT', 'LEFT', 'DOWN', 'RIGHT'];
    const paused = runCommands(
      createInitialState(level),
      commands,
      'pause-on-drop',
    );
    expect(paused.status).toBe('PAUSED_FOR_INPUT');
    expect(paused.state.destroyedCrateIds).toEqual(['first']);
    expect(paused.state.availableCommands).toEqual([
      'RIGHT',
      'LEFT',
      'DOWN',
      'RIGHT',
    ]);

    const won = runCommands(createInitialState(level), commands, 'continuous');
    expect(won.status).toBe('VICTORY');
    expect(won.state.destroyedCrateIds).toEqual(['first', 'second']);
    expect(won.state.bonusDestroyed).toBe(0);
  });

  it('冰面把箱子滑进目标点后破碎', () => {
    const level = makeLevel({
      tiles: [row(5, { 2: 'ICE', 3: 'ICE', 4: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [resource('box', 1, 0, ['UP'])],
      required: ['box'],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.status).toBe('VICTORY');
    expect(result.state.player).toMatchObject({ x: 1, y: 0 });
    expect(result.state.crates).toHaveLength(0);
  });

  it('账本里没有当前指令时停止且不执行它', () => {
    const level = makeLevel({
      tiles: [row(4)],
      player: { x: 0, y: 0 },
      initialCommands: ['RIGHT'],
      required: ['missing'],
    });
    const result = replay(level, [['RIGHT', 'RIGHT']]);
    expect(result.status).toBe('OUT_OF_COMMANDS');
    expect(result.state.player).toMatchObject({ x: 1, y: 0 });
    expect(result.stepsConsumed).toBe(1);
  });

  it('支线箱破碎计入奖励，但不替代主线胜利', () => {
    const level = makeLevel({
      tiles: [row(3, { 2: 'TARGET_CRUSH' })],
      player: { x: 0, y: 0 },
      crates: [{ id: 'star', type: 'BONUS', x: 1, y: 0, drops: ['WAIT'] }],
      bonus: ['star'],
      required: ['main'],
    });
    const result = step(createInitialState(level), 'RIGHT');
    expect(result.status).toBe('PAUSED_FOR_INPUT');
    expect(result.state.destroyedCrateIds).toEqual(['star']);
    expect(result.state.bonusDestroyed).toBe(1);
    expect(result.state.availableCommands).toEqual(['WAIT']);
  });
});
