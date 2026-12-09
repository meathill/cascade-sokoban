import * as THREE from 'three';
import type { CommandType } from '../../src/types/game.ts';
import { disc } from './kit.ts';
import { COMMAND_COLOR } from './palette.ts';

const SIZE = 128;
const textures = new Map<CommandType, THREE.CanvasTexture>();
const chipMaterials = new Map<CommandType, THREE.Material[]>();

function drawArrow(ctx: CanvasRenderingContext2D, rotation: number): void {
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(0, -36);
  ctx.lineTo(32, 0);
  ctx.lineTo(13, 0);
  ctx.lineTo(13, 36);
  ctx.lineTo(-13, 36);
  ctx.lineTo(-13, 0);
  ctx.lineTo(-32, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawPause(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.beginPath();
  ctx.roundRect(-27, -28, 20, 56, 9);
  ctx.roundRect(7, -28, 20, 56, 9);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawDash(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-30, -24);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-30, 24);
  ctx.moveTo(6, -24);
  ctx.lineTo(30, 0);
  ctx.lineTo(6, 24);
  ctx.stroke();
  ctx.restore();
}

function drawLoop(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, 32, -Math.PI * 0.2, Math.PI * 1.35);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(22, -44);
  ctx.lineTo(44, -22);
  ctx.lineTo(16, -16);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('2', 0, 3);
  ctx.restore();
}

function drawPower(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.rotate(-Math.PI / 5);
  ctx.beginPath();
  ctx.roundRect(-34, -8, 68, 16, 8);
  ctx.roundRect(-46, -26, 20, 52, 8);
  ctx.roundRect(26, -26, 20, 52, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

const ARROW_ROTATION: Record<string, number> = {
  UP: 0,
  RIGHT: Math.PI / 2,
  DOWN: Math.PI,
  LEFT: -Math.PI / 2,
};

function drawGlyph(ctx: CanvasRenderingContext2D, command: CommandType): void {
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  const rotation = ARROW_ROTATION[command];
  if (rotation !== undefined) drawArrow(ctx, rotation);
  else if (command === 'WAIT') drawPause(ctx);
  else if (command === 'DASH') drawDash(ctx);
  else if (command === 'POWER') drawPower(ctx);
  else drawLoop(ctx);
}

const glyphs = new Map<CommandType, string>();

/** 透明底的白色图标，给 DOM 里的指令筹码用 */
export function glyphDataUrl(command: CommandType): string {
  const hit = glyphs.get(command);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建 2D 画布');
  drawGlyph(ctx, command);
  const url = canvas.toDataURL('image/png');
  glyphs.set(command, url);
  return url;
}

export function tokenTexture(command: CommandType): THREE.CanvasTexture {
  const hit = textures.get(command);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建 2D 画布');
  ctx.fillStyle = COMMAND_COLOR[command];
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawGlyph(ctx, command);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  textures.set(command, texture);
  return texture;
}

/** 指令筹码：圆柱侧面纯色，顶面是图标贴图 */
export function tokenChip(
  command: CommandType,
  radius = 0.12,
  height = 0.06,
): THREE.Mesh {
  let materials = chipMaterials.get(command);
  if (!materials) {
    const side = new THREE.MeshStandardMaterial({
      color: COMMAND_COLOR[command],
      roughness: 0.45,
    });
    const top = new THREE.MeshStandardMaterial({
      map: tokenTexture(command),
      roughness: 0.45,
    });
    materials = [side, top, side];
    chipMaterials.set(command, materials);
  }
  const mesh = new THREE.Mesh(disc(radius, height, 24), materials);
  // 圆柱顶面贴图的「上」默认指向 +x，转 90° 让它指向网格的上方（-z）
  mesh.rotation.y = Math.PI / 2;
  mesh.castShadow = true;
  return mesh;
}
