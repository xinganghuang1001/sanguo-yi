import { WEAPON_MAP } from './content';
import { isExpired } from './effects';
import type { BattleContext, DamageOpts } from './combat';
import type { CombatUnit, WeaponEffectDef } from './types';

export type WeaponEffectParams = Record<string, number | string | boolean>;

/**
 * 专属效果处理器：每个效果 id 对应一个处理器，按战斗事件分派。
 * 新增武器时优先只追加 JSON；只有需要新的触发时机或新效果类型时，才在此注册处理器。
 */
export interface WeaponEffectHandler {
  onCombatStart?: (
    ctx: BattleContext,
    unit: CombatUnit,
    p: WeaponEffectParams
  ) => void;
  modifySkillParams?: (
    ctx: BattleContext,
    caster: CombatUnit,
    skillId: string,
    params: Record<string, number>,
    p: WeaponEffectParams
  ) => void;
  onSkillCastEnd?: (
    ctx: BattleContext,
    caster: CombatUnit,
    skillId: string,
    params: Record<string, number>,
    hits: number[],
    p: WeaponEffectParams
  ) => void;
  onSkillHit?: (
    ctx: BattleContext,
    caster: CombatUnit,
    target: CombatUnit,
    skillId: string,
    p: WeaponEffectParams
  ) => void;
  /** 返回伤害倍率（1 = 不修改） */
  modifyDamage?: (
    ctx: BattleContext,
    caster: CombatUnit,
    target: CombatUnit,
    opts: DamageOpts,
    p: WeaponEffectParams
  ) => number;
  onKill?: (
    ctx: BattleContext,
    killer: CombatUnit,
    victim: CombatUnit,
    skillId: string,
    p: WeaponEffectParams
  ) => void;
  /** 返回修改后的护盾基础值 */
  modifyShield?: (
    ctx: BattleContext,
    unit: CombatUnit,
    base: number,
    p: WeaponEffectParams
  ) => number;
}

function num(p: WeaponEffectParams, key: string, fallback = 0): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function uniqueAliveTargets(ctx: BattleContext, hits: number[]): CombatUnit[] {
  const seen = new Set<number>();
  const list: CombatUnit[] = [];
  for (const uid of hits) {
    if (seen.has(uid)) continue;
    seen.add(uid);
    const u = ctx.unitByUid(uid);
    if (u && u.alive) list.push(u);
  }
  return list;
}

