import * as THREE from 'three';
import type {
  CommandType,
  Crate,
  Direction,
  GameEvent,
  GameState,
  LevelConfig,
} from '../../src/types/game.ts';
import type { BoardView } from './board.ts';
import { CharacterView } from './character.ts';
import { type CrateView, createCrate } from './crate.ts';
import type { Effects } from './effects.ts';
import { createMechanismView, type MechanismView } from './mechanism.ts';
import { PALETTE, TARGET_COLORS } from './palette.ts';
import {
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  type Tweens,
} from './tween.ts';

const DELTA: Record<Direction, { x: number; y: number }> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

/** 角色、箱子、机关的表现层：对比上一帧状态，播放补间动画 */
export class Actors {
  readonly group = new THREE.Group();
  readonly mechanismGroup = new THREE.Group();
  /** 角色当前所在的世界坐标，相机据此决定是否跟随 */
  readonly focus = new THREE.Vector3();
  private board: BoardView | null = null;
  private player: CharacterView | null = null;
  private readonly crates = new Map<string, CrateView>();
  private readonly crateCells = new Map<string, { x: number; y: number }>();
  private readonly mechanisms = new Map<string, MechanismView>();
  private readonly targetOrder = new Map<string, number>();
  private playerCell = { x: 0, y: 0 };

  constructor(
    private readonly tweens: Tweens,
    private readonly effects: Effects,
  ) {}

  load(board: BoardView, level: LevelConfig, state: GameState): void {
    this.board = board;
    this.group.clear();
    this.mechanismGroup.clear();
    this.crates.clear();
    this.crateCells.clear();
    this.mechanisms.clear();
    this.targetOrder.clear();
    [...new Set(Object.values(level.grid.targetIds ?? {}))]
      .sort()
      .forEach((id, index) => {
        this.targetOrder.set(id, index);
      });
    for (const mechanism of level.mechanisms) {
      const view = createMechanismView(mechanism, board);
      this.mechanisms.set(mechanism.id, view);
      this.mechanismGroup.add(view.group);
    }
    this.player = new CharacterView();
    this.group.add(this.player.root);
    this.playerCell = { x: state.player.x, y: state.player.y };
  }

  sync(
    state: GameState,
    events: GameEvent[],
    instant: boolean,
    command: CommandType | undefined,
  ): void {
    for (const mechanism of state.mechanisms) {
      this.mechanisms
        .get(mechanism.id)
        ?.setActive(Boolean(state.mechanismActive[mechanism.id]), !instant);
    }
    this.syncCrates(state, events, instant);
    this.syncPlayer(state, events, instant, command);
  }

  update(dt: number, time: number): void {
    this.player?.update(time, dt);
    for (const view of this.mechanisms.values()) view.update(dt, time);
  }

  private accentFor(crate: Crate): string {
    if (!crate.targetId) return PALETTE.resourceBand;
    const order = this.targetOrder.get(crate.targetId) ?? 0;
    return TARGET_COLORS[order % TARGET_COLORS.length];
  }

  private syncCrates(
    state: GameState,
    events: GameEvent[],
    instant: boolean,
  ): void {
    const board = this.board;
    if (!board) return;
    const alive = new Set<string>();
    for (const crate of state.crates) {
      alive.add(crate.id);
      const from = this.crateCells.get(crate.id);
      let view = this.crates.get(crate.id);
      if (!view) {
        view = createCrate(crate, this.accentFor(crate));
        this.crates.set(crate.id, view);
        this.group.add(view.root);
        view.root.position.copy(board.toWorld(crate.x, crate.y));
      } else if (from && (from.x !== crate.x || from.y !== crate.y)) {
        this.slideCrate(view, board.toWorld(crate.x, crate.y), instant);
      }
      this.crateCells.set(crate.id, { x: crate.x, y: crate.y });
    }
    for (const [id, view] of [...this.crates]) {
      if (alive.has(id)) continue;
      this.retireCrate(id, view, events, state, instant);
    }
  }

  private slideCrate(
    view: CrateView,
    target: THREE.Vector3,
    instant: boolean,
  ): void {
    if (instant) {
      view.root.position.copy(target);
      view.tilt.rotation.set(0, 0, 0);
      return;
    }
    const start = view.root.position.clone();
    const distance = start.distanceTo(target);
    this.tweens.add({
      duration: 0.17 + Math.min(0.3, distance * 0.07),
      ease: easeInOutCubic,
      update: (progress) => {
        view.root.position.lerpVectors(start, target, progress);
        const wobble = Math.sin(progress * Math.PI * 2) * 0.09;
        view.tilt.rotation.z = wobble;
        view.tilt.rotation.x = wobble * 0.6;
      },
      done: () => view.tilt.rotation.set(0, 0, 0),
    });
  }

