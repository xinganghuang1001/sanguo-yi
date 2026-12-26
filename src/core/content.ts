import unitsJson from '../data/units.json';
import traitsJson from '../data/traits.json';
import augmentsJson from '../data/augments.json';
import shopOddsJson from '../data/shopOdds.json';
import aiJson from '../data/ai.json';
import aiTemplatesJson from '../data/aiTemplates.json';
import { type AiDef, type AugmentDef, type TraitDef, type UnitDef, type TemplateId } from './types';

export const UNIT_LIST: UnitDef[] = unitsJson as unknown as UnitDef[];
export const UNIT_MAP: Record<string, UnitDef> = Object.fromEntries(UNIT_LIST.map((u) => [u.id, u]));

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
export const PREPARE_SECONDS = 30;
export const PREPARE_SECONDS_MIN = 10;
export const PREPARE_SECONDS_MAX = 180;
export const AUGMENT_ROUNDS = [2, 6, 10];

export const POOL_BY_COST: Record<number, number> = { 1: 20, 2: 18, 3: 16, 4: 12, 5: 9 };

// 升级所需经验：等级 → 升到下一级所需
export const XP_NEED: Record<number, number> = { 3: 6, 4: 12, 5: 20, 6: 36, 7: 56 };

export const STAR_MULT: Record<number, number> = { 1: 1, 2: 1.8, 3: 3.24 };

export const AUGMENT_RARITY_COLORS: Record<string, string> = { common: '#7f9bb8', rare: '#e0b24a' };
