import * as THREE from 'three';
import type { Crate } from '../../src/types/game.ts';
import { ball, paint, roundedBox, solid } from './kit.ts';
import { PALETTE } from './palette.ts';
import { tokenChip } from './tokens.ts';

export interface CrateView {
  root: THREE.Group;
  tilt: THREE.Group;
  color: string;
}

let starGeometry: THREE.BufferGeometry | null = null;

function starMesh(): THREE.Mesh {
  if (!starGeometry) {
    const shape = new THREE.Shape();
    for (let index = 0; index < 10; index += 1) {
      const radius = index % 2 === 0 ? 0.2 : 0.09;
      const angle = (index / 10) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (index === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    starGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelSize: 0.02,
      bevelThickness: 0.02,
      bevelSegments: 2,
    });
    starGeometry.center();
  }
  return solid(
    starGeometry,
    paint({
      color: PALETTE.bonusBand,
      roughness: 0.3,
      clearcoat: 0.8,
      emissive: PALETTE.bonusBand,
      emissiveIntensity: 0.25,
    }),
    0,
    0.76,
    0,
  );
}

function chipOffsets(count: number): Array<[number, number]> {
  if (count <= 1) return [[0, 0]];
  if (count === 2)
    return [
      [-0.18, 0],
      [0.18, 0],
    ];
  if (count === 3)
    return [
      [0, -0.17],
      [-0.19, 0.14],
      [0.19, 0.14],
    ];
  if (count === 4)
    return [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ];
  const offsets: Array<[number, number]> = [];
  for (let index = 0; index < count; index += 1) {
    const column = index % 3;
    const row = Math.floor(index / 3);
    offsets.push([(column - 1) * 0.22, (row - 0.5) * 0.22]);
  }
  return offsets;
}

export function createCrate(crate: Crate, accent: string): CrateView {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  root.add(tilt);

  if (crate.type === 'STONE') {
    tilt.add(
      solid(
        roundedBox(0.76, 0.58, 0.76, 0.24, 5),
        paint({ color: PALETTE.stoneBody, roughness: 0.82 }),
        0,
        0.29,
        0,
      ),
    );
    const cap = solid(
      ball(0.22),
      paint({ color: PALETTE.stoneBand, roughness: 0.75 }),
      0,
      0.52,
      0,
    );
    cap.scale.set(1.3, 0.55, 1.3);
    tilt.add(cap);
    return { root, tilt, color: PALETTE.stoneBody };
  }

  const isBonus = crate.type === 'BONUS';
  const bodyColor = isBonus ? PALETTE.bonusBody : PALETTE.resourceBody;
  const bandColor = isBonus ? PALETTE.bonusBand : accent;
  tilt.add(
    solid(
      roundedBox(0.74, 0.56, 0.74, 0.14),
      paint({ color: bodyColor, roughness: 0.55 }),
      0,
      0.28,
      0,
    ),
  );
  tilt.add(
    solid(
      roundedBox(0.8, 0.16, 0.8, 0.07),
      paint({ color: bandColor, roughness: 0.5, clearcoat: 0.4 }),
      0,
      0.5,
      0,
    ),
  );

  if (isBonus) {
    tilt.add(starMesh());
    return { root, tilt, color: bodyColor };
  }

  const drops = crate.drops.slice(0, 6);
  const offsets = chipOffsets(drops.length);
  drops.forEach((command, index) => {
    const offset = offsets[index] ?? [0, 0];
    const chip = tokenChip(command, drops.length > 4 ? 0.105 : 0.14);
    chip.position.set(offset[0], 0.615, offset[1]);
    tilt.add(chip);
  });
  return { root, tilt, color: bodyColor };
}
