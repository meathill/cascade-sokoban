import type { GenerationProfile } from '../types/game.ts';

export type DestroyMethod =
  | 'PUSH'
  | 'ICE'
  | 'GATE'
  | 'PISTON'
  | 'CRUSHER'
  | 'CHAIN';

export interface DagNode {
  id: string;
  method: DestroyMethod;
  wave: number;
  parents: string[];
  endsSegment: boolean;
}

export interface ResourceDag {
  nodes: DagNode[];
  initialBudget: number;
}

export function createRng(seed: number): { int(max: number): number } {
  let state = seed >>> 0 || 1;
  return {
    int(max: number): number {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state % max;
    },
  };
}

function planMethods(profile: GenerationProfile): DestroyMethod[] {
  if (profile.crateCount < 2) {
    throw new Error('至少需要 2 只主线箱，第一段指令才能落在 2 到 4 条');
  }
  const methods: DestroyMethod[] = Array.from(
    { length: profile.crateCount },
    () => 'PUSH',
  );
  let slot = 1;
  const enabled = new Set(profile.enabledMechanics);
  const depth = profile.maxMechanismDepth;

  function take(method: DestroyMethod): void {
    if (slot >= methods.length) {
      throw new Error(`箱子数量不够放置 ${method}`);
    }
    methods[slot] = method;
    slot += 1;
  }

  if (depth >= 2 && enabled.has('PISTON') && enabled.has('REMOTE_CRUSHER')) {
    take('CHAIN');
  } else if (depth >= 2 && enabled.has('PISTON')) {
    take('PISTON');
  } else if (depth >= 2 && enabled.has('REMOTE_CRUSHER')) {
    take('CRUSHER');
  }

  if (depth >= 1 && enabled.has('GATE')) take('GATE');
  const hasPistonCarrier =
    methods.includes('PISTON') || methods.includes('CHAIN');
  if (depth >= 1 && enabled.has('PISTON') && !hasPistonCarrier) take('PISTON');
  if (depth >= 1 && enabled.has('PISTON') && methods.includes('CHAIN'))
    take('PISTON');
  if (depth >= 1 && enabled.has('REMOTE_CRUSHER') && !methods.includes('CHAIN'))
    take('CRUSHER');

  if (enabled.has('ICE')) {
    const index = methods.findIndex(
      (method, methodIndex) => methodIndex > 0 && method === 'PUSH',
    );
    if (index < 0) throw new Error('没有空位把直道改成冰面');
    methods[index] = 'ICE';
  }
  return methods;
}

export function buildResourceDag(profile: GenerationProfile): ResourceDag {
  const methods = planMethods(profile);
  const concurrency = Math.max(1, profile.maxChainConcurrency);
  const nodes: DagNode[] = methods.map((method, index) => ({
    id: `crate-${index}`,
    method,
    wave: 0,
    parents: [],
    endsSegment: false,
  }));

  nodes[0].endsSegment = true;
  for (let index = 1; index < nodes.length; index += 1) {
    const offset = index - 1;
    nodes[index].wave = 1 + Math.floor(offset / concurrency);
    const waveEnded = offset % concurrency === concurrency - 1;
    nodes[index].endsSegment = waveEnded || index === nodes.length - 1;
    const parentWave = nodes[index].wave - 1;
    nodes[index].parents = nodes
      .filter((node) => node.wave === parentWave)
      .map((node) => node.id);
  }

  const initialBudget = 2 + createRng(profile.seed ?? 1).int(3);
  return { nodes, initialBudget };
}
