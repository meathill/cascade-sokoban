import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { CommandType } from '../src/types/game.ts';
import type { ShopItemId } from './progress.ts';
import { disc, paint, pill, ring, roundedBox, solid } from './stage3d/kit.ts';
import { PALETTE } from './stage3d/palette.ts';
import { tokenChip } from './stage3d/tokens.ts';

const SIZE = 200;
const COMMAND_OF: Partial<Record<ShopItemId, CommandType>> = {
  up: 'UP',
  down: 'DOWN',
  left: 'LEFT',
  right: 'RIGHT',
  wait: 'WAIT',
  dash: 'DASH',
  loop: 'LOOP_2',
};

const SHOP_ITEMS: ShopItemId[] = [
  'up',
  'down',
  'left',
  'right',
  'wait',
  'dash',
  'loop',
  'slot',
  'rope',
  'undo',
  'scout',
  'charm',
];

function commandModel(command: CommandType): THREE.Object3D {
  const group = new THREE.Group();
  const chip = tokenChip(command, 0.62, 0.24);
  chip.rotation.set(0, 0, 0);
  group.add(chip);
  group.rotation.set(0.95, 0.35, 0);
  return group;
}

function slotModel(): THREE.Object3D {
  const group = new THREE.Group();
  group.add(
    solid(
      roundedBox(2.1, 0.22, 0.86, 0.1, 4),
      paint({ color: PALETTE.wallA, roughness: 0.6 }),
      0,
      -0.12,
      0,
    ),
  );
  const commands: CommandType[] = ['RIGHT', 'UP'];
  commands.forEach((command, index) => {
    const chip = tokenChip(command, 0.26, 0.12);
    chip.position.set(-0.62 + index * 0.62, 0.05, 0);
    group.add(chip);
  });
  const empty = solid(
    ring(0.24, 0.045),
    paint({
      color: PALETTE.gold,
      roughness: 0.4,
      emissive: PALETTE.gold,
      emissiveIntensity: 0.4,
    }),
    0.62,
    0.04,
    0,
  );
  empty.rotation.x = Math.PI / 2;
  group.add(empty);
  group.rotation.set(0.75, 0.4, 0);
  return group;
}

function ropeModel(): THREE.Object3D {
  const group = new THREE.Group();
  const material = paint({ color: '#ffb020', roughness: 0.75 });
  for (let index = 0; index < 3; index += 1) {
    const loop = solid(
      ring(0.5 - index * 0.04, 0.1),
      material,
      0,
      index * 0.16 - 0.1,
      0,
    );
    loop.rotation.x = Math.PI / 2;
    group.add(loop);
  }
  const hook = solid(
    pill(0.07, 0.3),
    paint({ color: '#9aa3b5', roughness: 0.35 }),
    0.5,
    0.3,
    0,
  );
  hook.rotation.z = -0.5;
  group.add(hook);
  group.rotation.set(0.55, 0.5, 0);
  return group;
}

function undoModel(): THREE.Object3D {
  const group = new THREE.Group();
  const material = paint({ color: '#4dabf7', roughness: 0.45, clearcoat: 0.5 });
  const arc = solid(
    new THREE.TorusGeometry(0.55, 0.13, 16, 40, Math.PI * 1.45),
    material,
  );
  group.add(arc);
  const head = solid(
    new THREE.ConeGeometry(0.28, 0.44, 20),
    material,
    0.55,
    0.12,
    0,
  );
  head.rotation.z = -Math.PI / 2 - 0.35;
  group.add(head);
  group.rotation.set(0.15, 0.25, 0.35);
  return group;
}

function scoutModel(): THREE.Object3D {
  const group = new THREE.Group();
  group.add(
    solid(
      pill(0.07, 1.2),
      paint({ color: '#b98552', roughness: 0.8 }),
      0,
      0.05,
      0,
    ),
  );
  const board = solid(
    roundedBox(0.95, 0.52, 0.12, 0.06, 4),
    paint({ color: '#51cf66', roughness: 0.5, clearcoat: 0.3 }),
    0.1,
    0.52,
    0.06,
  );
  board.rotation.z = 0.08;
  group.add(board);
  const arrow = solid(
    roundedBox(0.42, 0.12, 0.06, 0.03, 3),
    paint({ color: PALETTE.white, roughness: 0.4 }),
    0.08,
    0.52,
    0.13,
  );
  group.add(arrow);
  group.rotation.set(0.1, 0.45, 0);
  group.position.y = -0.1;
  return group;
}

function charmModel(): THREE.Object3D {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? 0.72 : 0.32;
    const angle = (index / 10) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelSize: 0.07,
    bevelThickness: 0.07,
    bevelSegments: 3,
  });
  geometry.center();
  const star = solid(
    geometry,
    paint({
      color: PALETTE.gold,
      roughness: 0.3,
      clearcoat: 0.8,
      emissive: PALETTE.gold,
      emissiveIntensity: 0.2,
    }),
  );
  group.add(star);
  const ribbon = solid(
    disc(0.2, 0.5, 20),
    paint({ color: PALETTE.target, roughness: 0.6 }),
    0,
    -0.75,
    -0.1,
  );
  group.add(ribbon);
  group.rotation.set(0.1, 0.4, 0.08);
  return group;
}

function buildModel(item: ShopItemId): THREE.Object3D {
  const command = COMMAND_OF[item];
  if (command) return commandModel(command);
  if (item === 'slot') return slotModel();
  if (item === 'rope') return ropeModel();
  if (item === 'undo') return undoModel();
  if (item === 'scout') return scoutModel();
  return charmModel();
}

/** 用游戏里的 3D 资产渲染出商店商品的缩略图 */
export function buildThumbnails(): Record<ShopItemId, string> {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight('#fff2dc', 2.4);
  key.position.set(3, 5, 4);
  scene.add(key, new THREE.HemisphereLight('#ffffff', '#ffd9b8', 0.9));

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0.5, 4.6);
  camera.lookAt(0, 0.05, 0);

  const thumbnails = {} as Record<ShopItemId, string>;
  for (const item of SHOP_ITEMS) {
    const model = buildModel(item);
    scene.add(model);
    renderer.render(scene, camera);
    thumbnails[item] = canvas.toDataURL('image/png');
    scene.remove(model);
  }
  renderer.dispose();
  pmrem.dispose();
  room.dispose();
  return thumbnails;
}
