export interface Random {
  /** [0, max) 的整数 */
  int(max: number): number;
  /** [min, max) 的整数 */
  range(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: T[]): T[];
}

/** 线性同余，够用且可复现 */
export function createRandom(seed: number): Random {
  let state = seed >>> 0 || 1;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
  return {
    int(max: number): number {
      return max <= 0 ? 0 : next() % max;
    },
    range(min: number, max: number): number {
      return max <= min ? min : min + (next() % (max - min));
    },
    chance(probability: number): boolean {
      return next() / 0x100000000 < probability;
    },
    pick<T>(items: readonly T[]): T {
      return items[next() % items.length] as T;
    },
    shuffle<T>(items: T[]): T[] {
      for (let index = items.length - 1; index > 0; index -= 1) {
        const swap = next() % (index + 1);
        [items[index], items[swap]] = [items[swap], items[index]];
      }
      return items;
    },
  };
}
