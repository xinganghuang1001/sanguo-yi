import type { CombatUnit, EffectEntry, EffectType } from './types';

export const EPS = 1e-9;

export function isExpired(expiresAt: number, now: number): boolean {
  if (expiresAt === Infinity) return false;
  return now + EPS >= expiresAt;
}

export function applyEffect(
  unit: CombatUnit,
  type: EffectType,
  duration: number,
  now: number,
  data: { percent?: number; chance?: number; damage?: number; sourceUid?: number; skillId?: string } = {}
): void {
  if (!unit.alive) return;
  const expiresAt = duration === Infinity ? Infinity : now + duration;
  const existing = unit.effects.find(
    (e) => e.type === type && e.sourceUid === data.sourceUid && e.skillId === data.skillId
  );
  if (existing) {
    existing.expiresAt = Math.max(existing.expiresAt, expiresAt);
    if (data.percent !== undefined) existing.percent = data.percent;
    if (data.chance !== undefined) existing.chance = data.chance;
    if (data.damage !== undefined) existing.damage = data.damage;
    return;
  }
  const entry: EffectEntry = { type, expiresAt, ...data };
  unit.effects.push(entry);
}

export function pruneUnit(unit: CombatUnit, now: number): void {
  if (unit.effects.length && unit.effects.some((e) => isExpired(e.expiresAt, now))) {
    unit.effects = unit.effects.filter((e) => !isExpired(e.expiresAt, now));
  }
  if (unit.shields.length && unit.shields.some((s) => s.amount <= EPS || isExpired(s.expiresAt, now))) {
    unit.shields = unit.shields.filter((s) => s.amount > EPS && !isExpired(s.expiresAt, now));
  }
  if (unit.burn && isExpired(unit.burn.expiresAt, now)) unit.burn = null;
}

export function hasEffect(unit: CombatUnit, type: EffectType, now: number): boolean {
  return unit.effects.some((e) => e.type === type && !isExpired(e.expiresAt, now));
}

export function sumPercent(unit: CombatUnit, type: EffectType, now: number): number {
  let sum = 0;
  for (const e of unit.effects) {
    if (e.type === type && !isExpired(e.expiresAt, now)) sum += e.percent ?? 0;
  }
  return sum;
}

export function getLatestEffect(unit: CombatUnit, type: EffectType, now: number): EffectEntry | null {
  let found: EffectEntry | null = null;
  for (const e of unit.effects) {
    if (e.type === type && !isExpired(e.expiresAt, now)) found = e;
  }
  return found;
}

export function totalShield(unit: CombatUnit): number {
  let sum = 0;
  for (const s of unit.shields) if (s.amount > 0) sum += s.amount;
  return sum;
}

export function getLeechRatio(unit: CombatUnit, now: number): number {
  let ratio = 0;
  for (const s of unit.shields) {
    if (s.leech && s.amount > EPS && !isExpired(s.expiresAt, now)) ratio = Math.max(ratio, s.leech);
  }
  return ratio;
}

export function getThorns(unit: CombatUnit, now: number): number {
  let thorns = 0;
  for (const s of unit.shields) {
    if (s.thorns && s.amount > EPS && !isExpired(s.expiresAt, now)) thorns = Math.max(thorns, s.thorns);
  }
  return thorns;
}

export function effectiveAtk(unit: CombatUnit, now: number): number {
  let v = (unit.atk + unit.atkBonus) * (1 + sumPercent(unit, 'atkMod', now));
  if (unit.xuezhan) {
    const lost = 1 - unit.hp / unit.maxHp;
    const steps = Math.max(0, Math.floor(lost / 0.1 + 1e-9));
    const bonus = Math.min(unit.xuezhan.max, steps * unit.xuezhan.per10);
    v *= 1 + bonus;
  }
  return Math.max(0, v);
}

export function effectiveAs(unit: CombatUnit, now: number): number {
  const slow = Math.min(0.8, Math.max(0, sumPercent(unit, 'slow', now)));
  const haste = sumPercent(unit, 'asMod', now);
  return Math.max(0.1, unit.as * (1 + haste - slow));
}

export function effectiveArmor(unit: CombatUnit, now: number): number {
  const sunder = Math.min(0.9, Math.max(0, sumPercent(unit, 'sunder', now)));
  let armor = unit.armor * (1 - sunder);
  // 曹仁专属：护盾存在期间护甲 +15%（由武器效果在战斗初始化时设置）
  if (
    unit.shieldArmorPct > 0 &&
    unit.shields.some((s) => s.amount > EPS && !isExpired(s.expiresAt, now))
  ) {
    armor *= 1 + unit.shieldArmorPct;
  }
  return Math.max(0, armor);
}

export function effectiveMr(unit: CombatUnit): number {
  return Math.max(0, unit.mr);
}

export function effectiveCritChance(unit: CombatUnit, now: number): number {
  let c = unit.critChance;
  for (const e of unit.effects) {
    if (e.type === 'critMod' && !isExpired(e.expiresAt, now)) c += e.chance ?? 0;
  }
  return Math.max(0, Math.min(1, c));
}

export function effectiveCritDamage(unit: CombatUnit, now: number): number {
  let d = unit.critDamage;
  for (const e of unit.effects) {
    if (e.type === 'critMod' && !isExpired(e.expiresAt, now)) d += e.damage ?? 0;
  }
  return d;
}

export function effectiveDmgReduce(unit: CombatUnit, now: number): number {
  const v = unit.dmgReduce + sumPercent(unit, 'dmgReduce', now);
  return Math.max(0, Math.min(0.9, v));
}

export function effectiveVulnerable(unit: CombatUnit, now: number): number {
  let value = sumPercent(unit, 'vulnerable', now);
  // 貂蝉专属：目标沉默期间受到伤害 +10%
  if (hasEffect(unit, 'silence', now)) {
    value += sumPercent(unit, 'silenceVuln', now);
  }
  return Math.max(0, value);
}

export function effectiveDmgUp(unit: CombatUnit, now: number): number {
  return Math.max(0, sumPercent(unit, 'dmgUp', now));
}
