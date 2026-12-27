import {
  BOARD_CELLS,
  MAX_LEVEL,
  POOL_BY_COST,
  SHOP_ODDS,
  UNIT_LIST,
  UNIT_MAP,
  WEAPON_LIST,
  WEAPON_MAP,
} from './content';
import { applyXp, REFRESH_COST, XP_BUY_AMOUNT } from './economy';
import {
  buyWeaponFromSlot,
  isWeaponSlot,
  weaponIdFromSlot,
  weaponShopPrice,
} from './equipment';
import type { Rng } from './rng';
import type { GameState, PlayerState, UnitInstance } from './types';

/** 每个商店槽位刷出武器的基础概率（0–1）；其余为武将槽 */
export const WEAPON_SLOT_CHANCE = 0.18;

export interface ActionResult {
  ok: boolean;
  message?: string;
}

export interface BuyResult extends ActionResult {
  merged?: { defId: string; star: number }[];
  uid?: number;
  /** 购买的是武器槽时返回武器 id */
  weaponId?: string;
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

/** 抽取 5 个商店槽位（武将槽会直接扣减卡池；武器槽占武将槽，不扣卡池） */
export function drawShopSlots(
  pool: Record<string, number>,
  level: number,
  rng: Rng,
  player?: PlayerState
): (string | null)[] {
  const odds = SHOP_ODDS[level] ?? SHOP_ODDS[8] ?? [15, 22, 30, 23, 10];
  const slots: (string | null)[] = [];
  const owned = new Set(player?.ownedWeapons ?? []);
  // 仅在传入玩家时启用武器槽（旧测试/纯卡池调用保持纯武将抽取）
  const remainingWeapons = player ? WEAPON_LIST.filter((w) => !owned.has(w.id)) : [];
  const chosenWeapons = new Set<string>();
  for (let i = 0; i < 5; i++) {
    // 武器槽：按概率占用当前槽位的武将名额；同一轮刷新不重复出同一件武器
    const weaponCandidates = remainingWeapons.filter((w) => !chosenWeapons.has(w.id));
    if (weaponCandidates.length > 0 && rng.next() < WEAPON_SLOT_CHANCE) {
      const weapon = rng.pick(weaponCandidates);
      chosenWeapons.add(weapon.id);
      slots.push(`weapon:${weapon.id}`);
      continue;
    }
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

export function returnOneToPool(state: GameState, slot: string | null): void {
  if (!slot || isWeaponSlot(slot)) return;
  const def = UNIT_MAP[slot];
  if (!def) return;
  const cap = POOL_BY_COST[def.cost] ?? 0;
  state.pool[def.id] = Math.min(cap, (state.pool[def.id] ?? 0) + 1);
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
  const slot = state.shop.slots[slotIndex];
  if (!slot) return { ok: false, message: '空槽位' };
  // 武器槽：走装备购买流程，进入装备背包而不是武将备战席
  if (isWeaponSlot(slot)) {
    const wid = weaponIdFromSlot(slot);
    const weapon = wid ? WEAPON_MAP[wid] : null;
    if (weapon) {
      const price = weaponShopPrice(weapon);
      if (player.ownedWeapons.includes(weapon.id)) {
        return { ok: false, message: '该装备已购买（每件限购 1 次）' };
      }
      if (player.gold < price) {
        return { ok: false, message: `金币不足（差 ${price - player.gold}）` };
      }
      const res = buyWeaponFromSlot(state, slotIndex);
      if (!res.ok) return { ok: false, message: res.message };
      return { ok: true, weaponId: weapon.id };
    }
    return { ok: false, message: '未知装备' };
  }
  const defId = slot;
  const def = UNIT_MAP[defId];
  if (!def) return { ok: false, message: '未知武将' };
  if (hasStar3(player, defId)) return { ok: false, message: '该武将已满星' };
  if (player.gold < def.cost) {
    return { ok: false, message: `金币不足（差 ${def.cost - player.gold}）` };
  }
  const benchIdx = benchFreeIndex(player);
  if (benchIdx < 0) return { ok: false, message: '备战席已满' };
  player.gold -= def.cost;
  // 初始不装备任何武器：装备必须先在商店购买
  const unit: UnitInstance = { uid: state.nextUid++, defId, star: 1 };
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
  state.shop.slots = drawShopSlots(state.pool, player.level, state.shopRng, player);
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

/**
 * 智能一键上阵：
 * 1. 从场上 + 备战席的全部单位中，按综合战力（星级 > 费用 > 攻防属性）择优选出前 N 名（N = 上阵名额）；
 * 2. 按职业与射程站到最优位置：
 *    - 猛将（近战）站前排 c=3，最肉的居中（1,3）/（2,3），其余向两侧展开；
 *    - 远程（军师/弓弩）站后排 c=0，主力输出居中（1,0）/（2,0），其余向两侧展开；
 *    - 前排满员后向 c=2 / 后排 c=1 溢出；
 * 3. 未入选的单位按原顺序回到备战席空位，不丢失任何单位。
 */
export function autoDeploy(state: GameState): ActionResult & { moved?: number } {
  const player = state.players[0];
  type Entry = { unit: UnitInstance; defId: string; power: number };
  const entries: Entry[] = [];
  const seen = new Set<number>();
  for (const u of [...player.board, ...player.bench]) {
    if (!u || seen.has(u.uid)) continue;
    seen.add(u.uid);
    const def = UNIT_MAP[u.defId];
    if (!def) continue;
    const power = u.star * 1000 + def.cost * 100 + def.atk * 2 + def.hp / 10 + def.armor + def.mr;
    entries.push({ unit: u, defId: u.defId, power });
  }
  if (entries.length === 0) return { ok: false, message: '没有可上阵的单位' };

  entries.sort((a, b) => b.power - a.power || a.defId.localeCompare(b.defId) || a.unit.uid - b.unit.uid);
  const chosen = entries.slice(0, player.level);
  const benched = entries.slice(player.level);

  const vanguardSlots: [number, number][] = [
    [1, 3], [2, 3], [0, 3], [3, 3],
    [1, 2], [2, 2], [0, 2], [3, 2],
  ];
  const rangedSlots: [number, number][] = [
    [1, 0], [2, 0], [0, 0], [3, 0],
    [1, 1], [2, 1], [0, 1], [3, 1],
  ];

  const vanguards = chosen.filter((e) => UNIT_MAP[e.defId].range <= 1);
  const ranged = chosen.filter((e) => UNIT_MAP[e.defId].range > 1);
  // 猛将：更肉、更偏前排的站阵型中心；输出型猛将放侧翼
  vanguards.sort((a, b) => {
    const da = UNIT_MAP[a.defId];
    const db = UNIT_MAP[b.defId];
    const ta = da.hp + da.armor * 8 + da.mr * 5;
    const tb = db.hp + db.armor * 8 + db.mr * 5;
    return tb - ta || b.power - a.power || a.defId.localeCompare(b.defId);
  });
  // 远程：射程更远/输出更高的占后排中心主位
  ranged.sort((a, b) => {
    const da = UNIT_MAP[a.defId];
    const db = UNIT_MAP[b.defId];
    const ra = da.range * 100 + da.atk + (da.class === 'archer' ? 20 : 0);
    const rb = db.range * 100 + db.atk + (db.class === 'archer' ? 20 : 0);
    return rb - ra || b.power - a.power || a.defId.localeCompare(b.defId);
  });

  const nextBoard: (UnitInstance | null)[] = new Array(BOARD_CELLS).fill(null);
  const place = (list: Entry[], slots: [number, number][]): void => {
    let si = 0;
    for (const e of list) {
      while (si < slots.length && nextBoard[slots[si][0] * 4 + slots[si][1]] !== null) si++;
      if (si >= slots.length) {
        // 槽位溢出：找任意空位
        const free = nextBoard.findIndex((x) => x === null);
        if (free >= 0) nextBoard[free] = e.unit;
        continue;
      }
      const [r, c] = slots[si++];
      nextBoard[r * 4 + c] = e.unit;
    }
  };
  place(vanguards, vanguardSlots);
  place(ranged, rangedSlots);

  // 未入选单位 + 入选但溢出（理论上不会）统一回到备战席；保持棋盘与备战席单位总数不变
  const placedUids = new Set<number>();
  for (const u of nextBoard) if (u) placedUids.add(u.uid);
  const nextBench: (UnitInstance | null)[] = new Array(player.bench.length).fill(null);
  const leftovers = entries.map((e) => e.unit).filter((u) => !placedUids.has(u.uid));
  leftovers.forEach((u, i) => {
    if (i < nextBench.length) nextBench[i] = u;
  });
  void benched;

  const beforeKey = player.board.map((u) => (u ? `${u.uid}:${player.board.indexOf(u)}` : '')).join('|');
  player.board = nextBoard;
  player.bench = nextBench;
  const placedCount = nextBoard.filter((u) => !!u).length;
  if (placedCount === 0) return { ok: false, message: '没有可上阵的单位' };
  const afterKey = player.board.map((u) => (u ? `${u.uid}:${player.board.indexOf(u)}` : '')).join('|');
  return {
    ok: true,
    moved: placedCount,
    message:
      beforeKey === afterKey
        ? `当前阵容已是最优站位（${placedCount} 人）`
        : `已上阵 ${placedCount} 名单位（按职业与坦度最优站位）`,
  };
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
