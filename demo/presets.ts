import type { GenerationProfile } from '../src/types/game.ts';

export interface ChapterPreset {
  chapter: number;
  label: string;
  profile: GenerationProfile;
}

const CHAPTERS: Array<{
  chapter: number;
  label: string;
  profile: Omit<GenerationProfile, 'chapter' | 'seed'>;
}> = [
  {
    chapter: 1,
    label: '第 1 章 · 只推箱',
    profile: {
      crateCount: 3,
      bonusCrateCount: 0,
      maxChainConcurrency: 1,
      enabledMechanics: [],
      maxMechanismDepth: 0,
      commandRedundancy: 2,
    },
  },
  {
    chapter: 2,
    label: '第 2 章 · 坑',
    profile: {
      crateCount: 3,
      bonusCrateCount: 0,
      maxChainConcurrency: 1,
      enabledMechanics: ['PIT'],
      maxMechanismDepth: 0,
      commandRedundancy: 2,
    },
  },
  {
    chapter: 3,
    label: '第 3 章 · 门',
    profile: {
      crateCount: 4,
      bonusCrateCount: 0,
      maxChainConcurrency: 1,
      enabledMechanics: ['PIT', 'GATE'],
      maxMechanismDepth: 1,
      commandRedundancy: 1,
    },
  },
  {
    chapter: 4,
    label: '第 4 章 · 活塞',
    profile: {
      crateCount: 6,
      bonusCrateCount: 1,
      maxChainConcurrency: 2,
      enabledMechanics: ['PIT', 'GATE', 'PISTON'],
      maxMechanismDepth: 1,
      commandRedundancy: 1,
    },
  },
  {
    chapter: 5,
    label: '第 5 章 · 冰',
    profile: {
      crateCount: 6,
      bonusCrateCount: 1,
      maxChainConcurrency: 2,
      enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON'],
      maxMechanismDepth: 2,
      commandRedundancy: 1,
    },
  },
  {
    chapter: 6,
    label: '第 6 章 · 连锁',
    profile: {
      crateCount: 8,
      bonusCrateCount: 1,
      maxChainConcurrency: 3,
      enabledMechanics: ['PIT', 'ICE', 'GATE', 'PISTON', 'REMOTE_CRUSHER'],
      maxMechanismDepth: 3,
      commandRedundancy: 0,
    },
  },
];

export function listChapters(): Array<{ chapter: number; label: string }> {
  return CHAPTERS.map((chapter) => ({
    chapter: chapter.chapter,
    label: chapter.label,
  }));
}

export function presetFor(chapter: number, seed: number): GenerationProfile {
  const found =
    CHAPTERS.find((item) => item.chapter === chapter) ?? CHAPTERS[0];
  return { ...found.profile, chapter: found.chapter, seed };
}
