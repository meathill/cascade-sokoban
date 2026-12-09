import * as THREE from 'three';
import type { Direction, LevelConfig, TileType } from '../../src/types/game.ts';
import { ball, disc, paint, ring, roundedBox, solid } from './kit.ts';
import { COMMAND_COLOR, PALETTE, TARGET_COLORS } from './palette.ts';

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const SLAB = 0.2;
const GROUND_Y = -0.7;

function hash(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function isPlayable(tile: TileType | undefined): boolean {
  return tile !== undefined && tile !== 'WALL' && tile !== 'VOID';
}

export class BoardView {
  readonly group = new THREE.Group();
  readonly bounds: Bounds;
  private readonly center: { x: number; y: number };
  private readonly tiles = new Map<
    string,
    { tile: TileType; node: THREE.Object3D }
  >();
  private pulses: THREE.Object3D[] = [];
  private readonly targetIds = new Map<string, string>();
  private readonly targetOrder = new Map<string, number>();

  constructor(level: LevelConfig) {
    this.bounds = computeBounds(level);
    this.center = {
      x: (this.bounds.minX + this.bounds.maxX) / 2,
      y: (this.bounds.minY + this.bounds.maxY) / 2,
    };
    for (const [cell, id] of Object.entries(level.grid.targetIds ?? {})) {
      this.targetIds.set(cell, id);
    }
    [...new Set(this.targetIds.values())].sort().forEach((id, index) => {
      this.targetOrder.set(id, index);
    });

    this.buildTray();
    for (let y = this.bounds.minY - 1; y <= this.bounds.maxY + 1; y += 1) {
      for (let x = this.bounds.minX - 1; x <= this.bounds.maxX + 1; x += 1) {
        const tile = level.grid.tiles[y]?.[x] ?? 'VOID';
        if (tile === 'VOID') continue;
        const onFrame = this.frameDirection(x, y) !== null;
        if (tile === 'WALL' && !onFrame && !this.touchesPlayable(level, x, y))
          continue;
        const node = this.buildTile(x, y, tile);
        this.group.add(node);
        this.tiles.set(cellKey(x, y), { tile, node });
      }
    }
  }

  toWorld(x: number, y: number): THREE.Vector3 {
    return new THREE.Vector3(x - this.center.x, 0, y - this.center.y);
  }

  get width(): number {
    return this.bounds.maxX - this.bounds.minX + 1;
  }

  get height(): number {
    return this.bounds.maxY - this.bounds.minY + 1;
  }

  tileOf(x: number, y: number): TileType | null {
    return this.tiles.get(cellKey(x, y))?.tile ?? null;
  }

  setTile(x: number, y: number, tile: TileType): void {
    const key = cellKey(x, y);
    const current = this.tiles.get(key);
    if (!current || current.tile === tile) return;
    this.group.remove(current.node);
    this.pulses = this.pulses.filter(
      (node) => !current.node.children.includes(node),
    );
    const node = this.buildTile(x, y, tile);
    this.group.add(node);
    this.tiles.set(key, { tile, node });
  }

  update(time: number): void {
    for (let index = 0; index < this.pulses.length; index += 1) {
      const node = this.pulses[index];
      if (!node) continue;
      const scale = 1 + Math.sin(time * 3.2 + index * 1.7) * 0.09;
      node.scale.set(scale, scale, 1);
    }
  }

  dispose(): void {
    this.group.clear();
    this.tiles.clear();
    this.pulses.length = 0;
  }

  /**
   * 外圈围墙按方向染色：粉色一侧永远是「上」，蓝色是「下」，橙色是「左」，绿色是「右」。
   * 这样镜头怎么转，都能靠颜色认出指令图标对应哪边。
   */
  private frameDirection(x: number, y: number): Direction | null {
    const { minX, maxX, minY, maxY } = this.bounds;
    const onNorth = y === minY - 1;
    const onSouth = y === maxY + 1;
    const onWest = x === minX - 1;
    const onEast = x === maxX + 1;
    if ((onNorth || onSouth) && (onWest || onEast)) return null;
    if (onNorth) return 'UP';
    if (onSouth) return 'DOWN';
    if (onWest) return 'LEFT';
    if (onEast) return 'RIGHT';
    return null;
  }

  private touchesPlayable(level: LevelConfig, x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (isPlayable(level.grid.tiles[y + dy]?.[x + dx])) return true;
      }
    }
    return false;
  }

  private buildTray(): void {
    const tray = solid(
      roundedBox(this.width + 2.6, 0.5, this.height + 2.6, 0.28, 5),
      paint({ color: PALETTE.tray, roughness: 0.7 }),
      0,
      GROUND_Y + 0.25,
      0,
    );
    this.group.add(tray);
  }

  private buildTile(x: number, y: number, tile: TileType): THREE.Object3D {
    const node = new THREE.Group();
    node.position.copy(this.toWorld(x, y));
    const checker = (x + y) % 2 === 0;
    if (tile === 'WALL') {
      const height = 0.62 + hash(x, y) * 0.2;
      const frame = this.frameDirection(x, y);
      node.add(
        solid(
          roundedBox(0.96, height, 0.96, 0.18, 5),
          paint({
            color:
              frame !== null
                ? COMMAND_COLOR[frame]
                : checker
                  ? PALETTE.wallA
                  : PALETTE.wallB,
            roughness: 0.62,
          }),
          0,
          -SLAB + height / 2,
          0,
        ),
      );
      return node;
    }
    if (tile === 'WATER') {
      node.add(
        solid(
          roundedBox(0.96, SLAB, 0.96, 0.06),
          paint({ color: PALETTE.pitRim, roughness: 0.8 }),
          0,
          -SLAB - 0.12,
          0,
        ),
      );
      node.add(
        solid(
          roundedBox(0.78, SLAB, 0.78, 0.12),
          paint({
            color: PALETTE.seaShallow,
            roughness: 0.12,
            clearcoat: 1,
          }),
          0,
          -SLAB - 0.2,
          0,
        ),
      );
      return node;
    }
    if (tile === 'PIT') {
      // 托盘顶面在 -SLAB，坑只能在它上面挖：深色坑底 + 四条坑沿
      node.add(
        solid(
          roundedBox(0.96, 0.04, 0.96, 0.02),
          paint({ color: PALETTE.pit, roughness: 0.95 }),
          0,
          -SLAB + 0.02,
          0,
        ),
      );
      const rim = paint({ color: PALETTE.pitRim, roughness: 0.8 });
      const barHeight = 0.16;
      const barY = -SLAB + barHeight / 2;
      for (const side of [-1, 1]) {
        node.add(
          solid(
            roundedBox(0.96, barHeight, 0.1, 0.04),
            rim,
            0,
            barY,
            side * 0.43,
          ),
        );
        node.add(
          solid(
            roundedBox(0.1, barHeight, 0.78, 0.04),
            rim,
            side * 0.43,
            barY,
            0,
          ),
        );
      }
      return node;
    }

    const floorColor =
      tile === 'FILLED_PIT'
        ? PALETTE.filledPit
        : tile === 'ICE'
          ? PALETTE.ice
          : tile === 'SAND'
            ? PALETTE.sand
            : checker
              ? PALETTE.floorA
              : PALETTE.floorB;
    node.add(
      solid(
        roundedBox(0.96, SLAB, 0.96, 0.06),
        tile === 'ICE'
          ? paint({ color: floorColor, roughness: 0.14, clearcoat: 1 })
          : paint({ color: floorColor, roughness: 0.72 }),
        0,
        -SLAB / 2,
        0,
      ),
    );

    if (tile === 'SAND') {
      for (const [dx, dz, size] of [
        [-0.2, -0.15, 0.3],
        [0.22, 0.18, 0.24],
        [-0.1, 0.26, 0.18],
      ] as const) {
        const dune = solid(
          ball(size),
          paint({ color: PALETTE.sandWet, roughness: 0.95 }),
          dx,
          -0.06,
          dz,
        );
        dune.scale.set(1, 0.35, 1);
        node.add(dune);
      }
    }
    if (tile === 'FILLED_PIT') {
      node.add(
        solid(
          roundedBox(0.8, 0.12, 0.8, 0.05),
          paint({ color: PALETTE.resourceBand, roughness: 0.6 }),
          0,
          -0.02,
          0,
        ),
      );
    }
    if (tile === 'TARGET_CRUSH') {
      const id = this.targetIds.get(cellKey(x, y));
      const order = id ? (this.targetOrder.get(id) ?? 0) : 0;
      const color = id
        ? TARGET_COLORS[order % TARGET_COLORS.length]
        : PALETTE.target;
      node.add(
        solid(
          disc(0.3, 0.07, 36),
          paint({ color, roughness: 0.45, clearcoat: 0.6 }),
          0,
          0.035,
          0,
        ),
      );
      const halo = solid(
        ring(0.37, 0.035),
        paint({
          color,
          roughness: 0.4,
          emissive: color,
          emissiveIntensity: 0.35,
        }),
        0,
        0.06,
        0,
      );
      halo.rotation.x = Math.PI / 2;
      halo.castShadow = false;
      node.add(halo);
      this.pulses.push(halo);
    }
    return node;
  }
}

function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

function computeBounds(level: LevelConfig): Bounds {
  let minX = level.grid.width;
  let minY = level.grid.height;
  let maxX = 0;
  let maxY = 0;
  const mark = (x: number, y: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (let y = 0; y < level.grid.height; y += 1) {
    for (let x = 0; x < level.grid.width; x += 1) {
      if (isPlayable(level.grid.tiles[y]?.[x])) mark(x, y);
    }
  }
  for (const mechanism of level.mechanisms) {
    mark(mechanism.trigger.x, mechanism.trigger.y);
    mark(mechanism.actuator.x, mechanism.actuator.y);
  }
  if (minX > maxX) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  return { minX, maxX, minY, maxY };
}
