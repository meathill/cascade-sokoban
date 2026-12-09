import * as THREE from 'three';
import type { Direction, MechanismLink } from '../../src/types/game.ts';
import type { BoardView } from './board.ts';
import { disc, freshPaint, paint, ring, roundedBox, solid } from './kit.ts';
import { PALETTE } from './palette.ts';
import { damp, easeInOutCubic, easeOutCubic } from './tween.ts';

export interface MechanismView {
  readonly id: string;
  readonly group: THREE.Group;
  setActive(active: boolean, animate: boolean): void;
  update(dt: number, time: number): void;
}

const DELTA: Record<Direction, { x: number; y: number }> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

const TRIGGER_COLOR = {
  HOLD_BUTTON: PALETTE.holdButton,
  ONCE_PLATE: PALETTE.oncePlate,
} as const;

const GATE_CLOSED_Y = 0.36;
const GATE_TRAVEL = 0.78;
const CRUSHER_HOVER_Y = 1.5;
const CRUSHER_TRAVEL = 1.0;
const PISTON_REACH = 0.34;
const PISTON_BACK = 0.42;

let arrowShape: THREE.BufferGeometry | null = null;

function arrowGeometry(): THREE.BufferGeometry {
  if (arrowShape) return arrowShape;
  const shape = new THREE.Shape();
  shape.moveTo(0.3, 0);
  shape.lineTo(-0.05, 0.26);
  shape.lineTo(-0.05, 0.1);
  shape.lineTo(-0.3, 0.1);
  shape.lineTo(-0.3, -0.1);
  shape.lineTo(-0.05, -0.1);
  shape.lineTo(-0.05, -0.26);
  shape.closePath();
  arrowShape = new THREE.ShapeGeometry(shape);
  return arrowShape;
}

class Mechanism implements MechanismView {
  readonly id: string;
  readonly group = new THREE.Group();
  private readonly kind: MechanismLink['actuator']['type'];
  private readonly direction: { x: number; y: number };
  private readonly triggerCap: THREE.Mesh;
  private readonly triggerPaint: THREE.MeshStandardMaterial;
  private readonly linkPaint: THREE.MeshBasicMaterial;
  private readonly mover: THREE.Object3D;
  private active = false;
  private press = 0;
  private open = 0;
  private phase = 1;

