import type { GenerationProfile, MechanicKind } from '../src/types/game.ts';

export interface CampaignLevel {
  id: number;
  title: string;
  blurb: string;
  profile: Omit<GenerationProfile, 'seed'>;
}

interface LevelDraft {
  title: string;
  blurb: string;
  crateCount: number;
  bonusCrateCount?: number;
  maxChainConcurrency?: number;
  enabledMechanics?: MechanicKind[];
  maxMechanismDepth?: number;
  commandRedundancy?: number;
  chapter: number;
}

const DRAFTS: LevelDraft[] = [
  {
    title: '起步',
    blurb: '把库存里的指令排成队列再执行。先走通第一只箱子。',
    crateCount: 2,
    chapter: 1,
  },
  {
    title: '第三只箱',
    blurb: '箱子碎掉后，掉落会进库存。用新指令继续拆下一只。',
    crateCount: 3,
    chapter: 1,
  },
  {
    title: '少给一点',
    blurb: '掉落变少了。看清每只箱子会给你什么，再决定队列。',
    crateCount: 3,
    commandRedundancy: 1,
    chapter: 1,
  },
  {
    title: '岔路',
    blurb: '同一波有两条路。两条都拆完，才够下一只箱子用。',
    crateCount: 3,
    maxChainConcurrency: 2,
    chapter: 1,
  },
  {
    title: '坑',
    blurb: '坑会吞掉人和资源箱。石箱要用「大力」才能推，用一次少一次。',
    crateCount: 3,
    enabledMechanics: ['PIT'],
    chapter: 2,
  },
  {
    title: '坑边再走',
    blurb: '还是坑，但路更长。填完再推资源箱。',
    crateCount: 4,
    enabledMechanics: ['PIT'],
    chapter: 2,
  },
  {
    title: '省着填',
    blurb: '坑还在，冗余指令没了。走错一步就得重来。',
    crateCount: 4,
    enabledMechanics: ['PIT'],
    commandRedundancy: 1,
    chapter: 2,
  },
  {
    title: '一扇门',
    blurb: '门默认关着。先把箱子压在开关上，人再过去。',
    crateCount: 3,
    enabledMechanics: ['PIT', 'GATE'],
    maxMechanismDepth: 1,
    chapter: 3,
  },
  {
    title: '门后的箱',
    blurb: '开关要一直被压住。人离开开关，门会关上。',
    crateCount: 4,
    enabledMechanics: ['PIT', 'GATE'],
    maxMechanismDepth: 1,
    commandRedundancy: 1,
    chapter: 3,
  },
  {
    title: '两条岔路和门',
    blurb: '一边处理门，一边还要拆另一只箱子。',
    crateCount: 5,
    enabledMechanics: ['PIT', 'GATE'],
    maxMechanismDepth: 1,
    commandRedundancy: 1,
    maxChainConcurrency: 2,
    chapter: 3,
  },
  {
    title: '活塞',
    blurb: '踩上圆踏板的那一步，活塞会替你推一只箱子。',
    crateCount: 4,
    enabledMechanics: ['PIT', 'GATE', 'PISTON'],
    maxMechanismDepth: 1,
    chapter: 4,
  },
  {
    title: '活塞不够长',
    blurb: '活塞只推一格。前后的路还是要你自己排。',
    crateCount: 5,
    enabledMechanics: ['PIT', 'GATE', 'PISTON'],
    maxMechanismDepth: 1,
    commandRedundancy: 1,
    maxChainConcurrency: 2,
    chapter: 4,
  },
  {
    title: '冰',
    blurb: '箱子推上冰面后会一直滑，直到离开冰或撞上东西。',
    crateCount: 5,
    enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON'],
    maxMechanismDepth: 1,
    commandRedundancy: 1,
    chapter: 5,
  },
  {
    title: '更长的冰',
    blurb: '冰道更长。一次推就能滑很远，方向不能错。',
    crateCount: 6,
    enabledMechanics: ['PIT', 'ICE', 'GATE'],
    maxMechanismDepth: 1,
    commandRedundancy: 1,
    chapter: 5,
  },
  {
    title: '冰上的活塞',
    blurb: '活塞和冰可以接在一起。先想清楚最后停在哪。',
    crateCount: 6,
    enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON'],
    maxMechanismDepth: 2,
    commandRedundancy: 1,
    chapter: 5,
  },
  {
    title: '远程破箱',
    blurb: '有的箱子被墙封住。踩踏板就能隔空拆掉它。',
    crateCount: 6,
    enabledMechanics: ['PIT', 'GATE', 'PISTON', 'REMOTE_CRUSHER'],
    maxMechanismDepth: 1,
    commandRedundancy: 1,
    chapter: 6,
  },
  {
    title: '破箱与冰',
    blurb: '隔空拆箱、冰、门会同时出现。',
    crateCount: 7,
    enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON', 'REMOTE_CRUSHER'],
    maxMechanismDepth: 1,
    commandRedundancy: 1,
    chapter: 6,
  },
  {
    title: '连锁',
    blurb: '开关不再直接拆箱。活塞把石箱推上另一个开关。',
    crateCount: 8,
    bonusCrateCount: 1,
    enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON', 'REMOTE_CRUSHER'],
    maxMechanismDepth: 2,
    commandRedundancy: 0,
    maxChainConcurrency: 2,
    chapter: 6,
  },
  {
    title: '深连锁',
    blurb: '三层机关。没有足够的槽，就只能拆一段、停一次。',
    crateCount: 10,
    bonusCrateCount: 1,
    enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON', 'REMOTE_CRUSHER'],
    maxMechanismDepth: 3,
    commandRedundancy: 0,
    maxChainConcurrency: 3,
    chapter: 6,
  },
  {
    title: '终局',
    blurb: '十二只箱子。槽和备用指令够的话，可以一次拆掉好几只。',
    crateCount: 12,
    bonusCrateCount: 2,
    enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON', 'REMOTE_CRUSHER'],
    maxMechanismDepth: 3,
    commandRedundancy: 0,
    maxChainConcurrency: 3,
    chapter: 6,
  },
];

export const CAMPAIGN: CampaignLevel[] = DRAFTS.map((draft, index) => ({
  id: index + 1,
  title: draft.title,
  blurb: draft.blurb,
  profile: {
    chapter: draft.chapter,
    crateCount: draft.crateCount,
    bonusCrateCount: draft.bonusCrateCount ?? 0,
    maxChainConcurrency: draft.maxChainConcurrency ?? 1,
    enabledMechanics: draft.enabledMechanics ?? [],
    maxMechanismDepth: draft.maxMechanismDepth ?? 0,
    commandRedundancy: draft.commandRedundancy ?? 2,
  },
}));

export function levelById(id: number): CampaignLevel {
  const level = CAMPAIGN.find((item) => item.id === id);
  if (!level) throw new Error(`没有第 ${id} 关`);
  return level;
}

export function defaultSeed(id: number): number {
  return id * 17 + 3;
}
