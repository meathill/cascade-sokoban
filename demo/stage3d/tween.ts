export type Ease = (t: number) => number;

export const linear: Ease = (t) => t;

export const easeOutCubic: Ease = (t) => 1 - (1 - t) ** 3;

export const easeInOutCubic: Ease = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export const easeOutBack: Ease = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

export const easeInCubic: Ease = (t) => t * t * t;

export interface TweenSpec {
  /** 秒 */
  duration: number;
  delay?: number;
  ease?: Ease;
  update: (progress: number) => void;
  done?: () => void;
}

interface ActiveTween extends TweenSpec {
  elapsed: number;
}

export class Tweens {
  private readonly active: ActiveTween[] = [];

  add(spec: TweenSpec): void {
    this.active.push({ ...spec, elapsed: -(spec.delay ?? 0) });
  }

  update(dt: number): void {
    for (let index = this.active.length - 1; index >= 0; index -= 1) {
      const tween = this.active[index];
      if (!tween) continue;
      tween.elapsed += dt;
      if (tween.elapsed < 0) continue;
      const raw =
        tween.duration <= 0 ? 1 : Math.min(1, tween.elapsed / tween.duration);
      tween.update((tween.ease ?? linear)(raw));
      if (raw < 1) continue;
      this.active.splice(index, 1);
      tween.done?.();
    }
  }

  clear(): void {
    this.active.length = 0;
  }
}

/** 指数阻尼，帧率无关地逼近目标值 */
export function damp(
  current: number,
  target: number,
  speed: number,
  dt: number,
): number {
  return current + (target - current) * (1 - Math.exp(-speed * dt));
}
