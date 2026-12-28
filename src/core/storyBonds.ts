import { STORY_BOND_LIST, STORY_BOND_MAP, UNIT_MAP } from './content';
import { hasEffect } from './effects';
import type { BattleContext, DamageOpts } from './combat';
import type { CombatUnit, StoryBondDef } from './types';

type Params = Record<string, number | string | boolean>;

function num(p: Params, key: string, fallback = 0): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function bondParams(id: string): Params {
  return STORY_BOND_MAP[id]?.params ?? {};
}

/**
 * 计算场上已激活的典故羁绊：所需武将必须全部同时上阵（同名武将只计 1 次）。
 * 不依赖阵营/职业羁绊，独立结算，可与它们叠加生效。
 */
export function computeActiveStoryBonds(unitDefIds: string[]): StoryBondDef[] {
  const unique = new Set(unitDefIds);
  return STORY_BOND_LIST.filter((bond) => bond.unitIds.every((id) => unique.has(id)));
}

/** 当前阵容还缺少哪些武将才能激活该典故羁绊（已激活返回空数组） */
export function missingStoryBondUnits(unitDefIds: string[], bond: StoryBondDef): string[] {
  const unique = new Set(unitDefIds);
  return bond.unitIds.filter((id) => !unique.has(id));
}

/** 把典故名称转成可读文本（UI 使用） */
export function storyBondUnitNames(bond: StoryBondDef): string[] {
  return bond.unitIds.map((id) => UNIT_MAP[id]?.name ?? id);
}

/**
 * 战斗初始化：为每支队伍判定典故羁绊并应用开局效果。
 * 在羁绊/强化/事件/武器之后、初始法力之前调用。
 * 同一典故的所有成员都会记录 bondFlags，供后续阵亡/免死等一次性触发使用。
 */