  constructor(mechanism: MechanismLink, board: BoardView) {
    this.id = mechanism.id;
    this.kind = mechanism.actuator.type;
    this.direction = DELTA[mechanism.actuator.pushDirection ?? 'RIGHT'];
    const color = TRIGGER_COLOR[mechanism.trigger.type];
    const from = board.toWorld(mechanism.trigger.x, mechanism.trigger.y);
    const to = board.toWorld(mechanism.actuator.x, mechanism.actuator.y);

    const trigger = new THREE.Group();
    trigger.position.copy(from);
    this.triggerPaint = freshPaint({ color, roughness: 0.4, clearcoat: 0.7 });
    if (mechanism.trigger.type === 'HOLD_BUTTON') {
      trigger.add(
        solid(
          disc(0.36, 0.05, 36),
          paint({ color: '#c2477f', roughness: 0.6 }),
          0,
          0.025,
          0,
        ),
      );
      this.triggerCap = solid(
        disc(0.28, 0.1, 36),
        this.triggerPaint,
        0,
        0.09,
        0,
      );
    } else {
      trigger.add(
        solid(
          roundedBox(0.74, 0.04, 0.74, 0.02),
          paint({ color: '#1f9c77', roughness: 0.6 }),
          0,
          0.02,
          0,
        ),
      );
      this.triggerCap = solid(
        roundedBox(0.64, 0.07, 0.64, 0.035),
        this.triggerPaint,
        0,
        0.06,
        0,
      );
    }
    trigger.add(this.triggerCap);
    this.group.add(trigger);

    this.linkPaint = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.5,
    });
    const start = from.clone().setY(0.14);
    const end = to.clone().setY(0.14);
    const middle = start
      .clone()
      .lerp(end, 0.5)
      .setY(1.35 + start.distanceTo(end) * 0.08);
    this.group.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.QuadraticBezierCurve3(start, middle, end),
          32,
          0.04,
          10,
        ),
        this.linkPaint,
      ),
    );

    const actuator = new THREE.Group();
    actuator.position.copy(to);
    this.group.add(actuator);
    this.mover = this.buildActuator(actuator);
    this.apply(0);
  }

  private buildActuator(actuator: THREE.Group): THREE.Object3D {
    if (this.kind === 'GATE') {
      actuator.add(
        solid(
          roundedBox(0.98, 0.05, 0.98, 0.03),
          paint({ color: '#c9374d', roughness: 0.6 }),
          0,
          0.025,
          0,
        ),
      );
      const door = solid(
        roundedBox(0.86, 0.72, 0.86, 0.18, 5),
        paint({ color: PALETTE.gate, roughness: 0.5, clearcoat: 0.3 }),
      );
      actuator.add(door);
      return door;
    }

    if (this.kind === 'PISTON') {
      const plate = solid(
        roundedBox(0.18, 0.52, 0.52, 0.07),
        paint({ color: PALETTE.piston, roughness: 0.45, clearcoat: 0.5 }),
      );
      if (this.direction.x === 0) plate.rotation.y = Math.PI / 2;
      plate.position.set(
        -this.direction.x * PISTON_BACK,
        0.28,
        -this.direction.y * PISTON_BACK,
      );
      actuator.add(plate);
      const arrow = new THREE.Mesh(
        arrowGeometry(),
        paint({
          color: PALETTE.piston,
          roughness: 0.5,
          emissive: PALETTE.piston,
          emissiveIntensity: 0.2,
        }),
      );
      arrow.rotation.x = -Math.PI / 2;
      arrow.rotation.z = Math.atan2(-this.direction.y, this.direction.x);
      arrow.position.y = 0.03;
      arrow.receiveShadow = true;
      actuator.add(arrow);
      return plate;
    }

    const marker = solid(
      ring(0.43, 0.03),
      paint({
        color: PALETTE.crusher,
        roughness: 0.5,
        emissive: PALETTE.crusher,
        emissiveIntensity: 0.3,
      }),
      0,
      0.03,
      0,
    );
    marker.rotation.x = Math.PI / 2;
    marker.castShadow = false;
    actuator.add(marker);
    const head = new THREE.Group();
    head.add(
      solid(
        roundedBox(0.72, 0.5, 0.72, 0.16, 5),
        paint({ color: PALETTE.crusher, roughness: 0.5, clearcoat: 0.3 }),
      ),
    );
    head.add(
      solid(
        roundedBox(0.76, 0.12, 0.76, 0.05),
        paint({ color: PALETTE.crusherBand, roughness: 0.55 }),
        0,
        -0.22,
        0,
      ),
    );
    actuator.add(head);
    return head;
  }

  setActive(active: boolean, animate: boolean): void {
    const rising = active && !this.active;
    this.active = active;
    if (!animate) {
      this.press = active ? 1 : 0;
      this.open = active ? 1 : 0;
      this.phase = 1;
      this.apply(0);
      return;
    }
    if (rising) this.phase = 0;
  }

  update(dt: number, time: number): void {
    this.press = damp(this.press, this.active ? 1 : 0, 18, dt);
    this.open = damp(this.open, this.active ? 1 : 0, 14, dt);
    if (this.phase < 1)
      this.phase = Math.min(1, this.phase + dt / this.kickDuration);
    this.apply(time);
  }

  private get kickDuration(): number {
    return this.kind === 'REMOTE_CRUSHER' ? 0.75 : 0.42;
  }

  private apply(time: number): void {
    this.triggerCap.position.y = 0.09 - this.press * 0.05;
    this.triggerPaint.emissive.copy(this.triggerPaint.color);
    this.triggerPaint.emissiveIntensity = 0.1 + this.press * 0.55;
    this.linkPaint.opacity = 0.55 + this.press * 0.45;

    if (this.kind === 'GATE') {
      this.mover.position.y = GATE_CLOSED_Y - this.open * GATE_TRAVEL;
      return;
    }
    if (this.kind === 'PISTON') {
      const reach = Math.sin(Math.PI * this.phase) * PISTON_REACH;
      this.mover.position.x =
        -this.direction.x * PISTON_BACK + this.direction.x * reach;
      this.mover.position.z =
        -this.direction.y * PISTON_BACK + this.direction.y * reach;
      return;
    }
    const down =
      this.phase < 0.18
        ? easeOutCubic(this.phase / 0.18)
        : this.phase < 0.42
          ? 1
          : 1 - easeInOutCubic((this.phase - 0.42) / 0.58);
    const bob = this.phase >= 1 ? Math.sin(time * 2.2) * 0.05 : 0;
    this.mover.position.y = CRUSHER_HOVER_Y - down * CRUSHER_TRAVEL + bob;
  }
}

export function createMechanismView(
  mechanism: MechanismLink,
  board: BoardView,
): MechanismView {
  return new Mechanism(mechanism, board);
}
