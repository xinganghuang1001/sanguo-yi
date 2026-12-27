import { BOARD_CELLS, MAX_LEVEL, POOL_BY_COST, SHOP_ODDS, UNIT_LIST, UNIT_MAP } from './content';
import { applyXp, REFRESH_COST, XP_BUY_AMOUNT } from './economy';
import { equipDefaultExclusiveWeapon } from './equipment';
import type { Rng } from './rng';
import type { GameState, PlayerState, UnitInstance } from './types';

export interface ActionResult {
  ok: boolean;
  message?: string;
}

export interface BuyResult extends ActionResult {
  merged?: { defId: string; star: number }[];
  uid?: number;
}

export interface SellResult extends ActionResult {
  gold?: number;
}

export interface XpResult extends ActionResult {
  leveled?: number;
  level?: number;
}

export interface UnitLocation {
  zone: 'board' | 'bench';
  index: number;
}

export function initPool(): Record<string, number> {
  const pool: Record<string, number> = {};
  for (const u of UNIT_LIST) {
    pool[u.id] = POOL_BY_COST[u.cost] ?? 0;
  }
  return pool;
}

/** 抽取 5 个商店槽位（会直接扣减卡池） */
export function drawShopSlots(
  pool: Record<string, number>,
  level: number,
  rng: Rng
): (string | null)[] {
  const odds = SHOP_ODDS[level] ?? SHOP_ODDS[8] ?? [15, 22, 30, 23, 10];
  const slots: (string | null)[] = [];
  for (let i = 0; i < 5; i++) {
    const tiers: { cost: number; weight: number }[] = [];
    for (let cost = 1; cost <= 5; cost++) {
      const weight = odds[cost - 1] ?? 0;
      if (weight <= 0) continue;
      const hasStock = UNIT_LIST.some((u) => u.cost === cost && (pool[u.id] ?? 0) > 0);
      if (!hasStock) continue;
      tiers.push({ cost, weight });
    }
    if (tiers.length === 0) {
      slots.push(null);
      continue;
    }
    const totalWeight = tiers.reduce((s, t) => s + t.weight, 0);
    let roll = rng.next() * totalWeight;
    let chosenCost = tiers[tiers.length - 1].cost;
    for (const t of tiers) {
      roll -= t.weight;
      if (roll < 0) {
        chosenCost = t.cost;
        break;
      }
    }
    const candidates = UNIT_LIST.filter(
      (u) => u.cost === chosenCost && (pool[u.id] ?? 0) > 0
    );
    const stockTotal = candidates.reduce((s, u) => s + (pool[u.id] ?? 0), 0);
    let r2 = rng.next() * stockTotal;
    let picked = candidates[candidates.length - 1].id;
    for (const u of candidates) {
      r2 -= pool[u.id] ?? 0;
      if (r2 < 0) {
        picked = u.id;
        break;
      }
    }
    pool[picked] = (pool[picked] ?? 0) - 1;
    slots.push(picked);
  }
  return slots;
}

export function returnOneToPool(state: GameState, defId: string | null): void {
  if (!defId) return;
  const def = UNIT_MAP[defId];
  if (!def) return;
  const cap = POOL_BY_COST[def.cost] ?? 0;
  state.pool[defId] = Math.min(cap, (state.pool[defId] ?? 0) + 1);
}

/** 将商店未购买的卡归还卡池并清空槽位 */
export function returnAllShop(state: GameState): void {
  for (const slot of state.shop.slots) returnOneToPool(state, slot);
  state.shop.slots = [null, null, null, null, null];
}

export function boardUnitCount(player: PlayerState): number {
  return player.board.reduce((n, u) => n + (u ? 1 : 0), 0);
}

export function benchFreeIndex(player: PlayerState): number {
  return player.bench.findIndex((u) => u === null);
}

export function hasStar3(player: PlayerState, defId: string): boolean {
  return (
    player.board.some((u) => u && u.defId === defId && u.star === 3) ||
    player.bench.some((u) => u && u.defId === defId && u.star === 3)
  );
}

/**
 * 三合一合成：同名同星 3 个 → 下一星。
 * 优先从备战席取素材，场上单位参与时直接在场上升级。
 */
