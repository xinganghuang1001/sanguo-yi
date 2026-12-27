import type { Faction, UnitClass } from '../core/types';

export type BattleFxKey =
  | 'slash'
  | 'thrust'
  | 'whip'
  | 'heavyCleave'
  | 'hitSpark'
  | 'critHit'
  | 'arrow'
  | 'fireball'
  | 'fireRing'
  | 'zapHit';

export interface BattleFxRequest {
  effect: BattleFxKey;
  /** 并发已满时优先保留高优先级特效（暴击/关键技能高于普攻起手） */
  priority: number;
  /** 像素画布的缩放倍率（1 = pixelfx 原始像素尺寸） */
  scale: number;
  /** 动画时间倍率；>1 可缩短长特效在快节奏战斗中的占用时间 */
  timeScale: number;
  layer: 'back' | 'front';
  /** 特效锚点：self = 施法/攻击者，target = 受击目标 */
  anchor: 'self' | 'target';
  /** 指定生命周期（秒，已按战斗回放时间计算）；缺省使用 pixelfx 原始时长 */
  ttl?: number;
  /** 投射物：从 anchor 位置飞向目标位置 */
  projectile?: boolean;
  /** 传给 pixelfx 的调色板（会按特效默认色阶重采样） */
  palette?: string[];
  /** 同一施法者同一技能在短时间内的多段命中只触发一次 */
  oncePerCast?: boolean;
}

export interface BattleFxActor {
  defId: string;
  cls: UnitClass;
  faction: Faction;
}

/** 普通攻击的起手与命中视觉间隔，与回放中 0.22 秒前冲动画的峰值对齐 */
export const ATTACK_HIT_DELAY = 0.11;

/** 同一技能多段命中只触发一次关键特效的时间窗 */
export const SKILL_FX_COOLDOWN = 0.45;

const FACTION_MAGIC_PALETTES: Record<Faction, string[]> = {
  wei: ['#0d1530', '#17265c', '#2543a3', '#3a6fe0', '#64a8ff', '#a8dcff', '#dcf4ff', '#ffffff', '#ffffff'],
  shu: ['#2a1608', '#6b3c10', '#b8701a', '#f0b42e', '#ffe27a', '#fff6cf', '#ffffff', '#ffffff', '#ffffff'],
  wu: ['#2a0c10', '#5c1414', '#a3241a', '#e0481c', '#ff8a2a', '#ffc23d', '#fff0a0', '#ffffff', '#ffffff'],
  qun: ['#180d2e', '#2e175c', '#4e2999', '#7442d6', '#9d6bff', '#c8a4ff', '#e9d7ff', '#ffffff', '#ffffff'],
};

const GREEN_SLASH_PALETTE = ['#0e2b1a', '#155c2e', '#1f8f45', '#3fcf6a', '#8af0a0', '#d6ffe0', '#ffffff'];
const RED_SLASH_PALETTE = ['#2a0c10', '#5c1414', '#a3241a', '#e0481c', '#ff8a2a', '#ffc23d', '#fff0a0'];
const GOLD_THRUST_PALETTE = ['#2a1608', '#6b3c10', '#b8701a', '#f0b42e', '#ffe27a', '#fff6cf', '#ffffff'];
const BLUE_THRUST_PALETTE = ['#101a33', '#1c2e66', '#2b4fa8', '#3f7de0', '#66b3ff', '#a3dcff', '#ffffff'];

const THRUST_UNITS = new Set(['zhangfei', 'zhangliao', 'lvbu']);