export const WEAPON_EFFECT_HANDLERS: Record<string, WeaponEffectHandler> = {
  // 曹仁·八门金锁盾：护盾 +20%，护盾存在期间护甲 +15%
  caoren_bamen_guard: {
    onCombatStart(_ctx, unit, p) {
      unit.shieldArmorPct = num(p, 'armorPct');
    },
    modifyShield(_ctx, _unit, base, p) {
      return base * (1 + num(p, 'shieldPct'));
    },
  },

  // 乐进·先登破阵弩：先登命中时攻速 +4%，最多 3 层，持续 4 秒
  yuejin_vanguard_stack: {
    onSkillHit(ctx, caster, _target, _skillId, p) {
      const per = num(p, 'asPctPerStack');
      const max = Math.max(1, Math.round(num(p, 'maxStacks', 3)));
      const duration = num(p, 'duration', 4);
      if (per <= 0) return;
      const existing = caster.effects.find(
        (e) =>
          e.type === 'asMod' &&
          e.skillId === 'weapon_yuejin_stack' &&
          !isExpired(e.expiresAt, ctx.now)
      );
      const prev = existing ? Math.round((existing.percent ?? 0) / per) : 0;
      const stacks = Math.min(max, prev + 1);
      ctx.applyEffect(caster, 'asMod', duration, {
        percent: stacks * per,
        sourceUid: caster.uid,
        skillId: 'weapon_yuejin_stack',
      });
    },
  },

  // 张郃·巧变连环弩：破甲 30%，对目标身后追加 30% 伤害
  zhanghe_adapt_followup: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.sunder = num(p, 'sunder', params.sunder);
    },
    onSkillCastEnd(ctx, caster, skillId, params, hits, p) {
      const firstUid = hits[0];
      if (firstUid === undefined) return;
      const target = ctx.unitByUid(firstUid);
      if (!target) return;
      const dr = Math.sign(target.r - caster.r);
      const dc = Math.sign(target.c - caster.c);
      if (dr === 0 && dc === 0) return;
      const br = target.r + dr;
      const bc = target.c + dc;
      if (!ctx.inBounds(br, bc)) return;
      const behind = ctx.aliveAt(br, bc);
      if (!behind || behind.team === caster.team) return;
      ctx.dealDamage(caster, behind, params.damage * num(p, 'followUpPct', 0.3), 'physical', {
        skillId,
        extra: true,
        hit: false,
      });
    },
  },

  // 张辽·威震逍遥槊：低血目标伤害 +20%，击杀后恐惧周围 1 格敌人 1 秒
  zhangliao_raid_terror: {
    modifyDamage(_ctx, _caster, target, _opts, p) {
      const threshold = num(p, 'lowHpThreshold', 0.35);
      return target.hp / target.maxHp < threshold ? 1 + num(p, 'lowHpBonus', 0.2) : 1;
    },
    onKill(ctx, killer, victim, _skillId, p) {
      const radius = num(p, 'fearRadius', 1);
      const duration = num(p, 'fearDuration', 1);
      const victims = ctx.units.filter(
        (u) =>
          u.alive &&
          u.team === victim.team &&
          u.uid !== victim.uid &&
          ctx.dist(u, victim) <= radius
      );
      for (const v of victims) {
        ctx.applyEffect(v, 'fear', duration, {
          sourceUid: killer.uid,
          skillId: 'weapon_zhangliao_fear',
        });
      }
    },
  },

  // 曹操·倚天七星剑：领域 +1 秒，友军增伤 20%
  caocao_domain_override: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.duration += num(p, 'durationBonus', 1);
      params.allyDmgUp = num(p, 'allyDmgUp', 0.2);
    },
  },

  // 张飞·丈八蛇矛：嘲讽 +0.3 秒，被嘲讽敌人攻击 -10% 持续 2 秒
  zhangfei_bridge_roar: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.tauntDuration += num(p, 'tauntBonus', 0.3);
    },
    onSkillCastEnd(ctx, caster, _skillId, _params, hits, p) {
      for (const v of uniqueAliveTargets(ctx, hits)) {
        ctx.applyEffect(v, 'atkMod', num(p, 'atkDownDuration', 2), {
          percent: -num(p, 'atkDown', 0.1),
          sourceUid: caster.uid,
          skillId: 'weapon_zhangfei_roar',
        });
      }
    },
  },

  // 刘备·雌雄双股剑：额外治疗 1 名友军，攻击加成 20%
  liubei_benevolence_gift: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.atkBonus = num(p, 'atkBonus', 0.2);
    },
    onSkillCastEnd(ctx, caster, _skillId, params, _hits, p) {
      const extra = Math.max(1, Math.round(num(p, 'extraTargets', 1)));
      const baseCount = Math.max(1, Math.round(params.targets ?? 2));
      const allies = ctx
        .alliesOf(caster, true)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.uid - b.uid);
      for (let i = 0; i < extra; i++) {
        const target = allies[baseCount + i];
        if (!target) break;
        ctx.heal(caster, target, params.heal, {
          skillId: 'liubei_benevolence',
          text: '仁德',
        });
        ctx.applyEffect(target, 'atkMod', params.duration, {
          percent: params.atkBonus,
          sourceUid: caster.uid,
          skillId: 'liubei_benevolence',
        });
      }
    },
  },

  // 黄忠·百步落日军弓：暴击伤害 190%，距离 ≥4 格伤害 +20%
  huangzhong_shot_aim: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.critMultiplier = num(p, 'critMultiplier', 1.9);
    },
    modifyDamage(ctx, caster, target, _opts, p) {
      const far = num(p, 'farThreshold', 4);
      return ctx.dist(caster, target) >= far ? 1 + num(p, 'farBonus', 0.2) : 1;
    },
  },

  // 关羽·青龙偃月刀：斩杀阈值 40%，每命中 1 名敌人护盾 +20
  guanyu_blade_crescent: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.executeThreshold = num(p, 'executeThreshold', 0.4);
      params.shieldPerHit += num(p, 'shieldPerHitBonus', 20);
    },
  },

  // 诸葛亮·八阵鹤羽扇：敌方攻速额外 -5%，己方全体减伤 10% 持续 3 秒
  zhugeliang_wind_blessing: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.asSlow += num(p, 'asSlowBonus', 0.05);
    },
    onSkillCastEnd(ctx, caster, _skillId, _params, _hits, p) {
      for (const ally of ctx.alliesOf(caster, true)) {
        ctx.applyEffect(ally, 'dmgReduce', num(p, 'duration', 3), {
          percent: num(p, 'dmgReduce', 0.1),
          sourceUid: caster.uid,
          skillId: 'weapon_zhugeliang_blessing',
        });
      }
    },
  },

  // 甘宁·锦帆铃弓：连射 +1
  ganning_sail_volley: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.hits += num(p, 'hitsBonus', 1);
    },
  },

  // 孙尚香·枭姬连珠弓：额外 1 支箭，命中不同目标时该箭伤害 +5%
  sunshangxiang_bow_volley: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.arrows += num(p, 'arrowsBonus', 1);
    },
    modifyDamage(ctx, _caster, target, _opts, p) {
      const cast = ctx.activeCast;
      if (!cast || cast.firstTargetUid === undefined) return 1;
      if (target.uid === cast.firstTargetUid) return 1;
      return 1 + num(p, 'differentTargetBonus', 0.05);
    },
  },

  // 黄盖·苦肉赤焰鞭：苦肉消耗 12%，眩晕 +0.2 秒，自身减伤 15% 持续 2 秒
  huanggai_sacrifice_feint: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.hpCost = num(p, 'hpCost', 0.12);
      params.stunDuration += num(p, 'stunBonus', 0.2);
    },
    onSkillCastEnd(ctx, caster, _skillId, _params, _hits, p) {
      ctx.applyEffect(caster, 'dmgReduce', num(p, 'duration', 2), {
        percent: num(p, 'dmgReduce', 0.15),
        sourceUid: caster.uid,
        skillId: 'weapon_huanggai_feint',
      });
    },
  },

  // 周瑜·顾曲赤焰剑：持续时间 +1 秒
  zhouyu_fire_redcliff: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.duration += num(p, 'durationBonus', 1);
    },
  },

  // 陆逊·连营焚天扇：灼烧传播目标 3 名
  luxun_chain_spread: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.spreadCount = num(p, 'spreadCount', 3);
    },
  },

  // 公孙瓒·白马义从弓：额外攻击 1 名敌人，攻速加成持续 5 秒
  gongsunzan_cavalry_white: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.extraTargets += num(p, 'extraTargetsBonus', 1);
      params.duration = num(p, 'duration', 5);
    },
  },

  // 董卓·暴虐饕餮刀：护盾 +10%，吸血 38%
  dongzhuo_tyranny_feast: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.leechRatio = num(p, 'leechRatio', 0.38);
    },
    modifyShield(_ctx, _unit, base, p) {
      return base * (1 + num(p, 'shieldPct', 0.1));
    },
  },

  // 貂蝉·闭月离间扇：眩晕 +0.15 秒，易伤 +2.5%，沉默期间受到伤害 +5%
  diaochan_sow_chain: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.stunDuration += num(p, 'stunBonus', 0.15);
      params.vulnerable += num(p, 'vulnerableBonus', 0.025);
    },
    onSkillCastEnd(ctx, caster, _skillId, params, _hits, p) {
      const target = ctx.nearestEnemy(caster);
      if (!target || !target.alive) return;
      ctx.applyEffect(target, 'silenceVuln', params.silenceDuration, {
        percent: num(p, 'silenceDamageBonus', 0.05),
        sourceUid: caster.uid,
        skillId: 'weapon_diaochan_silence',
      });
    },
  },

  // 张角·太平黄天杖：额外命中 1 名敌人，回复生命 +10%
  zhangjiao_thunder_yellow: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.targets += num(p, 'targetsBonus', 1);
      params.healPerHit *= 1 + num(p, 'healPct', 0.1);
    },
  },

  // 吕布·方天画戟：连锁上限 6，每次击杀回复 10% 最大生命
  lvbu_unrivaled_halberd: {
    modifySkillParams(_ctx, _caster, _skillId, params, p) {
      params.maxChain += num(p, 'maxChainBonus', 1);
    },
    onKill(ctx, killer, _victim, _skillId, p) {
      if (!killer.alive) return;
      const amount = killer.maxHp * num(p, 'healMaxHpPct', 0.1);
      if (amount > 0) {
        ctx.healRaw(killer, killer, amount, '无双', 'lvbu_unrivaled');
      }
    },
  },
};