export function mergeUnits(
  state: GameState,
  player: PlayerState,
  defId: string
): { defId: string; star: number }[] {
  const merged: { defId: string; star: number }[] = [];
  let guard = 0;
  while (guard++ < 12) {
    let didMerge = false;
    for (const star of [1, 2] as const) {
      const boardIdx: number[] = [];
      const benchIdx: number[] = [];
      player.board.forEach((u, i) => {
        if (u && u.defId === defId && u.star === star) boardIdx.push(i);
      });
      player.bench.forEach((u, i) => {
        if (u && u.defId === defId && u.star === star) benchIdx.push(i);
      });
      if (boardIdx.length + benchIdx.length < 3) continue;

      const keepOnBoard = boardIdx.length > 0;
      const keepBoardIdx = keepOnBoard ? boardIdx[0] : -1;
      const keepBenchIdx = keepOnBoard ? -1 : benchIdx[0];
      const spareBench = benchIdx.filter((i) => i !== keepBenchIdx);
      const spareBoard = boardIdx.filter((i) => i !== keepBoardIdx);
      const removeBench = spareBench.slice(0, 2);
      const removeBoard = spareBoard.slice(0, 2 - removeBench.length);

      // 合成保留主单位的武器；主单位未装备时继承被消耗素材上的武器，避免误丢装备
      const keptUnit = keepOnBoard ? player.board[keepBoardIdx] : player.bench[keepBenchIdx];
      const inheritedWeapon = [
        ...removeBench.map((i) => player.bench[i]?.weaponId),
        ...removeBoard.map((i) => player.board[i]?.weaponId),
      ].find((id): id is string => !!id);
      if (keptUnit && !keptUnit.weaponId && inheritedWeapon) keptUnit.weaponId = inheritedWeapon;

      for (const i of removeBench) player.bench[i] = null;
      for (const i of removeBoard) player.board[i] = null;
      const targetStar = (star + 1) as 2 | 3;
      if (keptUnit) keptUnit.star = targetStar;
      merged.push({ defId, star: targetStar });
      didMerge = true;
      break;
    }
    if (!didMerge) break;
  }
  if (hasStar3(player, defId)) state.pool[defId] = 0;
  return merged;
}

export function buyUnit(state: GameState, slotIndex: number): BuyResult {
  const player = state.players[0];
  const defId = state.shop.slots[slotIndex];
  if (!defId) return { ok: false, message: '空槽位' };
  const def = UNIT_MAP[defId];
  if (!def) return { ok: false, message: '未知武将' };
  if (hasStar3(player, defId)) return { ok: false, message: '该武将已满星' };
  if (player.gold < def.cost) {
    return { ok: false, message: `金币不足（差 ${def.cost - player.gold}）` };
  }
  const benchIdx = benchFreeIndex(player);
  if (benchIdx < 0) return { ok: false, message: '备战席已满' };
  player.gold -= def.cost;
  const unit: UnitInstance = { uid: state.nextUid++, defId, star: 1 };
  equipDefaultExclusiveWeapon(unit);
  player.bench[benchIdx] = unit;
  state.shop.slots[slotIndex] = null;
  const merged = mergeUnits(state, player, defId);
  return { ok: true, uid: unit.uid, merged };
}

export function refreshShop(state: GameState): ActionResult {
  const player = state.players[0];
  const cost = state.refreshCost;
  if (player.gold < cost) {
    return { ok: false, message: `金币不足（刷新需 ${cost} 金）` };
  }
  if (cost > 0) player.gold -= cost;
  state.shop.locked = false;
  returnAllShop(state);
  state.shop.slots = drawShopSlots(state.pool, player.level, state.shopRng);
  return { ok: true };
}

/** 锁定/解锁商店：1 金锁定，使商店保留到下一回合开始并自动解锁 */
export function toggleShopLock(state: GameState): ActionResult {
  if (state.shop.locked) {
    state.shop.locked = false;
    return { ok: true, message: '已解锁商店' };
  }
  const player = state.players[0];
  if (player.gold < 1) return { ok: false, message: '金币不足（锁定需 1 金）' };
  player.gold -= 1;
  state.shop.locked = true;
  return { ok: true, message: '已锁定：下回合保留当前商店（自动解锁）' };
}

