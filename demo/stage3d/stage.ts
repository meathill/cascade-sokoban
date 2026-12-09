import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CommandType,
  Direction,
  GameEvent,
  GameState,
  LevelConfig,
} from '../../src/types/game.ts';
import { Actors } from './actors.ts';
import { BoardView } from './board.ts';
import { Effects } from './effects.ts';
import { Island } from './island.ts';
import { PALETTE } from './palette.ts';
import { StarsView } from './stars.ts';
import { damp, Tweens } from './tween.ts';

export interface SyncOptions {
  instant?: boolean;
  command?: CommandType;
}

const FOV = 36;
const DEFAULT_AZIMUTH = 0.45;
const DEFAULT_ELEVATION = 0.9;
const GRID_DELTA: Record<Direction, { x: number; y: number }> = {
  UP: { x: 0, y: -1 },
  DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 },
  RIGHT: { x: 1, y: 0 },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function skyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建 2D 画布');
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, PALETTE.skyTop);
  gradient.addColorStop(1, PALETTE.skyBottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 220);
  private readonly probe = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
  private readonly tweens = new Tweens();
  private readonly effects = new Effects();
  private readonly actors = new Actors(this.tweens, this.effects);
  private readonly stars = new StarsView();
  private readonly keyLight = new THREE.DirectionalLight('#fff2dc', 2.7);
  private readonly observer: ResizeObserver;
  private readonly orbit = {
    azimuth: DEFAULT_AZIMUTH,
    elevation: DEFAULT_ELEVATION,
    distance: 16,
    zoom: 1,
    fitDistance: 16,
  };
  private readonly focus = new THREE.Vector3();
  private readonly desiredFocus = new THREE.Vector3();
  private board: BoardView | null = null;
  private island: Island | null = null;
  private insets = { top: 0, bottom: 0 };
  private safeRatio = 1;
  private isCover = false;
  private drag: { x: number; y: number } | null = null;
  private viewListener: (() => void) | null = null;
  private notified = { azimuth: Number.NaN, elevation: Number.NaN };
  private clock = 0;
  private last = performance.now();
  private frame = 0;

  constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.domElement.className = 'stage3d-canvas';
    host.append(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    room.dispose();
    pmrem.dispose();
    this.scene.background = skyTexture();

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#ffdcb8', 0.6));
    this.keyLight.position.set(9, 17, 10);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.03;
    this.keyLight.shadow.radius = 6;
    this.scene.add(this.keyLight, this.keyLight.target);
    const rim = new THREE.DirectionalLight('#bcd6ff', 0.55);
    rim.position.set(-10, 7, -8);
    this.scene.add(rim);

    this.scene.add(
      this.actors.group,
      this.actors.mechanismGroup,
      this.stars.group,
      this.effects.group,
    );

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }

  loadLevel(level: LevelConfig, state: GameState): void {
    this.tweens.clear();
    this.effects.clear();
    this.stars.clear();
    if (this.board) {
      this.scene.remove(this.board.group);
      this.board.dispose();
    }
    this.board = new BoardView(level);
    this.scene.add(this.board.group);
    if (this.island) {
      this.scene.remove(this.island.group);
      this.island.dispose();
    }
    const seed = Number.parseInt(level.id.replace(/\D/g, ''), 10) || 1;
    this.island = new Island(this.board.width, this.board.height, seed);
    this.scene.add(this.island.group);
    this.actors.load(this.board, level, state);
    this.orbit.zoom = this.isCover ? 1.5 : 1;
    this.fit();
    this.sync(state, [], { instant: true });
  }

  sync(state: GameState, events: GameEvent[], options: SyncOptions = {}): void {
    const board = this.board;
    if (!board) return;
    const instant = options.instant ?? false;
    const { minX, maxX, minY, maxY } = board.bounds;
    for (let y = minY - 1; y <= maxY + 1; y += 1) {
      for (let x = minX - 1; x <= maxX + 1; x += 1) {
        const tile = state.grid[y]?.[x];
        const current = board.tileOf(x, y);
        if (!tile || tile === 'VOID' || current === null || current === tile)
          continue;
        board.setTile(x, y, tile);
      }
    }
    this.actors.sync(state, events, instant, options.command);
    this.stars.sync(state, board);
    if (events.some((event) => event.type === 'VICTORY')) this.celebrate();
  }

  /** 顶部和底部被 UI 遮住的高度（像素），棋盘会避开这些区域取景 */
  setInsets(top: number, bottom: number): void {
    this.insets = { top, bottom };
    this.resize();
  }

  /** 镜头角度变化时回调，用来让方向图标跟着屏幕转 */
  onViewChange(listener: () => void): void {
    this.viewListener = listener;
    this.notified = {
      azimuth: this.orbit.azimuth,
      elevation: this.orbit.elevation,
    };
    listener();
  }

  /** 某个网格方向此刻在屏幕上应该指向的角度（度，顺时针为正） */
  directionAngle(direction: Direction): number {
    const delta = GRID_DELTA[direction];
    const { azimuth, elevation } = this.orbit;
    const screenX = delta.x * Math.cos(azimuth) - delta.y * Math.sin(azimuth);
    const screenY =
      -Math.sin(elevation) *
      (delta.x * Math.sin(azimuth) + delta.y * Math.cos(azimuth));
    return (Math.atan2(screenX, screenY) * 180) / Math.PI;
  }

  /** 封面模式：镜头拉远并缓慢环绕小岛 */
  setCover(active: boolean): void {
    if (this.isCover === active) return;
    this.isCover = active;
    this.orbit.zoom = active ? 1.5 : 1;
    if (!active) {
      this.orbit.azimuth = DEFAULT_AZIMUTH;
      this.orbit.elevation = DEFAULT_ELEVATION;
    }
  }

  private celebrate(): void {
    const board = this.board;
    if (!board) return;
    const colors = [
      '#ff6b81',
      '#ffd447',
      '#4dabf7',
      '#51cf66',
      '#b46bff',
      '#ff9f43',
    ];
    for (let index = 0; index < 12; index += 1) {
      this.tweens.add({
        duration: 0,
        delay: index * 0.26,
        update: () => undefined,
        done: () => {
          const position = new THREE.Vector3(
            (Math.random() - 0.5) * (board.width + 6),
            2.2 + Math.random() * 1.8,
            (Math.random() - 0.5) * (board.height + 6),
          );
          this.effects.firework(position, colors[index % colors.length]);
        },
      });
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerUp);
    canvas.removeEventListener('wheel', this.onWheel);
    this.board?.dispose();
    this.island?.dispose();
    this.renderer.dispose();
    canvas.remove();
  }

  /** 拉近镜头后才跟着角色走，默认保持整张棋盘居中 */
  private followStrength(): number {
    return 0.8 * clamp((1 - this.orbit.zoom) / 0.35, 0, 1);
  }

  private fit(): void {
    const board = this.board;
    if (!board) return;
    const halfWidth = (board.width + 2.6) / 2;
    const halfDepth = (board.height + 2.6) / 2;
    const corners: THREE.Vector3[] = [];
    for (const x of [-halfWidth, halfWidth]) {
      for (const z of [-halfDepth, halfDepth]) {
        for (const y of [-0.7, 1.2]) corners.push(new THREE.Vector3(x, y, z));
      }
    }
    this.orbit.fitDistance = this.solveDistance(corners);
    this.orbit.distance = this.orbit.fitDistance * this.orbit.zoom;

    const shadow = this.keyLight.shadow.camera;
    const extent = Math.hypot(halfWidth, halfDepth) + 2;
    shadow.left = -extent;
    shadow.right = extent;
    shadow.top = extent;
    shadow.bottom = -extent;
    shadow.near = 1;
    shadow.far = 60;
    shadow.updateProjectionMatrix();
  }

  /** 二分出能完整装下所有角点的最近机位 */
  private solveDistance(corners: THREE.Vector3[]): number {
    const probe = this.probe;
    probe.aspect = this.camera.aspect;
    probe.updateProjectionMatrix();
    const limitY = 0.95 * this.safeRatio;
    const origin = new THREE.Vector3();
    const projected = new THREE.Vector3();
    let low = 2;
    let high = 160;
    for (let step = 0; step < 22; step += 1) {
      const middle = (low + high) / 2;
      this.placeCamera(probe, origin, middle);
      probe.updateMatrixWorld();
      const fits = corners.every((corner) => {
        projected.copy(corner).project(probe);
        return Math.abs(projected.x) <= 0.95 && Math.abs(projected.y) <= limitY;
      });
      if (fits) high = middle;
      else low = middle;
    }
    return high;
  }

  private placeCamera(
    camera: THREE.PerspectiveCamera,
    target: THREE.Vector3,
    distance: number,
  ): void {
    const horizontal = Math.cos(this.orbit.elevation) * distance;
    camera.position.set(
      target.x + Math.sin(this.orbit.azimuth) * horizontal,
      target.y + Math.sin(this.orbit.elevation) * distance,
      target.z + Math.cos(this.orbit.azimuth) * horizontal,
    );
    camera.lookAt(target);
  }

  private resize(): void {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    const { top, bottom } = this.insets;
    const fullHeight = height + top + bottom;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / fullHeight;
    this.camera.setViewOffset(width, fullHeight, 0, bottom, width, height);
    this.camera.updateProjectionMatrix();
    this.safeRatio = Math.max(0.2, (height - top - bottom) / fullHeight);
    this.fit();
  }

  private readonly tick = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.clock += dt;
    this.tweens.update(dt);
    this.effects.update(dt);
    this.actors.update(dt, this.clock);
    this.stars.update(this.clock);
    this.board?.update(this.clock);
    this.island?.update(this.clock);
    if (this.isCover && !this.drag) this.orbit.azimuth += dt * 0.1;

    this.desiredFocus
      .copy(this.actors.focus)
      .multiplyScalar(this.followStrength());
    this.focus.x = damp(this.focus.x, this.desiredFocus.x, 4, dt);
    this.focus.z = damp(this.focus.z, this.desiredFocus.z, 4, dt);
    this.orbit.distance = damp(
      this.orbit.distance,
      this.orbit.fitDistance * this.orbit.zoom,
      8,
      dt,
    );
    this.placeCamera(this.camera, this.focus, this.orbit.distance);
    if (
      this.viewListener &&
      (Math.abs(this.orbit.azimuth - this.notified.azimuth) > 0.004 ||
        Math.abs(this.orbit.elevation - this.notified.elevation) > 0.004)
    ) {
      this.notified = {
        azimuth: this.orbit.azimuth,
        elevation: this.orbit.elevation,
      };
      this.viewListener();
    }

    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.tick);
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.drag = { x: event.clientX, y: event.clientY };
    this.renderer.domElement.setPointerCapture(event.pointerId);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.drag) return;
    const dx = event.clientX - this.drag.x;
    const dy = event.clientY - this.drag.y;
    this.drag = { x: event.clientX, y: event.clientY };
    this.orbit.azimuth -= dx * 0.006;
    this.orbit.elevation = clamp(this.orbit.elevation + dy * 0.005, 0.5, 1.3);
  };

  private readonly onPointerUp = (): void => {
    this.drag = null;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.orbit.zoom = clamp(
      this.orbit.zoom * Math.exp(event.deltaY * 0.0012),
      0.28,
      1.5,
    );
  };
}
