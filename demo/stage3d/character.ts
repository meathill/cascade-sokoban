import * as THREE from 'three';
import type { Direction } from '../../src/types/game.ts';
import { ball, paint, pill, ring, solid } from './kit.ts';
import { PALETTE } from './palette.ts';
import { damp } from './tween.ts';

const YAW: Record<Direction, number> = {
  DOWN: 0,
  RIGHT: Math.PI / 2,
  UP: Math.PI,
  LEFT: -Math.PI / 2,
};

const HEAD_Y = 0.62;

export class CharacterView {
  readonly root = new THREE.Group();
  private readonly yaw = new THREE.Group();
  private readonly squash = new THREE.Group();
  private readonly body: THREE.Mesh;
  private readonly head = new THREE.Group();
  private readonly eyes: THREE.Group[] = [];
  private readonly arms: THREE.Mesh[] = [];
  private readonly ears: THREE.Mesh[] = [];
  private targetYaw = 0;
  private isCelebrating = false;

  constructor() {
    this.root.add(this.yaw);
    this.yaw.add(this.squash);

    const fur = paint({
      color: PALETTE.player,
      roughness: 0.78,
      sheen: 0.35,
      sheenColor: '#ffb070',
    });
    const belly = paint({
      color: PALETTE.playerBelly,
      roughness: 0.85,
      sheen: 0.2,
      sheenColor: '#ffffff',
    });
    const dark = paint({ color: PALETTE.playerDark, roughness: 0.3 });
    const blush = paint({ color: PALETTE.blush, roughness: 0.9, opacity: 0.7 });

    this.body = solid(ball(0.26), fur, 0, 0.27, 0);
    this.body.scale.set(1.1, 1, 1);
    this.squash.add(this.body);
    const tummy = solid(ball(0.2), belly, 0, 0.25, 0.11);
    tummy.scale.set(1, 0.95, 0.72);
    this.squash.add(tummy);

    const scarf = solid(
      ring(0.2, 0.055),
      paint({ color: PALETTE.scarf, roughness: 0.6 }),
      0,
      0.44,
      0,
    );
    scarf.rotation.x = Math.PI / 2;
    this.squash.add(scarf);

    for (const side of [-1, 1]) {
      const arm = solid(pill(0.065, 0.12), fur, side * 0.3, 0.3, 0.03);
      arm.rotation.z = side * 0.6;
      this.arms.push(arm);
      this.squash.add(arm);

      const foot = solid(pill(0.08, 0.08), fur, side * 0.14, 0.08, 0.08);
      foot.rotation.x = Math.PI / 2;
      this.squash.add(foot);
    }

    this.squash.add(solid(ball(0.09), fur, 0, 0.2, -0.28));
    this.squash.add(solid(ball(0.06), belly, 0, 0.26, -0.35));

    this.head.position.set(0, HEAD_Y, 0.02);
    this.squash.add(this.head);
    const skull = solid(ball(0.29), fur);
    skull.scale.set(1.08, 0.95, 1);
    this.head.add(skull);
    const muzzle = solid(ball(0.12), belly, 0, -0.07, 0.22);
    muzzle.scale.set(1.2, 0.8, 0.8);
    this.head.add(muzzle);
    this.head.add(solid(ball(0.036), dark, 0, -0.03, 0.32));

    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(side * 0.12, 0.05, 0.2);
      eye.add(
        solid(ball(0.075), paint({ color: PALETTE.white, roughness: 0.2 })),
      );
      eye.add(solid(ball(0.046), dark, 0, 0, 0.055));
      eye.add(
        solid(
          ball(0.016),
          paint({
            color: PALETTE.white,
            roughness: 0.2,
            emissive: PALETTE.white,
            emissiveIntensity: 0.7,
          }),
          -side * 0.015,
          0.025,
          0.09,
        ),
      );
      this.eyes.push(eye);
      this.head.add(eye);

      const cheek = solid(ball(0.055), blush, side * 0.2, -0.06, 0.16);
      cheek.scale.set(1, 0.6, 0.4);
      cheek.castShadow = false;
      this.head.add(cheek);

      const ear = solid(ball(0.11), fur, side * 0.2, 0.24, -0.02);
      this.ears.push(ear);
      this.head.add(ear);
      const inner = solid(ball(0.066), blush, side * 0.2, 0.24, 0.04);
      inner.castShadow = false;
      this.head.add(inner);
    }
  }

  setFacing(direction: Direction, instant: boolean): void {
    this.targetYaw = YAW[direction];
    if (instant) this.yaw.rotation.y = this.targetYaw;
  }

  /** 1 为正常；>1 拉长，<1 压扁，体积大致守恒 */
  setSquash(value: number): void {
    const side = 1 / Math.sqrt(Math.max(0.05, value));
    this.squash.scale.set(side, value, side);
  }

  celebrate(active: boolean): void {
    this.isCelebrating = active;
    if (!active) this.root.position.y = 0;
  }

  update(time: number, dt: number): void {
    const breath = Math.sin(time * 2.6) * 0.025;
    this.body.scale.set(1.1 - breath * 0.5, 1 + breath, 1 - breath * 0.5);
    this.head.position.y = HEAD_Y + breath * 0.5;

    const blink = time % 3.4 > 3.25 ? 0.12 : 1;
    for (const eye of this.eyes) eye.scale.y = damp(eye.scale.y, blink, 30, dt);

    const wiggle = Math.sin(time * 5.2) * 0.07;
    this.ears[0]?.rotation.set(0, 0, wiggle);
    this.ears[1]?.rotation.set(0, 0, -wiggle);

    const cheer = this.isCelebrating ? Math.abs(Math.sin(time * 7)) : 0;
    this.arms[0]?.rotation.set(0, 0, -0.6 - cheer * 1.5);
    this.arms[1]?.rotation.set(0, 0, 0.6 + cheer * 1.5);
    if (this.isCelebrating) this.root.position.y = cheer * 0.26;

    let delta = this.targetYaw - this.yaw.rotation.y;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    this.yaw.rotation.y += delta * (1 - Math.exp(-18 * dt));
  }
}