/** 普攻起手特效：按职业分投射物/近战，近战再按武器与角色细分 */
export function selectAttackStartFx(unit: BattleFxActor): BattleFxRequest {
  if (unit.defId === 'huanggai') {
    return {
      effect: 'whip',
      priority: 36,
      scale: 0.9,
      timeScale: 1.55,
      layer: 'front',
      anchor: 'self',
    };
  }
  if (unit.cls === 'archer') {
    return {
      effect: 'arrow',
      priority: 42,
      scale: 0.95,
      timeScale: 1,
      layer: 'front',
      anchor: 'self',
      projectile: true,
      ttl: ATTACK_HIT_DELAY,
    };
  }
  if (unit.cls === 'strategist') {
    return {
      effect: 'fireball',
      priority: 42,
      scale: 0.85,
      timeScale: 1,
      layer: 'front',
      anchor: 'self',
      projectile: true,
      ttl: ATTACK_HIT_DELAY,
      palette: FACTION_MAGIC_PALETTES[unit.faction],
    };
  }
  if (THRUST_UNITS.has(unit.defId)) {
    return {
      effect: 'thrust',
      priority: 36,
      scale: 0.85,
      timeScale: 1.2,
      layer: 'front',
      anchor: 'self',
      palette: unit.defId === 'lvbu' ? RED_SLASH_PALETTE : unit.defId === 'zhangliao' ? BLUE_THRUST_PALETTE : GOLD_THRUST_PALETTE,
    };
  }
  return {
    effect: 'slash',
    priority: 35,
    scale: 0.85,
    timeScale: 1.15,
    layer: 'front',
    anchor: 'self',
    palette: unit.defId === 'guanyu' ? GREEN_SLASH_PALETTE : unit.defId === 'dongzhuo' ? RED_SLASH_PALETTE : undefined,
  };
}

/** 普攻命中特效：暴击覆盖普通命中 */
export function selectNormalHitFx(isCrit: boolean): BattleFxRequest {
  if (isCrit) {
    return {
      effect: 'critHit',
      priority: 100,
      scale: 0.85,
      timeScale: 1.15,
      layer: 'front',
      anchor: 'target',
    };
  }
  return {
    effect: 'hitSpark',
    priority: 55,
    scale: 0.82,
    timeScale: 1.15,
    layer: 'front',
    anchor: 'target',
  };
}

const SKILL_HIT_FX: Record<string, BattleFxRequest> = {
  zhangjiao_thunder: {
    effect: 'zapHit',
    priority: 85,
    scale: 0.85,
    timeScale: 1.2,
    layer: 'front',
    anchor: 'target',
  },
  huangzhong_shot: {
    effect: 'critHit',
    priority: 90,
    scale: 0.85,
    timeScale: 1.15,
    layer: 'front',
    anchor: 'target',
    oncePerCast: true,
  },
  guanyu_blade: {
    effect: 'heavyCleave',
    priority: 80,
    scale: 0.8,
    timeScale: 1.55,
    layer: 'front',
    anchor: 'self',
    oncePerCast: true,
  },
  lvbu_unrivaled: {
    effect: 'heavyCleave',
    priority: 82,
    scale: 0.85,
    timeScale: 1.55,
    layer: 'front',
    anchor: 'self',
    oncePerCast: true,
  },
  zhouyu_fire: {
    effect: 'fireRing',
    priority: 75,
    scale: 0.78,
    timeScale: 1.9,
    layer: 'back',
    anchor: 'target',
    oncePerCast: true,
  },
  luxun_chain: {
    effect: 'fireRing',
    priority: 75,
    scale: 0.78,
    timeScale: 1.9,
    layer: 'back',
    anchor: 'target',
    oncePerCast: true,
  },
};

/** 命中类关键技能特效：仅对少量可映射技能触发 */
export function selectSkillHitFx(skillId: string | undefined): BattleFxRequest | null {
  if (!skillId) return null;
  return SKILL_HIT_FX[skillId] ?? null;
}

/** 施法瞬间触发的关键技能特效（自身为中心） */
export function selectSkillCastFx(skillId: string | undefined): BattleFxRequest | null {
  if (skillId === 'huanggai_sacrifice') {
    return {
      effect: 'fireRing',
      priority: 75,
      scale: 0.72,
      timeScale: 1.9,
      layer: 'back',
      anchor: 'self',
      oncePerCast: true,
    };
  }
  return null;
}
