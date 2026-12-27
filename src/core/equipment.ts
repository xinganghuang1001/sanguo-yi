import {
  UNIT_MAP,
  WEAPON_LIST,
  WEAPON_MAP,
  WEAPON_STAT_LABELS,
  WEAPON_STAT_ORDER,
} from './content';
import type {
  CombatUnit,
  GameState,
  UnitInstance,
  WeaponDef,
  WeaponStatKey,
} from './types';
import type { UnitLocation } from './shop';

export interface EquipResult {
  ok: boolean;
  message?: string;
  weapon?: WeaponDef;
}

export interface WeaponStatEntry {
  key: WeaponStatKey;
  label: string;
  value: number;
  display: string;
}

/**
 * 当前版本可用武器库。
 * 武器不消耗、不唯一：同一武器可被多名角色同时装备。
 * 后续若加入掉落/商店/解锁，只需替换此函数的数据来源，装备与战斗层无需改动。
 */
export function getAvailableWeapons(): WeaponDef[] {
  return WEAPON_LIST;
}

export function getWeaponById(id: string | null | undefined): WeaponDef | null {
  if (!id) return null;
  return WEAPON_MAP[id] ?? null;
}

const EXCLUSIVE_WEAPON_BY_UNIT: Record<string, WeaponDef> = Object.fromEntries(
  WEAPON_LIST.map((w) => [w.exclusiveUnitId, w])
);

/** 武将对应的专属武器（当前 20 名武将均有一件） */
export function getExclusiveWeaponForUnit(unitDefId: string): WeaponDef | null {
  return EXCLUSIVE_WEAPON_BY_UNIT[unitDefId] ?? null;
}

export function getExclusiveWeaponIdForUnit(unitDefId: string): string | null {
  return EXCLUSIVE_WEAPON_BY_UNIT[unitDefId]?.id ?? null;
}

/** 新获得单位默认装备自己的专属武器；玩家之后仍可在装备弹窗中自由更换 */
export function equipDefaultExclusiveWeapon(unit: UnitInstance): void {
  if (unit.weaponId) return;
  const id = getExclusiveWeaponIdForUnit(unit.defId);
  if (id) unit.weaponId = id;
}

export function isExclusiveWeaponFor(weapon: WeaponDef | null | undefined, unitDefId: string): boolean {
  return !!weapon && weapon.exclusiveUnitId === unitDefId;
}

export function getWeaponOwnerName(weapon: WeaponDef): string {
  return UNIT_MAP[weapon.exclusiveUnitId]?.name ?? weapon.exclusiveUnitId;
}

export function formatWeaponStatValue(key: WeaponStatKey, value: number): string {
  return key === 'as' ? `+${value.toFixed(2)}` : `+${Math.round(value)}`;
}

export function weaponBaseStatsEntries(weapon: WeaponDef): WeaponStatEntry[] {
  const entries: WeaponStatEntry[] = [];
  for (const key of WEAPON_STAT_ORDER) {
    const value = weapon.baseStats[key];
    if (value === undefined) continue;
    entries.push({
      key,
      label: WEAPON_STAT_LABELS[key],
      value,
      display: formatWeaponStatValue(key, value),
    });
  }
  return entries;
}

export function weaponStatsText(weapon: WeaponDef): string {
  return weaponBaseStatsEntries(weapon)
    .map((e) => `${e.label} ${e.display}`)
    .join(' · ');
}

export function sortWeaponsForDisplay(weapons: WeaponDef[]): WeaponDef[] {
  return [...weapons].sort(
    (a, b) => a.tier - b.tier || a.name.localeCompare(b.name, 'zh-Hans-CN') || a.id.localeCompare(b.id)
  );
}

/** 仅修改单位实例上的武器引用；校验武器是否存在 */
export function equipWeaponOnUnit(unit: UnitInstance, weaponId: string | null): EquipResult {
  if (!weaponId) {
    unit.weaponId = null;
    return { ok: true };
  }
  const weapon = getWeaponById(weaponId);
  if (!weapon) return { ok: false, message: `未知武器：${weaponId}` };
  unit.weaponId = weapon.id;
  return { ok: true, weapon };
}

export function unequipWeaponOnUnit(unit: UnitInstance): EquipResult {
  unit.weaponId = null;
  return { ok: true };
}

function getPlayerUnitAt(state: GameState, loc: UnitLocation): UnitInstance | null {
  const player = state.players[0];
  if (!player) return null;
  const arr = loc.zone === 'board' ? player.board : player.bench;
  if (loc.index < 0 || loc.index >= arr.length) return null;
  return arr[loc.index] ?? null;
}

/** 对局内装备入口（玩家侧）：只允许准备阶段操作 */
export function equipWeaponAt(state: GameState, loc: UnitLocation, weaponId: string): EquipResult {
  if (state.phase !== 'prepare') return { ok: false, message: '只能准备阶段装备武器' };
  const unit = getPlayerUnitAt(state, loc);
  if (!unit) return { ok: false, message: '该位置没有单位' };
  return equipWeaponOnUnit(unit, weaponId);
}

export function unequipWeaponAt(state: GameState, loc: UnitLocation): EquipResult {
  if (state.phase !== 'prepare') return { ok: false, message: '只能准备阶段卸下武器' };
  const unit = getPlayerUnitAt(state, loc);
  if (!unit) return { ok: false, message: '该位置没有单位' };
  return unequipWeaponOnUnit(unit);
}

/**
 * 把武器基础属性直接加算到战斗单位上。
 * 约定在羁绊/强化/事件增益之后应用，保证配置中的 +生命/+攻击 等数值稳定可预期。
 */
export function applyWeaponBaseStats(unit: CombatUnit, weapon: WeaponDef): void {
  const s = weapon.baseStats;
  if (s.atk) unit.atk += s.atk;
  if (s.armor) unit.armor += s.armor;
  if (s.mr) unit.mr += s.mr;
  if (s.as) unit.as += s.as;
  if (s.hp) {
    unit.maxHp += s.hp;
    unit.hp += s.hp;
  }
}
