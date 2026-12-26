import { AUGMENT_MAP } from './content';
import type { AugmentDef, CombatUnit } from './types';

/**
 * 应用 static 类强化到单个己方单位（在战斗初始化、羁绊之后调用）。
 */
export function applyAugmentStatic(unit: CombatUnit, augId: string): void {
  const def = AUGMENT_MAP[augId];
  if (!def || def.hook !== 'static') return;
  const p = def.params;
  switch (def.id) {
    case 'hubaoqi': {
      if (unit.cls !== p.class) return;
      unit.atk *= 1 + Number(p.atkPct);
      unit.as *= 1 + Number(p.asPct);
      break;
    }
    case 'jinnang': {
      if (unit.cls !== p.class) return;
      unit.manaStart += Number(p.manaStart);
      unit.skillPower += Number(p.skillPower);
      break;
    }
    case 'baibuchuanyang': {
      if (unit.cls !== p.class) return;
      unit.critChance += Number(p.critChance);
      unit.range += Number(p.range);
      break;
    }
    case 'xuezhan': {
      unit.xuezhan = { per10: Number(p.per10Pct), max: Number(p.max) };
      break;
    }
    case 'bingguishensu': {
      unit.as *= 1 + Number(p.asPct);
      unit.moveSpeed *= 1 + Number(p.moveSpeedPct);
      break;
    }
    case 'jingangbuhuai': {
      const delta = unit.maxHp * Number(p.hpPct);
      unit.maxHp += delta;
      unit.hp += delta;
      unit.armor += Number(p.armor);
      unit.mr += Number(p.mr);
      break;
    }
    case 'xinghuo': {
      unit.xinghuoTrue = Number(p.extraTrueDamage);
      break;
    }
    case 'sharpshooter': {
      unit.critChance += Number(p.critChance ?? 0);
      unit.critDamage += Number(p.critDamage ?? 0);
      break;
    }
    default:
      break;
  }
}

/**
 * combatStart 类强化的开局数值。返回对全体己方单位生效的护盾与初始法力加成。
 */
export function getAugmentStartBonus(augId: string): { shield: number; manaStart: number } {
  const def = AUGMENT_MAP[augId];
  if (!def || def.hook !== 'combatStart') return { shield: 0, manaStart: 0 };
  if (def.id === 'xianshou') {
    return { shield: Number(def.params.shield ?? 0), manaStart: Number(def.params.manaStart ?? 0) };
  }
  return { shield: 0, manaStart: 0 };
}

/**
 * economy 类强的即时效果（选择时触发）：返回金币与经验增量、买经验费用。
 */
export function getAugmentEconomyGrant(def: AugmentDef): { gold: number; xp: number; extraIncome: number; xpBuyCost: number | null } {
  const p = def.params;
  return {
    gold: Number(p.gold ?? 0),
    xp: Number(p.xp ?? 0),
    extraIncome: Number(p.extraIncome ?? 0),
    xpBuyCost: p.xpBuyCost !== undefined ? Number(p.xpBuyCost) : null,
  };
}
