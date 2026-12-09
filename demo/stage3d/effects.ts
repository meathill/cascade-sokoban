import * as THREE from 'three';
import type { CommandType } from '../../src/types/game.ts';
import { ball, roundedBox } from './kit.ts';
import { PALETTE } from './palette.ts';
import { tokenChip } from './tokens.ts';

interface Particle {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  life: number;
  gravity: number;
  scale: number;
  grow: number;
  fade: boolean;
}

interface FlyingToken {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  age: number;
  life: number;
}

interface SpawnOptions {
  life: number;
  gravity: number;
  scale: number;
  grow?: number;
  fade?: boolean;
  spin?: number;
}

const CONFETTI = [
  '#ff6b81',
  '#ffd447',
  '#4dabf7',
  '#51cf66',
  '#b46bff',
  '#ff9f43',
];

export class Effects {
  readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly pool: Particle[] = [];
  private readonly flying: FlyingToken[] = [];

  burst(
    origin: THREE.Vector3,
    color: string,
    count: number,
    power = 2.6,
  ): void {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = power * (0.45 + Math.random() * 0.75);
      this.spawn(
        ball(0.09, 12, 8),
        color,
        origin,
        {
          x: Math.cos(angle) * speed,
          y: 1.6 + Math.random() * 2.4,
          z: Math.sin(angle) * speed,
        },
        {
          life: 0.5 + Math.random() * 0.3,
          gravity: 7,
          scale: 0.7 + Math.random() * 0.9,
        },
      );
    }
  }

  dust(origin: THREE.Vector3): void {
    for (let index = 0; index < 6; index += 1) {
      const angle = (index / 6) * Math.PI * 2 + Math.random() * 0.5;
      this.spawn(
        ball(0.07, 10, 8),
        '#ffffff',
        origin,
        {
          x: Math.cos(angle) * 1.1,
          y: 0.5,
          z: Math.sin(angle) * 1.1,
        },
        {
          life: 0.36,
          gravity: 0.6,
          scale: 0.8,
          grow: 1.6,
          fade: true,
        },
      );
    }
  }

  confetti(origin: THREE.Vector3, count: number): void {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 3.2;
      const color = CONFETTI[index % CONFETTI.length] ?? PALETTE.white;
      this.spawn(
        roundedBox(0.14, 0.03, 0.09, 0.012, 2),
        color,
        origin,
        {
          x: Math.cos(angle) * speed,
          y: 4 + Math.random() * 3.5,
          z: Math.sin(angle) * speed,
        },
        {
          life: 1.3 + Math.random() * 0.7,
          gravity: 6.5,
          scale: 1,
          fade: true,
          spin: 9,
        },
      );
    }
  }

  /** 礼花：球形爆开的一团彩色粒子 */
  firework(origin: THREE.Vector3, color: string): void {
    const count = 54;
    for (let index = 0; index < count; index += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 3.2 + Math.random() * 1.8;
      this.spawn(
        ball(0.09, 12, 8),
        color,
        origin,
        {
          x: Math.sin(phi) * Math.cos(theta) * speed,
          y: Math.cos(phi) * speed + 1.2,
          z: Math.sin(phi) * Math.sin(theta) * speed,
        },
        {
          life: 0.9 + Math.random() * 0.5,
          gravity: 2.4,
          scale: 1.25,
          fade: true,
        },
      );
    }
  }

  tokens(origin: THREE.Vector3, commands: CommandType[]): void {
    commands.forEach((command, index) => {
      const mesh = tokenChip(command, 0.15);
      mesh.position.copy(origin).setY(0.55);
      const spread = (index - (commands.length - 1) / 2) * 0.9;
      this.group.add(mesh);
      this.flying.push({
        mesh,
        velocity: new THREE.Vector3(spread, 3.4 + Math.random() * 0.6, -0.4),
        age: 0,
        life: 1.05,
      });
    });
  }

  update(dt: number): void {
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index];
      if (!particle) continue;
      particle.age += dt;
      const progress = particle.age / particle.life;
      if (progress >= 1) {
        this.group.remove(particle.mesh);
        this.particles.splice(index, 1);
        this.pool.push(particle);
        continue;
      }
      particle.velocity.y -= particle.gravity * dt;
      particle.mesh.position.addScaledVector(particle.velocity, dt);
      particle.mesh.rotation.x += particle.spin.x * dt;
      particle.mesh.rotation.y += particle.spin.y * dt;
      particle.mesh.rotation.z += particle.spin.z * dt;
      const scale = particle.grow
        ? particle.scale * (1 + particle.grow * progress)
        : particle.scale * (1 - progress * 0.75);
      particle.mesh.scale.setScalar(Math.max(0.01, scale));
      if (particle.fade) particle.material.opacity = 1 - progress * progress;
    }

    for (let index = this.flying.length - 1; index >= 0; index -= 1) {
      const token = this.flying[index];
      if (!token) continue;
      token.age += dt;
      const progress = token.age / token.life;
      if (progress >= 1) {
        this.group.remove(token.mesh);
        this.flying.splice(index, 1);
        continue;
      }
      token.velocity.y -= 5.5 * dt;
      token.mesh.position.addScaledVector(token.velocity, dt);
      token.mesh.rotation.y += dt * 7;
      const pop =
        progress < 0.2 ? progress / 0.2 : 1 - Math.max(0, progress - 0.7) / 0.3;
      token.mesh.scale.setScalar(Math.max(0.01, pop * 1.25));
    }
  }

  clear(): void {
    for (const particle of this.particles) {
      this.group.remove(particle.mesh);
      this.pool.push(particle);
    }
    this.particles.length = 0;
    for (const token of this.flying) this.group.remove(token.mesh);
    this.flying.length = 0;
  }

  private spawn(
    geometry: THREE.BufferGeometry,
    color: string,
    origin: THREE.Vector3,
    velocity: { x: number; y: number; z: number },
    options: SpawnOptions,
  ): Particle {
    let particle = this.pool.pop();
    if (!particle) {
      const material = new THREE.MeshStandardMaterial({
        roughness: 0.55,
        transparent: true,
      });
      const mesh = new THREE.Mesh(ball(0.09, 12, 8), material);
      mesh.castShadow = true;
      particle = {
        mesh,
        material,
        velocity: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        age: 0,
        life: 1,
        gravity: 0,
        scale: 1,
        grow: 0,
        fade: false,
      };
    }
    particle.mesh.geometry = geometry;
    particle.material.color.set(color);
    particle.material.emissive.set('#000000');
    particle.material.emissiveIntensity = 0;
    particle.material.opacity = 1;
    particle.mesh.position.copy(origin).setY(origin.y + 0.3);
    particle.mesh.rotation.set(0, 0, 0);
    particle.mesh.scale.setScalar(options.scale);
    particle.velocity.set(velocity.x, velocity.y, velocity.z);
    const spin = options.spin ?? 0;
    particle.spin.set(
      (Math.random() - 0.5) * spin,
      (Math.random() - 0.5) * spin,
      (Math.random() - 0.5) * spin,
    );
    particle.age = 0;
    particle.life = options.life;
    particle.gravity = options.gravity;
    particle.scale = options.scale;
    particle.grow = options.grow ?? 0;
    particle.fade = options.fade ?? false;
    this.group.add(particle.mesh);
    this.particles.push(particle);
    return particle;
  }
}
