import * as THREE from 'three';
import type { GameState } from '../../src/types/game.ts';
import type { BoardView } from './board.ts';
import { paint, solid } from './kit.ts';
import { PALETTE } from './palette.ts';

let starGeometry: THREE.BufferGeometry | null = null;

function starShape(): THREE.BufferGeometry {
  if (starGeometry) return starGeometry;
  const shape = new THREE.Shape();
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? 0.26 : 0.11;
    const angle = (index / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  starGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 2,
  });
  starGeometry.center();
  return starGeometry;
}

interface StarView {
  mesh: THREE.Mesh;
  phase: number;
  onCrate: boolean;
}

/** 地图上的星星：浮在格子上方转，藏在箱子里的会跟着箱子走 */
export class StarsView {
  readonly group = new THREE.Group();
  private readonly views = new Map<string, StarView>();

  sync(state: GameState, board: BoardView): void {
    const alive = new Set<string>();
    for (const star of state.stars) {
      if (state.collectedStarIds.includes(star.id)) continue;
      alive.add(star.id);
      const crate = star.crateId
        ? state.crates.find((item) => item.id === star.crateId)
        : undefined;
      if (star.crateId && !crate) continue;
      const cell = crate ?? star;
      const position = board.toWorld(cell.x, cell.y);
      const height = crate ? 1.25 : 0.62;
      const existing = this.views.get(star.id);
      if (existing) {
        existing.mesh.position.set(position.x, height, position.z);
        continue;
      }
      const mesh = solid(
        starShape(),
        paint({
          color: PALETTE.gold,
          roughness: 0.3,
          clearcoat: 0.8,
          emissive: PALETTE.gold,
          emissiveIntensity: 0.35,
        }),
        position.x,
        height,
        position.z,
      );
      this.views.set(star.id, {
        mesh,
        phase: this.views.size * 1.3,
        onCrate: Boolean(crate),
      });
      this.group.add(mesh);
    }
    for (const [id, view] of [...this.views]) {
      if (alive.has(id)) continue;
      this.group.remove(view.mesh);
      this.views.delete(id);
    }
  }

  update(time: number): void {
    for (const view of this.views.values()) {
      view.mesh.rotation.y = time * 1.6 + view.phase;
      const base = view.onCrate ? 1.25 : 0.62;
      view.mesh.position.y = base + Math.sin(time * 2.4 + view.phase) * 0.08;
    }
  }

  clear(): void {
    this.group.clear();
    this.views.clear();
  }
}