export const WEAPON_EFFECT_IDS = Object.keys(WEAPON_EFFECT_HANDLERS);

export function hasWeaponEffectHandler(effectId: string): boolean {
  return !!WEAPON_EFFECT_HANDLERS[effectId];
}

interface ExclusiveContext {
  effect: WeaponEffectDef;
  handler: WeaponEffectHandler;
  params: WeaponEffectParams;
}

function exclusiveContext(unit: CombatUnit): ExclusiveContext | null {
  if (!unit.exclusiveWeapon || !unit.weaponEffectId || !unit.weaponId) return null;
  const weapon = WEAPON_MAP[unit.weaponId];
  if (!weapon) return null;
  const handler = WEAPON_EFFECT_HANDLERS[unit.weaponEffectId];
  if (!handler) return null;
  return {
    effect: weapon.exclusiveEffect,
    handler,
    params: weapon.exclusiveEffect.params,
  };
}

function matchesSkill(effect: WeaponEffectDef, skillId: string | undefined): boolean {
  if (!effect.trigger.skillId) return true;
  return effect.trigger.skillId === skillId;
}

export function onWeaponCombatStart(ctx: BattleContext, unit: CombatUnit): void {
  const info = exclusiveContext(unit);
  if (!info) return;
  info.handler.onCombatStart?.(ctx, unit, info.params);
}