/** 一键上阵：按近战前排 / 远程后排补位，直到名额或备战席用尽 */
export function autoDeploy(state: GameState): ActionResult & { moved?: number } {
  const player = state.players[0];
  const frontOrder = [3, 7, 11, 15, 2, 6, 10, 14, 1, 5, 9, 13, 0, 4, 8, 12];
  const backOrder = [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15];
  let moved = 0;
  for (let pass = 0; pass < 8; pass++) {
    if (boardUnitCount(player) >= player.level) break;
    let benchIdx = -1;
    for (let i = 0; i < player.bench.length; i++) {
      if (player.bench[i]) {
        benchIdx = i;
        break;
      }
    }
    if (benchIdx < 0) break;
    const unit = player.bench[benchIdx]!;
    const def = UNIT_MAP[unit.defId];
    const order = def && def.range <= 1 ? frontOrder : backOrder;
    let target = -1;
    for (const idx of order) {
      if (!player.board[idx]) {
        target = idx;
        break;
      }
    }
    if (target < 0) break;
    player.board[target] = unit;
    player.bench[benchIdx] = null;
    moved++;
  }
  if (moved === 0) {
    return {
      ok: false,
      message: boardUnitCount(player) >= player.level ? '上阵名额已满或备战席为空' : '没有可上阵的单位',
    };
  }
  return { ok: true, moved, message: `已上阵 ${moved} 名单位` };
}

/** 同名卡升星提示：再买几张可升 2★ / 3★（无该武将时返回 null） */
export function starUpHint(player: PlayerState, defId: string): string | null {
  if (hasStar3(player, defId)) return null;
  const units = [...player.board, ...player.bench].filter(
    (u): u is UnitInstance => !!u && u.defId === defId
  );
  if (!units.length) return null;
  const copies = units.reduce((s, u) => s + (u.star === 1 ? 1 : u.star === 2 ? 3 : 9), 0);
  const afterBuy = copies + 1;
  if (afterBuy >= 9) return '买下即升 3★';
  if (copies < 3) {
    const need = 3 - afterBuy;
    return need <= 0 ? '买下即升 2★' : `已有 ${copies} 张 · 再买 ${need} 张升 2★`;
  }
  const need = 9 - afterBuy;
  return need <= 0 ? '买下即升 3★' : `已有 ${copies} 张 · 再买 ${need} 张升 3★`;
}

export function sellUnit(state: GameState, loc: UnitLocation): SellResult {
  const player = state.players[0];
  const arr = loc.zone === 'board' ? player.board : player.bench;
  const unit = arr[loc.index];
  if (!unit) return { ok: false, message: '没有单位' };
  arr[loc.index] = null;
  const def = UNIT_MAP[unit.defId];
  const mult = unit.star === 1 ? 1 : unit.star === 2 ? 3 : 9;
  const refund = def.cost * mult;
  player.gold += refund;
  const otherStar3 = hasStar3(player, unit.defId);
  if (!otherStar3) {
    const cap = POOL_BY_COST[def.cost] ?? 0;
    state.pool[unit.defId] = Math.min(cap, (state.pool[unit.defId] ?? 0) + mult);
  }
  return { ok: true, gold: refund, message: `+${refund} 金` };
}

export function buyXp(state: GameState): XpResult {
  const player = state.players[0];
  if (player.level >= MAX_LEVEL) return { ok: false, message: '已达最高等级' };
  if (player.gold < player.xpBuyCost) {
    return { ok: false, message: `金币不足（差 ${player.xpBuyCost - player.gold}）` };
  }
  player.gold -= player.xpBuyCost;
  const res = applyXp(player.level, player.xp, XP_BUY_AMOUNT);
  player.level = res.level;
  player.xp = res.xp;
  return { ok: true, leveled: res.levelsGained, level: player.level };
}

export function moveUnit(state: GameState, from: UnitLocation, to: UnitLocation): ActionResult {
  const player = state.players[0];
  if (from.zone === to.zone && from.index === to.index) return { ok: false };
  if (to.zone === 'board' && (to.index < 0 || to.index >= BOARD_CELLS)) {
    return { ok: false, message: '目标格非法' };
  }
  const fromArr = from.zone === 'board' ? player.board : player.bench;
  const moving = fromArr[from.index];
  if (!moving) return { ok: false, message: '没有单位' };
  const target = to.zone === 'board' ? player.board[to.index] : player.bench[to.index];
  if (from.zone === 'bench' && to.zone === 'board' && !target) {
    if (boardUnitCount(player) >= player.level) {
      return { ok: false, message: '上阵名额已满' };
    }
  }
  if (from.zone === 'board' && to.zone === 'board') {
    player.board[to.index] = moving;
    player.board[from.index] = target;
  } else if (from.zone === 'bench' && to.zone === 'bench') {
    player.bench[to.index] = moving;
    player.bench[from.index] = target;
  } else if (from.zone === 'bench' && to.zone === 'board') {
    player.board[to.index] = moving;
    player.bench[from.index] = target;
  } else {
    player.bench[to.index] = moving;
    player.board[from.index] = target;
  }
  return { ok: true };
}
