import {
  UNIT_MAP,
  WEAPON_LIST,
  WEAPON_MAP,
  WEAPON_PRICES,
  WEAPON_STAT_LABELS,
  WEAPON_STAT_ORDER,
  weaponPrice,
} from './content';
import type {
  CombatUnit,
  GameState,
  PlayerState,
  ShopState,
  UnitInstance,
  WeaponDef,
  WeaponStatKey,
} from './types';
import type { UnitLocation } from './shop';

export const WEAPON_SLOT_PREFIX = 'weapon:';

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
 * 当前对局可用的武器库：只包含玩家已购买（在装备背包中）的武器。
 * 武器唯一归属：未购买的武器不会出现在装备列表里。
 */
export function getOwnedWeapons(player: PlayerState): WeaponDef[] {
  const list: WeaponDef[] = [];
  for (const id of player.ownedWeapons) {
    const w = WEAPON_MAP[id];
    if (w) list.push(w);
  }
  return list;
}
/**
 * 兼容旧调用：返回全量武器定义（图鉴/校验/规则展示用）。
 * 对局内装备弹窗请使用 getOwnedWeapons(player)，只展示已购买武器。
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

export function isExclusiveWeaponFor(weapon: WeaponDef | null | undefined, unitDefId: string): boolean {
  return !!weapon && weapon.exclusiveUnitId === unitDefId;
}

export function getWeaponOwnerName(weapon: WeaponDef): string {
  return UNIT_MAP[weapon.exclusiveUnitId]?.name ?? weapon.exclusiveUnitId;
}

export function weaponShopPrice(weapon: WeaponDef): number {
  return weapon.price ?? weaponPrice(weapon.rarity);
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

/** 商店槽位里的武器 id（非武器槽返回 null） */
export function weaponIdFromSlot(slot: string | null | undefined): string | null {
  if (!slot || !slot.startsWith(WEAPON_SLOT_PREFIX)) return null;
  return slot.slice(WEAPON_SLOT_PREFIX.length);
}

export function isWeaponSlot(slot: string | null | undefined): boolean {
  return !!slot && slot.startsWith(WEAPON_SLOT_PREFIX);
}

export function weaponSlotContent(weaponId: string): string {
  return `${WEAPON_SLOT_PREFIX}${weaponId}`;
}

export interface WeaponShopEntry {
  weapon: WeaponDef;
  price: number;
}

/**
 * 玩家背包中尚未装备到任何角色上的武器（可直接装备给当前角色）。
 */
export function idleOwnedWeapons(player: PlayerState): WeaponDef[] {
  const equipped = new Set<string>();
  for (const u of [...player.board, ...player.bench]) {
    if (u?.weaponId) equipped.add(u.weaponId);
  }
  return sortWeaponsForDisplay(getOwnedWeapons(player).filter((w) => !equipped.has(w.id)));
}

/**
 * 在玩家棋盘/备战席中查找某件武器当前装备者（武器唯一归属）。
 */
export function findWeaponHolder(
  player: PlayerState,
  weaponId: string,
  excludeUid?: number
): { zone: 'board' | 'bench'; index: number; unit: UnitInstance } | null {
  for (const zone of ['board', 'bench'] as const) {
    const arr = zone === 'board' ? player.board : player.bench;
    for (let i = 0; i < arr.length; i++) {
      const u = arr[i];
      if (!u || u.uid === excludeUid) continue;
      if (u.weaponId === weaponId) return { zone, index: i, unit: u };
    }
  }
  return null;
}

