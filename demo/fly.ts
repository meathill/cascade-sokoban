import type { CommandType } from '../src/types/game.ts';
import { commandLabel } from './labels.ts';
import { glyphDataUrl } from './stage3d/tokens.ts';

const FLIGHT_MS = 340;

/**
 * 把一个指令筹码从 from 位置「飞」到 to 位置。
 * 传的是取好的矩形，这样源元素被重绘销毁后动画仍然准确。
 */
export function flyToken(
  from: DOMRect,
  to: DOMRect,
  command: CommandType,
  done?: () => void,
): void {
  const ghost = document.createElement('span');
  ghost.className = 'token fly';
  ghost.dataset.command = command;
  ghost.title = commandLabel(command);
  const glyph = document.createElement('i');
  glyph.className = 'glyph';
  glyph.style.backgroundImage = `url(${glyphDataUrl(command)})`;
  ghost.append(glyph);
  ghost.style.width = `${to.width}px`;
  ghost.style.height = `${to.height}px`;
  document.body.append(ghost);

  const fromX = from.left + from.width / 2 - to.width / 2;
  const fromY = from.top + from.height / 2 - to.height / 2;
  const toX = to.left;
  const toY = to.top;
  const lift = Math.min(90, 30 + Math.hypot(toX - fromX, toY - fromY) * 0.18);

  const animation = ghost.animate(
    [
      {
        transform: `translate(${fromX}px, ${fromY}px) scale(0.7)`,
        opacity: 0.4,
      },
      {
        transform: `translate(${(fromX + toX) / 2}px, ${Math.min(fromY, toY) - lift}px) scale(1.25)`,
        opacity: 1,
        offset: 0.55,
      },
      { transform: `translate(${toX}px, ${toY}px) scale(1)`, opacity: 1 },
    ],
    { duration: FLIGHT_MS, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
  );
  const finish = (): void => {
    ghost.remove();
    done?.();
  };
  animation.onfinish = finish;
  animation.oncancel = finish;
}

/** 元素出现时弹一下 */
export function popIn(node: HTMLElement): void {
  node.animate(
    [
      { transform: 'scale(0.4)', opacity: 0 },
      { transform: 'scale(1.18)', opacity: 1, offset: 0.7 },
      { transform: 'scale(1)', opacity: 1 },
    ],
    { duration: 220, easing: 'ease-out' },
  );
}