  private retireCrate(
    id: string,
    view: CrateView,
    events: GameEvent[],
    state: GameState,
    instant: boolean,
  ): void {
    this.crates.delete(id);
    this.crateCells.delete(id);
    const position = view.root.position.clone();
    const destroyed = events.find(
      (event) => event.type === 'CRATE_DESTROYED' && event.crateId === id,
    );
    const wasted = events.find(
      (event) => event.type === 'CRATE_WASTED' && event.crateId === id,
    );
    const remove = (): void => {
      this.group.remove(view.root);
    };

    if (instant || (!destroyed && !wasted)) {
      remove();
      return;
    }
    if (destroyed?.type === 'CRATE_DESTROYED') {
      this.effects.burst(position, view.color, 16, 2.8);
      this.effects.tokens(position, destroyed.drops);
      this.tweens.add({
        duration: 0.12,
        ease: easeOutCubic,
        update: (progress) => view.root.scale.setScalar(1 + progress * 0.22),
        done: remove,
      });
      return;
    }
    const filledPit =
      wasted?.type === 'CRATE_WASTED' &&
      state.grid[wasted.y]?.[wasted.x] === 'FILLED_PIT';
    if (!filledPit) {
      this.effects.burst(position, view.color, 12, 2.2);
      remove();
      return;
    }
    this.effects.dust(position);
    this.tweens.add({
      duration: 0.3,
      ease: easeInOutCubic,
      update: (progress) => {
        view.root.position.y = -progress * 0.62;
        view.root.scale.setScalar(1 - progress * 0.35);
        view.tilt.rotation.z = progress * 0.5;
      },
      done: remove,
    });
  }

  private syncPlayer(
    state: GameState,
    events: GameEvent[],
    instant: boolean,
    command: CommandType | undefined,
  ): void {
    const board = this.board;
    const view = this.player;
    if (!board || !view) return;
    const to = state.player;
    const from = this.playerCell;
    const target = board.toWorld(to.x, to.y);
    view.setFacing(to.facing, instant);

    if (instant) {
      view.root.visible = true;
      view.root.rotation.set(0, 0, 0);
      view.root.scale.setScalar(1);
      view.root.position.copy(target);
      view.setSquash(1);
      view.celebrate(false);
    } else if (from.x !== to.x || from.y !== to.y) {
      this.hopPlayer(view, target);
    } else if (command && command in DELTA) {
      this.bumpPlayer(view, to.facing);
    }
    this.playerCell = { x: to.x, y: to.y };
    this.focus.copy(target);

    for (const event of events) {
      if (event.type === 'PLAYER_FELL') this.dropPlayer(view, target);
      else if (event.type === 'PLAYER_CRUSHED') this.flattenPlayer(view);
      else if (event.type === 'VICTORY') {
        view.celebrate(true);
        this.effects.confetti(target, 60);
      }
    }
  }

  private hopPlayer(view: CharacterView, target: THREE.Vector3): void {
    const start = view.root.position.clone();
    const distance = start.distanceTo(target);
    this.tweens.add({
      duration: 0.2 + Math.min(0.28, distance * 0.07),
      ease: easeInOutCubic,
      update: (progress) => {
        view.root.position.lerpVectors(start, target, progress);
        view.root.position.y =
          Math.sin(Math.PI * progress) * (0.15 + distance * 0.035);
        view.setSquash(1 + Math.sin(Math.PI * progress) * 0.15);
      },
      done: () => {
        view.root.position.copy(target);
        this.effects.dust(target);
        this.tweens.add({
          duration: 0.22,
          ease: easeOutBack,
          update: (progress) => view.setSquash(0.78 + 0.22 * progress),
        });
      },
    });
  }

  private bumpPlayer(view: CharacterView, facing: Direction): void {
    const base = view.root.position.clone();
    const delta = DELTA[facing];
    this.tweens.add({
      duration: 0.2,
      update: (progress) => {
        const offset = Math.sin(Math.PI * progress) * 0.14;
        view.root.position.set(
          base.x + delta.x * offset,
          0,
          base.z + delta.y * offset,
        );
        view.setSquash(1 - Math.sin(Math.PI * progress) * 0.12);
      },
      done: () => {
        view.root.position.copy(base);
        view.setSquash(1);
      },
    });
  }

  private dropPlayer(view: CharacterView, target: THREE.Vector3): void {
    this.tweens.add({
      duration: 0.5,
      delay: 0.12,
      ease: easeInOutCubic,
      update: (progress) => {
        view.root.position.set(target.x, -progress * 1.1, target.z);
        view.root.scale.setScalar(1 - progress * 0.55);
        view.root.rotation.z = progress * 1.4;
      },
      done: () => {
        view.root.visible = false;
      },
    });
  }

  private flattenPlayer(view: CharacterView): void {
    this.tweens.add({
      duration: 0.16,
      delay: 0.05,
      ease: easeOutCubic,
      update: (progress) => view.setSquash(1 - progress * 0.84),
    });
  }
}
