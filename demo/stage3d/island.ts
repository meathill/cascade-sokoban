import * as THREE from 'three';
import { ball, disc, paint, pill, roundedBox, solid } from './kit.ts';
import { PALETTE } from './palette.ts';

const WATER_Y = -1.15;
const SAND_TOP = -0.7;

function hash(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function waterMaterial(radiusX: number, radiusZ: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRadius: { value: new THREE.Vector2(radiusX, radiusZ) },
      uDeep: { value: new THREE.Color(PALETTE.seaDeep) },
      uShallow: { value: new THREE.Color(PALETTE.seaShallow) },
      uFoam: { value: new THREE.Color(PALETTE.foam) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec2 uRadius;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      varying vec2 vWorld;

      void main() {
        float shore = length(vWorld / uRadius) - 1.0;
        vec3 color = mix(uShallow, uDeep, smoothstep(0.0, 1.6, shore));

        float ring = sin(shore * 16.0 - uTime * 2.4);
        float foam = smoothstep(0.72, 1.0, ring) * smoothstep(1.1, 0.0, shore);
        foam += smoothstep(0.12, 0.0, shore);

        float swell = sin(vWorld.x * 0.9 + uTime * 0.8) * sin(vWorld.y * 0.7 - uTime * 0.6);
        color += swell * 0.035;

        float sparkle = smoothstep(0.985, 1.0, sin(vWorld.x * 3.1 + uTime) * sin(vWorld.y * 2.7 - uTime * 1.3));
        color = mix(color, uFoam, clamp(foam, 0.0, 1.0) * 0.85);
        color += sparkle * 0.25;

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function palm(seed: number): THREE.Group {
  const tree = new THREE.Group();
  const trunk = paint({ color: PALETTE.palmTrunk, roughness: 0.85 });
  let y = 0;
  let lean = 0;
  for (let index = 0; index < 4; index += 1) {
    const segment = solid(
      pill(0.13 - index * 0.015, 0.34),
      trunk,
      lean,
      y + 0.2,
      0,
    );
    segment.rotation.z = -lean * 0.9;
    tree.add(segment);
    y += 0.36;
    lean += 0.07 + hash(seed, index) * 0.05;
  }
  const leaf = paint({ color: PALETTE.palmLeaf, roughness: 0.7 });
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2 + hash(seed, index + 3);
    const frond = solid(ball(0.5), leaf, lean, y + 0.05, 0);
    frond.scale.set(0.32, 0.12, 1);
    frond.position.x += Math.sin(angle) * 0.42;
    frond.position.z += Math.cos(angle) * 0.42;
    frond.rotation.set(0.5, angle, 0, 'YXZ');
    tree.add(frond);
  }
  for (let index = 0; index < 2; index += 1) {
    tree.add(
      solid(
        ball(0.09),
        paint({ color: PALETTE.coconut, roughness: 0.7 }),
        lean + (index === 0 ? 0.1 : -0.08),
        y - 0.06,
        index === 0 ? 0.08 : -0.06,
      ),
    );
  }
  return tree;
}

function rock(seed: number): THREE.Group {
  const group = new THREE.Group();
  const material = paint({ color: PALETTE.rock, roughness: 0.9 });
  const count = 1 + Math.floor(hash(seed, 1) * 2);
  for (let index = 0; index < count; index += 1) {
    const size = 0.35 + hash(seed, index + 2) * 0.35;
    const stone = solid(
      roundedBox(size, size * 0.7, size, size * 0.28, 4),
      material,
      index * 0.4,
      size * 0.3,
      index * 0.2,
    );
    stone.rotation.y = hash(seed, index + 5) * Math.PI;
    group.add(stone);
  }
  return group;
}

function bush(seed: number): THREE.Group {
  const group = new THREE.Group();
  const material = paint({ color: PALETTE.bush, roughness: 0.8 });
  for (let index = 0; index < 3; index += 1) {
    const size = 0.28 + hash(seed, index) * 0.2;
    group.add(
      solid(
        ball(size),
        material,
        (index - 1) * 0.34,
        size * 0.8,
        hash(seed, index + 7) * 0.24,
      ),
    );
  }
  return group;
}

function beachBall(): THREE.Group {
  const group = new THREE.Group();
  group.add(solid(ball(0.3), paint({ color: PALETTE.white, roughness: 0.35 })));
  const band = solid(
    disc(0.305, 0.14, 28),
    paint({ color: PALETTE.target, roughness: 0.35 }),
  );
  group.add(band);
  const cap = solid(
    ball(0.31),
    paint({ color: PALETTE.gold, roughness: 0.35 }),
    0,
    0,
    0,
  );
  cap.scale.set(0.34, 1, 0.34);
  group.add(cap);
  return group;
}

function cloud(seed: number): THREE.Group {
  const group = new THREE.Group();
  const material = paint({ color: PALETTE.cloud, roughness: 1 });
  for (let index = 0; index < 4; index += 1) {
    const size = 0.9 + hash(seed, index) * 0.9;
    const puff = solid(
      ball(size),
      material,
      (index - 1.5) * 1.1,
      hash(seed, index + 4) * 0.4,
      hash(seed, index + 8) * 0.6,
    );
    puff.castShadow = false;
    puff.receiveShadow = false;
    group.add(puff);
  }
  return group;
}

/** 棋盘坐落的海中小岛：海面、沙岛、岛上的摆件和天上的云 */
export class Island {
  readonly group = new THREE.Group();
  private readonly water: THREE.ShaderMaterial;
  private readonly sky = new THREE.Group();
  private readonly palms: THREE.Group[] = [];

  constructor(width: number, height: number, seed: number) {
    const radiusX = (width + 2.6) / 2 + 3.2;
    const radiusZ = (height + 2.6) / 2 + 3.2;

    const profile = [
      new THREE.Vector2(0.001, SAND_TOP),
      new THREE.Vector2(0.72, SAND_TOP),
      new THREE.Vector2(0.86, SAND_TOP - 0.12),
      new THREE.Vector2(0.96, SAND_TOP - 0.32),
      new THREE.Vector2(1.04, WATER_Y - 0.05),
    ];
    const sand = solid(
      new THREE.LatheGeometry(profile, 56),
      paint({ color: PALETTE.sand, roughness: 0.95 }),
    );
    sand.scale.set(radiusX, 1, radiusZ);
    sand.castShadow = false;
    this.group.add(sand);

    this.water = waterMaterial(radiusX, radiusZ);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), this.water);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = WATER_Y;
    this.group.add(sea);

    const inner = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      paint({ color: PALETTE.sandWet, roughness: 0.8 }),
    );
    inner.rotation.x = -Math.PI / 2;
    inner.scale.set(radiusX * 0.99, radiusZ * 0.99, 1);
    inner.position.y = WATER_Y + 0.02;
    inner.receiveShadow = true;
    this.group.add(inner);

    this.buildProps(width, height, radiusX, radiusZ, seed);
    this.buildSky(seed);
  }

  update(time: number): void {
    this.water.uniforms.uTime.value = time;
    this.sky.rotation.y = time * 0.02;
    for (let index = 0; index < this.palms.length; index += 1) {
      this.palms[index].rotation.z = Math.sin(time * 1.3 + index * 1.7) * 0.035;
    }
  }

  dispose(): void {
    this.water.dispose();
    this.group.clear();
  }

  private buildProps(
    width: number,
    height: number,
    radiusX: number,
    radiusZ: number,
    seed: number,
  ): void {
    const halfWidth = (width + 2.6) / 2 + 0.5;
    const halfDepth = (height + 2.6) / 2 + 0.5;
    const count = 11;
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * Math.PI * 2 + hash(seed, index) * 0.5;
      const reach = 0.8 + hash(index, seed) * 0.12;
      const x = Math.cos(angle) * radiusX * reach;
      const z = Math.sin(angle) * radiusZ * reach;
      if (Math.abs(x) < halfWidth && Math.abs(z) < halfDepth) continue;
      const kind = index % 4;
      const prop =
        kind === 0
          ? palm(seed + index)
          : kind === 1
            ? rock(seed + index)
            : kind === 2
              ? bush(seed + index)
              : beachBall();
      prop.position.set(x, SAND_TOP - 0.06, z);
      prop.rotation.y = hash(seed, index + 11) * Math.PI * 2;
      this.group.add(prop);
      if (kind === 0) this.palms.push(prop);
    }
  }

  private buildSky(seed: number): void {
    for (let index = 0; index < 7; index += 1) {
      const angle = (index / 7) * Math.PI * 2 + hash(seed, index + 20);
      const distance = 20 + hash(index, seed + 3) * 14;
      const puff = cloud(seed + index);
      puff.position.set(
        Math.cos(angle) * distance,
        6 + hash(seed, index + 30) * 5,
        Math.sin(angle) * distance,
      );
      puff.scale.setScalar(1.2 + hash(index, seed + 9) * 1.2);
      this.sky.add(puff);
    }
    this.group.add(this.sky);
  }
}
