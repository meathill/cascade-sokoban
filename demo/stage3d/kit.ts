import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const geometries = new Map<string, THREE.BufferGeometry>();
const materials = new Map<string, THREE.Material>();

function cachedGeometry<T extends THREE.BufferGeometry>(
  key: string,
  create: () => T,
): T {
  const hit = geometries.get(key);
  if (hit) return hit as T;
  const geometry = create();
  geometries.set(key, geometry);
  return geometry;
}

export function roundedBox(
  width: number,
  height: number,
  depth: number,
  radius: number,
  segments = 4,
): THREE.BufferGeometry {
  return cachedGeometry(
    `box:${width}:${height}:${depth}:${radius}:${segments}`,
    () => new RoundedBoxGeometry(width, height, depth, segments, radius),
  );
}

export function ball(
  radius: number,
  widthSegments = 28,
  heightSegments = 20,
): THREE.BufferGeometry {
  return cachedGeometry(
    `ball:${radius}:${widthSegments}:${heightSegments}`,
    () => new THREE.SphereGeometry(radius, widthSegments, heightSegments),
  );
}

export function pill(radius: number, length: number): THREE.BufferGeometry {
  return cachedGeometry(
    `pill:${radius}:${length}`,
    () => new THREE.CapsuleGeometry(radius, length, 8, 20),
  );
}

export function disc(
  radius: number,
  height: number,
  segments = 32,
): THREE.BufferGeometry {
  return cachedGeometry(
    `disc:${radius}:${height}:${segments}`,
    () => new THREE.CylinderGeometry(radius, radius, height, segments),
  );
}

export function ring(radius: number, tube: number): THREE.BufferGeometry {
  return cachedGeometry(
    `ring:${radius}:${tube}`,
    () => new THREE.TorusGeometry(radius, tube, 12, 40),
  );
}

export interface ToyPaint {
  color: string;
  roughness?: number;
  clearcoat?: number;
  sheen?: number;
  sheenColor?: string;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
}

/** 共享材质：同参数只建一份 */
export function paint(options: ToyPaint): THREE.MeshStandardMaterial {
  const key = JSON.stringify(options);
  const hit = materials.get(key);
  if (hit) return hit as THREE.MeshStandardMaterial;
  const material = createPaint(options);
  materials.set(key, material);
  return material;
}

/** 独立材质：需要单独改颜色、透明度时用 */
export function freshPaint(options: ToyPaint): THREE.MeshStandardMaterial {
  return createPaint(options);
}

function createPaint(options: ToyPaint): THREE.MeshStandardMaterial {
  const base = {
    color: options.color,
    roughness: options.roughness ?? 0.62,
    metalness: 0,
    emissive: options.emissive ?? '#000000',
    emissiveIntensity: options.emissiveIntensity ?? 0,
    transparent: options.opacity !== undefined,
    opacity: options.opacity ?? 1,
  };
  if (options.clearcoat === undefined && options.sheen === undefined) {
    return new THREE.MeshStandardMaterial(base);
  }
  return new THREE.MeshPhysicalMaterial({
    ...base,
    clearcoat: options.clearcoat ?? 0,
    clearcoatRoughness: 0.25,
    sheen: options.sheen ?? 0,
    sheenRoughness: 0.55,
    sheenColor: new THREE.Color(options.sheenColor ?? options.color),
  });
}

export function solid(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
