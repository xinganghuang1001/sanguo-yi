import { MAX_LEVEL, XP_NEED } from './content';

export const BASE_INCOME = 5;
export const WIN_BONUS = 1;
export const ROUND_XP_GAIN = 2;
export const XP_BUY_AMOUNT = 4;
export const XP_BUY_COST_DEFAULT = 4;
export const REFRESH_COST = 2;

export const INTEREST_CAP = 5;
/** 连败保底：连败 3 场起每回合额外 +1 金 */
export const LOSS_STREAK_CONSOLATION = 1;

export function interestFor(gold: number, cap: number = INTEREST_CAP): number {
  return Math.min(cap, Math.floor(Math.max(0, gold) / 10));
}

export function streakBonusFor(streak: number): number {
  const n = Math.abs(streak);
  let bonus = 0;
  if (n >= 5) bonus = 3;
  else if (n >= 3) bonus = 2;
  else if (n === 2) bonus = 1;
  if (streak <= -3) bonus += LOSS_STREAK_CONSOLATION;
  return bonus;
}

export function updateStreak(streak: number, won: boolean): number {
  if (won) return streak > 0 ? streak + 1 : 1;
  return streak < 0 ? streak - 1 : -1;
}

export function xpNeeded(level: number): number {
  if (level >= MAX_LEVEL) return 0;
  return XP_NEED[level] ?? 0;
}

/** 增加经验并处理连续升级，满级后经验归零 */
export function applyXp(
  level: number,
  xp: number,
  gain: number
): { level: number; xp: number; levelsGained: number } {
  let lv = level;
  let cur = xp;
  let levelsGained = 0;
  if (lv >= MAX_LEVEL) return { level: MAX_LEVEL, xp: 0, levelsGained: 0 };
  cur += gain;
  while (lv < MAX_LEVEL) {
    const need = XP_NEED[lv];
    if (need === undefined || cur < need) break;
    cur -= need;
    lv++;
    levelsGained++;
  }
  if (lv >= MAX_LEVEL) cur = 0;
  return { level: lv, xp: cur, levelsGained };
}

/**
 * 战败扣血：基础值 + 对手存活单位数 + 对手存活单位中 2★ 及以上的数量。
 * 基础值可在游戏设置中调整（决定对局时长）：文档原值为 2，默认 10（约 20 回合/局）。
 */
export const DEFAULT_LOSS_BASE = 10;
export const MIN_LOSS_BASE = 2;
export const MAX_LOSS_BASE = 20;

export function clampLossBase(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_LOSS_BASE;
  return Math.max(MIN_LOSS_BASE, Math.min(MAX_LOSS_BASE, Math.round(value)));
}

export function lossDamage(
  survivors: { star: number }[],
  base: number = DEFAULT_LOSS_BASE
): number {
  return base + survivors.length + survivors.filter((u) => u.star >= 2).length;
}

// ---------- 玩家数值设置（自定义覆盖难度预设） ----------

/** 初始金币范围与默认值（普通难度预设） */
export const INITIAL_GOLD_MIN = 0;
export const INITIAL_GOLD_MAX = 100;
export const INITIAL_GOLD_DEFAULT = 10;
/** 每回合基础金币增量范围与默认值（普通难度预设） */
export const INCOME_PER_ROUND_MIN = 0;
export const INCOME_PER_ROUND_MAX = 50;
export const INCOME_PER_ROUND_DEFAULT = BASE_INCOME;
/** 每回合经验增量范围与默认值（普通难度预设） */
export const XP_PER_ROUND_MIN = 0;
export const XP_PER_ROUND_MAX = 50;
export const XP_PER_ROUND_DEFAULT = ROUND_XP_GAIN;

export interface CustomNumbers {
  initialGold: number;
  incomePerRound: number;
  xpPerRound: number;
}

function clampIntValue(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function clampInitialGold(v: unknown): number {
  return clampIntValue(v, INITIAL_GOLD_MIN, INITIAL_GOLD_MAX, INITIAL_GOLD_DEFAULT);
}
export function clampIncomePerRound(v: unknown): number {
  return clampIntValue(v, INCOME_PER_ROUND_MIN, INCOME_PER_ROUND_MAX, INCOME_PER_ROUND_DEFAULT);
}
export function clampXpPerRound(v: unknown): number {
  return clampIntValue(v, XP_PER_ROUND_MIN, XP_PER_ROUND_MAX, XP_PER_ROUND_DEFAULT);
}

export function defaultCustomNumbers(): CustomNumbers {
  return {
    initialGold: INITIAL_GOLD_DEFAULT,
    incomePerRound: INCOME_PER_ROUND_DEFAULT,
    xpPerRound: XP_PER_ROUND_DEFAULT,
  };
}

/**
 * 玩家本局实际数值：以难度预设为基础，自定义开启时逐项覆盖对应预设项。
 * AI 不受自定义影响，始终使用难度预设（见 DIFFICULTY_PRESETS）。
 */
export function resolvePlayerNumbers(
  preset: { initialGold: number; incomePerRound: number; xpPerRound: number },
  custom?: { enabled: boolean; initialGold?: number; incomePerRound?: number; xpPerRound?: number } | null
): CustomNumbers {
  if (!custom || !custom.enabled) {
    return {
      initialGold: preset.initialGold,
      incomePerRound: preset.incomePerRound,
      xpPerRound: preset.xpPerRound,
    };
  }
  return {
    initialGold:
      typeof custom.initialGold === 'number' && Number.isFinite(custom.initialGold)
        ? clampInitialGold(custom.initialGold)
        : preset.initialGold,
    incomePerRound:
      typeof custom.incomePerRound === 'number' && Number.isFinite(custom.incomePerRound)
        ? clampIncomePerRound(custom.incomePerRound)
        : preset.incomePerRound,
    xpPerRound:
      typeof custom.xpPerRound === 'number' && Number.isFinite(custom.xpPerRound)
        ? clampXpPerRound(custom.xpPerRound)
        : preset.xpPerRound,
  };
}