/** 武器购买：扣金币、进入装备背包、清空槽位；每件武器只能购买一次 */
export function buyWeaponFromSlot(state: GameState, slotIndex: number): EquipResult {
  const player = state.players[0];
  const slot = state.shop.slots[slotIndex];
  const weaponId = weaponIdFromSlot(slot);
  if (!weaponId) return { ok: false, message: '该槽位不是装备' };
  const weapon = getWeaponById(weaponId);
  if (!weapon) return { ok: false, message: '未知装备' };
  if (player.ownedWeapons.includes(weapon.id)) {
    return { ok: false, message: '该装备已购买（每件限购 1 次）' };
  }
  const price = weaponShopPrice(weapon);
  if (player.gold < price) {
    return { ok: false, message: `金币不足（差 ${price - player.gold}）` };
  }
  player.gold -= price;
  player.ownedWeapons.push(weapon.id);
  state.shop.slots[slotIndex] = null;
  return { ok: true, weapon, message: `已购买 ${weapon.name}` };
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

/**
 * 对局内装备入口（玩家侧）：只允许准备阶段操作。
 * 规则：只能装备已购买的武器；一件武器同时只能被一名角色装备（武器唯一归属）。
 * 若目标武器正被另一名角色装备，将自动从其身上卸下后再装备给当前角色。
 */
export function equipWeaponAt(state: GameState, loc: UnitLocation, weaponId: string): EquipResult {
  if (state.phase !== 'prepare') return { ok: false, message: '只能准备阶段装备武器' };
  const player = state.players[0];
  if (!player) return { ok: false, message: '没有玩家' };
  const unit = getPlayerUnitAt(state, loc);
  if (!unit) return { ok: false, message: '该位置没有单位' };
  const weapon = getWeaponById(weaponId);
  if (!weapon) return { ok: false, message: `未知武器：${weaponId}` };
  if (!player.ownedWeapons.includes(weapon.id)) {
    return { ok: false, message: '尚未购买该装备，请在商店购买后再装备' };
  }
  const holder = findWeaponHolder(player, weapon.id, unit.uid);
  if (holder) holder.unit.weaponId = null;
  unit.weaponId = weapon.id;
  return {
    ok: true,
    weapon,
    message: holder ? `${weapon.name} 已从其他角色转移到当前角色` : undefined,
  };
}

export function unequipWeaponAt(state: GameState, loc: UnitLocation): EquipResult {
  if (state.phase !== 'prepare') return { ok: false, message: '只能准备阶段卸下武器' };
  const unit = getPlayerUnitAt(state, loc);
  if (!unit) return { ok: false, message: '该位置没有单位' };
  return unequipWeaponOnUnit(unit);
}

/** 某件武器当前是否已被玩家某一单位装备（用于装备弹窗显示归属） */
export function equippedHolderAt(
  state: GameState,
  weaponId: string
): { zone: 'board' | 'bench'; index: number; unit: UnitInstance } | null {
  const player = state.players[0];
  if (!player) return null;
  return findWeaponHolder(player, weaponId);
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

/** 按稀有度取价格表（供 UI/校验使用） */
export function weaponPriceForRarity(rarity: WeaponDef['rarity']): number {
  return WEAPON_PRICES[rarity] ?? WEAPON_PRICES.common;
}

/**
 * 一键智能穿戴：先给未装备的专属角色穿上自己的专属武器，再把剩余空闲武器
 * 依次装给尚未装备的角色（优先棋盘，其次备战席）。每件武器仍只属于一名角色。
 */
export function autoEquipWeapons(state: GameState): { ok: boolean; count: number; message?: string } {
  if (state.phase !== 'prepare') return { ok: false, count: 0, message: '只能准备阶段装备武器' };
  const player = state.players[0];
  if (!player) return { ok: false, count: 0, message: '没有玩家' };
  if (player.ownedWeapons.length === 0) return { ok: false, count: 0, message: '装备背包为空，请先在商店购买' };
  const idle = idleOwnedWeapons(player);
  if (idle.length === 0) return { ok: false, count: 0, message: '所有已购装备都已穿戴' };

  const units: UnitInstance[] = [];
  for (const u of [...player.board, ...player.bench]) if (u) units.push(u);
  if (units.length === 0) return { ok: false, count: 0, message: '场上没有武将' };

  let count = 0;
  const remaining = [...idle];
  // 1) 专属角色优先穿自己的专属武器
  for (const unit of units) {
    if (unit.weaponId) continue;
    const exclusiveId = getExclusiveWeaponIdForUnit(unit.defId);
    if (!exclusiveId) continue;
    const idx = remaining.findIndex((w) => w.id === exclusiveId);
    if (idx < 0) continue;
    unit.weaponId = remaining[idx].id;
    remaining.splice(idx, 1);
    count++;
  }
  // 2) 其余空闲武器依次装给还没有武器的角色
  for (const unit of units) {
    if (remaining.length === 0) break;
    if (unit.weaponId) continue;
    unit.weaponId = remaining.shift()!.id;
    count++;
  }
  if (count === 0) {
    return { ok: false, count: 0, message: '没有可穿戴的空闲装备或空位角色' };
  }
  return { ok: true, count, message: `已智能穿戴 ${count} 件装备` };
}

/** 商店槽位里的武器槽是否可被商店显示为武器卡 */
export function parseWeaponSlot(slot: string | null | undefined): WeaponShopEntry | null {
  const id = weaponIdFromSlot(slot);
  if (!id) return null;
  const weapon = getWeaponById(id);
  if (!weapon) return null;
  return { weapon, price: weaponShopPrice(weapon) };
}

export type ShopSlotView =
  | { kind: 'empty'; slot: null }
  | { kind: 'unit'; defId: string }
  | { kind: 'weapon'; weapon: WeaponDef; price: number };

export function describeShopSlot(slot: string | null): ShopSlotView {
  if (!slot) return { kind: 'empty', slot: null };
  const weapon = parseWeaponSlot(slot);
  if (weapon) return { kind: 'weapon', weapon: weapon.weapon, price: weapon.price };
  return { kind: 'unit', defId: slot };
}