export function modifyWeaponSkillParams(
  ctx: BattleContext,
  caster: CombatUnit,
  skillId: string,
  params: Record<string, number>
): void {
  const info = exclusiveContext(caster);
  if (!info || !matchesSkill(info.effect, skillId)) return;
  info.handler.modifySkillParams?.(ctx, caster, skillId, params, info.params);
}

export function onWeaponSkillCastEnd(
  ctx: BattleContext,
  caster: CombatUnit,
  skillId: string,
  params: Record<string, number>,
  hits: number[]
): void {
  const info = exclusiveContext(caster);
  if (!info || !matchesSkill(info.effect, skillId)) return;
  info.handler.onSkillCastEnd?.(ctx, caster, skillId, params, hits, info.params);
}

export function onWeaponSkillHit(
  ctx: BattleContext,
  caster: CombatUnit,
  target: CombatUnit,
  skillId: string | undefined
): void {
  if (!skillId) return;
  const info = exclusiveContext(caster);
  if (!info || !matchesSkill(info.effect, skillId)) return;
  info.handler.onSkillHit?.(ctx, caster, target, skillId, info.params);
}

export function modifyWeaponDamage(
  ctx: BattleContext,
  caster: CombatUnit,
  target: CombatUnit,
  opts: DamageOpts
): number {
  const info = exclusiveContext(caster);
  if (!info || !matchesSkill(info.effect, opts.skillId)) return 1;
  return info.handler.modifyDamage?.(ctx, caster, target, opts, info.params) ?? 1;
}

export function onWeaponKill(
  ctx: BattleContext,
  killer: CombatUnit,
  victim: CombatUnit,
  skillId: string | undefined
): void {
  if (!skillId) return;
  const info = exclusiveContext(killer);
  if (!info || !matchesSkill(info.effect, skillId)) return;
  info.handler.onKill?.(ctx, killer, victim, skillId, info.params);
}

export function modifyWeaponShield(
  ctx: BattleContext,
  unit: CombatUnit,
  base: number,
  skillId: string | undefined
): number {
  const info = exclusiveContext(unit);
  if (!info || !matchesSkill(info.effect, skillId)) return base;
  return   info.handler.modifyShield?.(ctx, unit, base, info.params) ?? base;
}
