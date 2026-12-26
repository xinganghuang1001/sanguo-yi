import type { Difficulty } from './types';

/** 难度预设：玩家经济基准数值 + AI 成长节奏偏移 */
export interface DifficultyPreset {
  id: Difficulty;
  name: string;
  /** AI 成长节奏偏移：正数 = 提前（更强），负数 = 延后（更弱），单位回合 */
  aiShift: number;
  /** 玩家初始金币（未含图鉴奖励） */
  initialGold: number;
  /** 每回合基础金币增量 */
  incomePerRound: number;
  /** 每回合经验增量 */
  xpPerRound: number;
}

export const DIFFICULTY_ORDER: Difficulty[] = ['novice', 'easy', 'normal', 'hard', 'nightmare'];

export const DIFFICULTY_PRESETS: Record<Difficulty, DifficultyPreset> = {
  novice: {
    id: 'novice',
    name: '新手',
    aiShift: -4,
    initialGold: 12,
    incomePerRound: 7,
    xpPerRound: 4,
  },
  easy: {
    id: 'easy',
    name: '简单',
    aiShift: -2,
    initialGold: 11,
    incomePerRound: 6,
    xpPerRound: 3,
  },
  normal: {
    id: 'normal',
    name: '普通',
    aiShift: 0,
    initialGold: 10,
    incomePerRound: 5,
    xpPerRound: 2,
  },
  hard: {
    id: 'hard',
    name: '困难',
    aiShift: 2,
    initialGold: 9,
    incomePerRound: 4,
    xpPerRound: 2,
  },
  nightmare: {
    id: 'nightmare',
    name: '噩梦',
    aiShift: 4,
    initialGold: 8,
    incomePerRound: 3,
    xpPerRound: 1,
  },
};

export function isDifficulty(v: unknown): v is Difficulty {
  return typeof v === 'string' && (DIFFICULTY_ORDER as string[]).includes(v);
}

/** 非法难度回退到普通 */
export function normalizeDifficulty(v: unknown): Difficulty {
  return isDifficulty(v) ? v : 'normal';
}

/** AI 成长节奏偏移（回合）：新手 -4 / 简单 -2 / 普通 0 / 困难 +2 / 噩梦 +4 */
export function difficultyAiShift(difficulty: Difficulty): number {
  return (DIFFICULTY_PRESETS[difficulty] ?? DIFFICULTY_PRESETS.normal).aiShift;
}