export function applyStoryBondsOnStart(ctx: BattleContext, teamUnits: CombatUnit[]): void {
  void ctx;
  const active = computeActiveStoryBonds(teamUnits.map((u) => u.defId));
  for (const bond of active) {
    const members = teamUnits.filter((u) => bond.unitIds.includes(u.defId));
    for (const u of members) {
      if (!u.storyBonds.includes(bond.id)) u.storyBonds.push(bond.id);
    }
    const p = bond.params;
    switch (bond.id) {
      case 'bond_taoyuan': {
        const atkPct = num(p, 'atkPct');
        const hpPct = num(p, 'hpPct');
        for (const u of members) {
          u.atk *= 1 + atkPct;
          const delta = u.maxHp * hpPct;
          u.maxHp += delta;
          u.hp += delta;
        }
        break;
      }
      case 'bond_chibi': {
        for (const u of members) u.skillPower += num(p, 'skillPower');
        break;
      }
      case 'bond_fuci': {
        for (const u of members) {
          if (u.defId === 'dongzhuo') {
            u.shields.push({
              amount: u.maxHp * num(p, 'shieldPct'),
              expiresAt: Infinity,
              skillId: 'bond_fuci',
            });
            u.lifesteal += num(p, 'lifesteal');
          } else if (u.defId === 'lvbu') {
            u.atk *= 1 + num(p, 'lvbuAtkPct');
          }
        }
        break;
      }
      case 'bond_lianhuan': {
        // 技能参数修改（貂蝉离间控制时间）与伤害加成在战斗钩子中处理
        break;
      }
      case 'bond_kurou': {
        for (const u of members) {
          if (u.defId === 'zhouyu') {
            u.skillPower += num(p, 'zhouyuSkillPower');
            u.manaStart += num(p, 'zhouyuManaStart');
          } else if (u.defId === 'huanggai') {
            u.dmgReduce += num(p, 'huanggaiDmgReduce');
          }
        }
        break;
      }
      case 'bond_sangu': {
        for (const u of members) {
          if (u.defId === 'zhugeliang') {
            u.manaStart += num(p, 'manaStart');
            u.skillPower += num(p, 'skillPower');
          }
        }
        break;
      }
      case 'bond_qingmei': {
        const hpPct = num(p, 'hpPct');
        const atkPct = num(p, 'atkPct');
        const shield = num(p, 'shield');
        for (const u of members) {
          const delta = u.maxHp * hpPct;
          u.maxHp += delta;
          u.hp += delta;
          u.atk *= 1 + atkPct;
          if (shield > 0) {
            u.shields.push({ amount: shield, expiresAt: Infinity, skillId: 'bond_qingmei' });
          }
        }
        break;
      }
      case 'bond_lianyin': {
        const asPct = num(p, 'asPct');
        const atkPct = num(p, 'atkPct');
        const rangeBonus = num(p, 'rangeBonus');
        for (const u of members) {
          u.as *= 1 + asPct;
          u.atk *= 1 + atkPct;
          if (u.defId === 'sunshangxiang') u.range += rangeBonus;
        }
        break;
      }
      case 'bond_yuanmen': {
        for (const u of members) {
          if (u.defId === 'lvbu') {
            u.atk *= 1 + num(p, 'lvbuAtkPct');
            u.critChance += num(p, 'lvbuCritChance');
          } else if (u.defId === 'liubei') {
            u.dmgReduce += num(p, 'liubeiDmgReduce');
          }
        }
        break;
      }
      case 'bond_huarong': {
        for (const u of members) {
          if (u.defId === 'caocao') u.atk *= 1 + num(p, 'caocaoAtkPct');
        }
        break;
      }
      case 'bond_changsha': {
        const critChance = num(p, 'critChance');
        const critDamage = num(p, 'critDamage');
        for (const u of members) {
          u.critChance += critChance;
          u.critDamage += critDamage;
        }
        break;
      }
      case 'bond_lianying': {
        for (const u of members) {
          if (u.defId === 'luxun') u.skillPower += num(p, 'luxunSkillPower');
          else if (u.defId === 'liubei') {
            const delta = u.maxHp * num(p, 'liubeiHpPct');
            u.maxHp += delta;
            u.hp += delta;
          }
        }
        break;
      }
      case 'bond_wuzi': {
        const atkPct = num(p, 'atkPct');
        const asPct = num(p, 'asPct');
        for (const u of members) {
          u.atk *= 1 + atkPct;
          u.as *= 1 + asPct;
        }
        break;
      }
      case 'bond_fengyi': {
        for (const u of members) {
          if (u.defId === 'lvbu') {
            u.critChance += num(p, 'lvbuCritChance');
            u.critDamage += num(p, 'lvbuCritDamage');
          } else if (u.defId === 'diaochan') {
            u.manaStart += num(p, 'diaochanManaStart');
            u.dmgReduce += num(p, 'diaochanDmgReduce');
          }
        }
        break;
      }
      default:
        break;
    }
  }
}

/** 施法时修改技能参数（连环保控制时长 / 三顾茅庐治疗量 / 连营灼烧伤害） */
export function modifyStoryBondSkillParams(
  caster: CombatUnit,
  skillId: string,
  params: Record<string, number>
): void {
  if (!caster.storyBonds.length) return;
  if (caster.storyBonds.includes('bond_lianhuan') && skillId === 'diaochan_sow') {
    // 易伤保持原时长，仅眩晕与沉默延长
    if (params.vulnerableDuration === undefined) {
      params.vulnerableDuration = params.silenceDuration ?? 0;
    }
    params.stunDuration += num(bondParams('bond_lianhuan'), 'ccBonus', 0.3);
    params.silenceDuration += num(bondParams('bond_lianhuan'), 'ccBonus', 0.3);
  }
  if (caster.storyBonds.includes('bond_sangu') && skillId === 'liubei_benevolence') {
    params.heal *= 1 + num(bondParams('bond_sangu'), 'healPct', 0.2);
  }
  if (caster.storyBonds.includes('bond_lianying') && skillId === 'luxun_chain') {
    params.burnDps *= 1 + num(bondParams('bond_lianying'), 'burnPct', 0.2);
  }
}

/** 伤害倍率：连环计——吕布、董卓对被眩晕或沉默的敌人伤害提高 */
export function storyBondDamageMult(ctx: BattleContext, src: CombatUnit, dst: CombatUnit): number {
  let mult = 1;
  if (
    src.storyBonds.includes('bond_lianhuan') &&
    (src.defId === 'lvbu' || src.defId === 'dongzhuo')
  ) {
    const controlled =
      hasEffect(dst, 'stun', ctx.now) || hasEffect(dst, 'silence', ctx.now);
    if (controlled) mult *= 1 + num(bondParams('bond_lianhuan'), 'controlledDmgBonus', 0.15);
  }
  return mult;
}

