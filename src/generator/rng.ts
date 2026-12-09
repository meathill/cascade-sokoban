export interface Random {
  /** [0, max) 的整数 */
  int(max: number): number;
  /** [min, max) 的整数 */
  range(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: T[]): T[];
}

/**
 * 线性同余，可复现。
 * 取值一律用高位（除以 2^32 再缩放），不能用 next() % n：
 * 这类发生器的低位周期极短，取模会让随机位置只在一小撮点上循环。
 */
export function createRandom(seed: number): Random {
  let state = seed >>> 0 || 1;
  const unit = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  return {
    int(max: number): number {
      return max <= 0 ? 0 : Math.floor(unit() * max);
    },
    range(min: number, max: number): number {
      return max <= min ? min : min + Math.floor(unit() * (max - min));
    },
    chance(probability: number): boolean {
      return unit() < probability;
    },
    pick<T>(items: readonly T[]): T {
      return items[Math.floor(unit() * items.length)] as T;
    },
    shuffle<T>(items: T[]): T[] {
      for (let index = items.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(unit() * (index + 1));
        [items[index], items[swap]] = [items[swap], items[index]];
      }
      return items;
    },
  };
}
