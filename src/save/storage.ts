import {
  PREPARE_SECONDS,
  PREPARE_SECONDS_MAX,
  PREPARE_SECONDS_MIN,
} from '../core/content';
import { normalizeDifficulty } from '../core/difficulty';
import {
  clampIncomePerRound,
  clampInitialGold,
  clampLossBase,
  clampXpPerRound,
  DEFAULT_LOSS_BASE,
  INCOME_PER_ROUND_DEFAULT,
  INITIAL_GOLD_DEFAULT,
  XP_PER_ROUND_DEFAULT,
} from '../core/economy';
import type { Difficulty, HistoryEntry, Profile, SaveData, Settings } from '../core/types';

export const STORAGE_KEY = 'sanguo-chess:profile:v1';
export const SAVE_VERSION = 1;

export const DEFAULT_SFX_VOLUME = 70;
export const DEFAULT_BGM_VOLUME = 50;

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.round(v)));
}

export function defaultProfile(): Profile {
  return {
    gamesPlayed: 0,
    bestRank: 8,
    unlockedUnitIds: [],
    statsByUnit: {},
    history: [],
  };
}

export function defaultSettings(): Settings {
  return {
    speed: 1,
    damageNumbers: true,
    lossBase: DEFAULT_LOSS_BASE,
    sound: true,
    prepareSeconds: PREPARE_SECONDS,
    sfxVolume: DEFAULT_SFX_VOLUME,
    bgmVolume: DEFAULT_BGM_VOLUME,
    bgmMuted: false,
    difficulty: 'normal',
    customNumbersEnabled: false,
    customInitialGold: INITIAL_GOLD_DEFAULT,
    customIncomePerRound: INCOME_PER_ROUND_DEFAULT,
    customXpPerRound: XP_PER_ROUND_DEFAULT,
  };
}

export function defaultSave(): SaveData {
  return { version: 1, profile: defaultProfile(), settings: defaultSettings() };
}

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function getStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* 隐私模式等场景下不可用 */
  }
  return null;
}

export function loadSave(storage: StorageLike | null = getStorage()): SaveData {
  if (!storage) return defaultSave();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return defaultSave();
    const data = JSON.parse(raw) as Partial<SaveData> | null;
    if (!data || data.version !== SAVE_VERSION) return defaultSave();
    const profile: Profile = { ...defaultProfile(), ...(data.profile ?? {}) };
    const settings: Settings = { ...defaultSettings(), ...(data.settings ?? {}) };
    profile.gamesPlayed = Number.isFinite(profile.gamesPlayed) ? Math.max(0, profile.gamesPlayed) : 0;
    profile.bestRank = Number.isFinite(profile.bestRank)
      ? Math.min(8, Math.max(1, profile.bestRank))
      : 8;
    profile.unlockedUnitIds = Array.isArray(profile.unlockedUnitIds)
      ? profile.unlockedUnitIds.filter((x) => typeof x === 'string')
      : [];
    profile.statsByUnit =
      profile.statsByUnit && typeof profile.statsByUnit === 'object' ? profile.statsByUnit : {};
    profile.history = Array.isArray(profile.history) ? profile.history.slice(-20) : [];
    settings.speed = settings.speed === 2 ? 2 : 1;
    settings.damageNumbers = settings.damageNumbers !== false;
    settings.lossBase = clampLossBase(settings.lossBase ?? DEFAULT_LOSS_BASE);
    settings.sound = settings.sound !== false;
    settings.prepareSeconds = clampInt(
      settings.prepareSeconds,
      PREPARE_SECONDS_MIN,
      PREPARE_SECONDS_MAX,
      PREPARE_SECONDS
    );
    settings.sfxVolume = clampInt(settings.sfxVolume, 0, 100, DEFAULT_SFX_VOLUME);
    settings.bgmVolume = clampInt(settings.bgmVolume, 0, 100, DEFAULT_BGM_VOLUME);
    settings.bgmMuted = settings.bgmMuted === true;
    settings.difficulty = normalizeDifficulty(settings.difficulty);
    settings.customNumbersEnabled = settings.customNumbersEnabled === true;
    settings.customInitialGold = clampInitialGold(settings.customInitialGold);
    settings.customIncomePerRound = clampIncomePerRound(settings.customIncomePerRound);
    settings.customXpPerRound = clampXpPerRound(settings.customXpPerRound);
    return { version: 1, profile, settings };
  } catch {
    return defaultSave();
  }
}

export function saveSave(data: SaveData, storage: StorageLike | null = getStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* 配额不足或隐私模式时忽略 */
  }
}

export function recordBattleResult(
  save: SaveData,
  opts: { difficulty: Difficulty; rank: number; rounds: number; comp: string[]; date?: string }
): void {
  const p = save.profile;
  p.gamesPlayed += 1;
  p.bestRank = Math.min(p.bestRank, opts.rank);
  const entry: HistoryEntry = {
    date: opts.date ?? new Date().toISOString(),
    rank: opts.rank,
    rounds: opts.rounds,
    difficulty: opts.difficulty,
    comp: [...opts.comp],
  };
  p.history.push(entry);
  if (p.history.length > 20) p.history = p.history.slice(-20);
}

/** 首次购买即解锁图鉴；同时记录购买次数与最高星级 */
export function recordPurchase(save: SaveData, defId: string, star = 1): void {
  const p = save.profile;
  if (!p.unlockedUnitIds.includes(defId)) p.unlockedUnitIds.push(defId);
  const stat = p.statsByUnit[defId] ?? { purchases: 0, maxStar: 1 };
  stat.purchases += 1;
  stat.maxStar = Math.max(stat.maxStar, star);
  p.statsByUnit[defId] = stat;
}

export function recordUnitStar(save: SaveData, defId: string, star: number): void {
  const p = save.profile;
  const stat = p.statsByUnit[defId] ?? { purchases: 0, maxStar: 1 };
  stat.maxStar = Math.max(stat.maxStar, star);
  p.statsByUnit[defId] = stat;
}