/** 技能命中：火烧赤壁——周瑜、诸葛亮的技能命中敌人时附加灼烧 */
export function onStoryBondSkillHit(
  ctx: BattleContext,
  src: CombatUnit,
  dst: CombatUnit,
  opts: DamageOpts
): void {
  if (!src.alive || !dst.alive) return;
  if (!src.storyBonds.includes('bond_chibi')) return;
  if (!opts.skillId || opts.isAttack || opts.dot || opts.burn || opts.extra) return;
  const p = bondParams('bond_chibi');
  ctx.applyBurn(dst, num(p, 'burnDps', 30), num(p, 'burnDuration', 2), src.uid, false, 0);
}

/** 阵亡触发：桃园三结义（兄弟首次阵亡时其余存活兄弟回复与加速）、父慈子孝（另一方攻击力提升） */
export function onStoryBondDeath(ctx: BattleContext, deadUnit: CombatUnit): void {
  if (!deadUnit.storyBonds.length) return;

  if (
    deadUnit.storyBonds.includes('bond_taoyuan') &&
    !deadUnit.bondFlags['bond_taoyuan_triggered']
  ) {
    const p = bondParams('bond_taoyuan');
    const healPct = num(p, 'siblingHealPct', 0.2);
    const asPct = num(p, 'siblingAsPct', 0.15);
    const duration = num(p, 'siblingAsDuration', 4);
    const siblings = ctx.units.filter((u) => u.storyBonds.includes('bond_taoyuan'));
    for (const u of siblings) u.bondFlags['bond_taoyuan_triggered'] = true;
    for (const ally of siblings) {
      if (!ally.alive || ally.team !== deadUnit.team) continue;
      ctx.healRaw(null, ally, ally.maxHp * healPct, '桃园结义', 'bond_taoyuan');
      ctx.applyEffect(ally, 'asMod', duration, {
        percent: asPct,
        sourceUid: deadUnit.uid,
        skillId: 'bond_taoyuan',
      });
    }
  }

  if (
    deadUnit.storyBonds.includes('bond_fuci') &&
    !deadUnit.bondFlags['bond_fuci_triggered']
  ) {
    const p = bondParams('bond_fuci');
    const atkPct = num(p, 'rageAtkPct', 0.25);
    const kin = ctx.units.filter((u) => u.storyBonds.includes('bond_fuci'));
    for (const u of kin) u.bondFlags['bond_fuci_triggered'] = true;
    for (const ally of kin) {
      if (!ally.alive || ally.team !== deadUnit.team) continue;
      ally.atk *= 1 + atkPct;
      ctx.emit({
        type: 'effect',
        dstUid: ally.uid,
        srcUid: deadUnit.uid,
        text: 'bond_fuci',
        skillId: 'bond_fuci',
        value: Math.round(atkPct * 100),
      });
    }
  }
}

/**
 * 致命伤害免死：华容道——关羽首次受到致命伤害时保留 1 点生命，
 * 并获得短时间减伤（每场战斗限一次）。
 */
export function tryStoryBondSurvive(ctx: BattleContext, dst: CombatUnit): boolean {
  if (!dst.alive) return false;
  if (
    dst.defId !== 'guanyu' ||
    !dst.storyBonds.includes('bond_huarong') ||
    dst.bondFlags['bond_huarong_used']
  ) {
    return false;
  }
  dst.bondFlags['bond_huarong_used'] = true;
  dst.hp = 1;
  const p = bondParams('bond_huarong');
  const duration = num(p, 'wardDuration', 3);
  const dmgReduce = num(p, 'wardDmgReduce', 0.4);
  ctx.applyEffect(dst, 'dmgReduce', duration, {
    percent: dmgReduce,
    sourceUid: dst.uid,
    skillId: 'bond_huarong',
  });
  ctx.emit({
    type: 'effect',
    dstUid: dst.uid,
    srcUid: dst.uid,
    text: 'bond_huarong',
    skillId: 'bond_huarong',
    value: Math.round(dmgReduce * 100),
  });
  return true;
}
