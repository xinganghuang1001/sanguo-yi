import unitsJson from '../data/units.json';
import traitsJson from '../data/traits.json';
import augmentsJson from '../data/augments.json';
import weaponsJson from '../data/weapons.json';
import storyBondsJson from '../data/storyBonds.json';
import shopOddsJson from '../data/shopOdds.json';
import aiJson from '../data/ai.json';
import aiTemplatesJson from '../data/aiTemplates.json';
import {
  type AiDef,
  type AugmentDef,
  type StoryBondDef,
  type TraitDef,
  type UnitDef,
  type TemplateId,
  type WeaponBaseStats,
  type WeaponDef,
  type WeaponRarity,
  type WeaponStatKey,
} from './types';

export const UNIT_LIST: UnitDef[] = unitsJson as unknown as UnitDef[];
export const UNIT_MAP: Record<string, UnitDef> = Object.fromEntries(UNIT_LIST.map((u) => [u.id, u]));

export const WEAPON_LIST: WeaponDef[] = weaponsJson as unknown as WeaponDef[];
export const WEAPON_MAP: Record<string, WeaponDef> = Object.fromEntries(
  WEAPON_LIST.map((w) => [w.id, w])
);

export const STORY_BOND_LIST: StoryBondDef[] = storyBondsJson as unknown as StoryBondDef[];
export const STORY_BOND_MAP: Record<string, StoryBondDef> = Object.fromEntries(
  STORY_BOND_LIST.map((b) => [b.id, b])
);

export const TRAIT_LIST: TraitDef[] = traitsJson as unknown as TraitDef[];
export const TRAIT_MAP: Record<string, TraitDef> = Object.fromEntries(TRAIT_LIST.map((t) => [t.id, t]));

export const AUGMENT_LIST: AugmentDef[] = augmentsJson as unknown as AugmentDef[];
export const AUGMENT_MAP: Record<string, AugmentDef> = Object.fromEntries(AUGMENT_LIST.map((a) => [a.id, a]));

export const SHOP_ODDS: Record<number, number[]> = shopOddsJson as unknown as Record<number, number[]>;

export const AI_DEFS: AiDef[] = aiJson as unknown as AiDef[];

export const AI_TEMPLATES: Record<TemplateId, string[]> = aiTemplatesJson as unknown as Record<
  TemplateId,
  string[]
>;

export const FACTION_NAMES: Record<string, string> = { wei: '魏', shu: '蜀', wu: '吴', qun: '群' };
export const CLASS_NAMES: Record<string, string> = { vanguard: '猛将', strategist: '军师', archer: '弓弩' };
export const FACTION_COLORS: Record<string, string> = {
  wei: '#5b8def',
  shu: '#e05a4e',
  wu: '#3fbf7f',
  qun: '#b07be0',
};

export const BOARD_SIZE = 4;
export const BOARD_CELLS = 16;
export const BATTLE_COLS = 8;
export const BATTLE_ROWS = 4;
export const BENCH_SIZE = 8;
export const MAX_LEVEL = 8;
export const MAX_ROUND = 30;
export const PREPARE_SECONDS = 90;
export const PREPARE_SECONDS_MIN = 10;
export const PREPARE_SECONDS_MAX = 180;
export const AUGMENT_ROUNDS = [2, 6, 10];

export const POOL_BY_COST: Record<number, number> = { 1: 20, 2: 18, 3: 16, 4: 12, 5: 9 };

// 升级所需经验：等级 → 升到下一级所需
export const XP_NEED: Record<number, number> = { 3: 6, 4: 12, 5: 20, 6: 36, 7: 56 };

export const STAR_MULT: Record<number, number> = { 1: 1, 2: 1.8, 3: 3.24 };

export const AUGMENT_RARITY_COLORS: Record<string, string> = { common: '#7f9bb8', rare: '#e0b24a' };

// ---------- 武器/装备展示与校验常量 ----------

export const WEAPON_STAT_ORDER: WeaponStatKey[] = ['atk', 'armor', 'mr', 'hp', 'as'];

export const WEAPON_STAT_LABELS: Record<WeaponStatKey, string> = {
  atk: '攻击',
  armor: '护甲',
  mr: '魔抗',
  hp: '生命',
  as: '攻速',
};

export const WEAPON_STAT_RANGES: Record<WeaponStatKey, { min: number; max: number }> = {
  atk: { min: 4, max: 18 },
  armor: { min: 4, max: 10 },
  mr: { min: 6, max: 12 },
  hp: { min: 30, max: 90 },
  as: { min: 0.02, max: 0.03 },
};

export const WEAPON_RARITY_NAMES: Record<WeaponRarity, string> = {
  common: '普通',
  fine: '精良',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说',
};

export const WEAPON_RARITY_COLORS: Record<WeaponRarity, string> = {
  common: '#9aa7b5',
  fine: '#5cc98f',
  rare: '#4b9cf0',
  epic: '#c06be8',
  legendary: '#f0b93a',
};

export const WEAPON_RARITY_TIER: Record<WeaponRarity, number> = {
  common: 1,
  fine: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
};

/** 武器购买价格（金）：普通 2、精良 3、稀有 4、史诗 5、传说 6 */
export const WEAPON_PRICES: Record<WeaponRarity, number> = {
  common: 2,
  fine: 3,
  rare: 4,
  epic: 5,
  legendary: 6,
};

/** 每次商店刷新中，单个槽位刷出武器的基础概率（%）；越高越容易占掉武将槽 */
export const WEAPON_SHOP_CHANCE = 18;

/** 武器槽在商店中的四舍五入价格（按稀有度） */
export function weaponPrice(rarity: WeaponRarity): number {
  return WEAPON_PRICES[rarity] ?? WEAPON_PRICES.common;
}

/** 基础属性取值是否落在设计范围内（供校验与后续配置面板复用） */
export function isWeaponStatInRange(key: WeaponStatKey, value: number): boolean {
  const range = WEAPON_STAT_RANGES[key];
  return Number.isFinite(value) && value >= range.min && value <= range.max;
}

/** 便于类型提示：武器基础属性允许的键 */
export type WeaponBaseStatKey = keyof WeaponBaseStats;

