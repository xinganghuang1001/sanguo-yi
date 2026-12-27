import { AI_TEMPLATES, BOARD_CELLS, UNIT_MAP } from './content';
import { difficultyAiShift } from './difficulty';
import { getExclusiveWeaponIdForUnit } from './equipment';
import type { Difficulty, PlayerState, UnitInstance } from './types';

export type AiPlanSlot = number | 'lower12' | 'other12';

export interface AiPlanEvent {
  round: number;
  type: 'deploy' | 'star';
  slot: AiPlanSlot;
  targetStar?: number;
}

/** 通用成长计划表（普通难度回合；难度通过整体平移回合实现） */
export const AI_PLAN: AiPlanEvent[] = [
  { round: 1, type: 'deploy', slot: 0 },
  { round: 1, type: 'deploy', slot: 1 },
  { round: 2, type: 'deploy', slot: 2 },
  { round: 3, type: 'deploy', slot: 3 },
  { round: 4, type: 'star', slot: 'lower12', targetStar: 2 },
  { round: 5, type: 'deploy', slot: 4 },
  { round: 6, type: 'star', slot: 3, targetStar: 2 },
  { round: 8, type: 'deploy', slot: 5 },
  { round: 8, type: 'star', slot: 4, targetStar: 2 },
  { round: 10, type: 'star', slot: 'other12', targetStar: 2 },
  { round: 12, type: 'deploy', slot: 6 },
  { round: 12, type: 'star', slot: 2, targetStar: 2 },
  { round: 14, type: 'star', slot: 0, targetStar: 3 },
  { round: 14, type: 'star', slot: 4, targetStar: 3 },
  { round: 16, type: 'deploy', slot: 7 },
  { round: 16, type: 'star', slot: 5, targetStar: 2 },
  { round: 18, type: 'star', slot: 5, targetStar: 3 },
  { round: 18, type: 'star', slot: 3, targetStar: 3 },
  { round: 20, type: 'star', slot: 6, targetStar: 2 },
  { round: 20, type: 'star', slot: 2, targetStar: 3 },
];

/** 普通难度下的 AI 等级时刻表 */
export function normalLevel(round: number): number {
  if (round <= 2) return 3;
  if (round <= 4) return 4;
  if (round <= 7) return 5;
  if (round <= 11) return 6;
  if (round <= 15) return 7;
  return 8;
}

/** 等级时刻表随难度整体平移：新手延后 4、简单延后 2、困难提前 2、噩梦提前 4 */
export function aiLevel(round: number, difficulty: Difficulty): number {
  const shift = difficultyAiShift(difficulty);
  return normalLevel(round + shift);
}

/** 计划表整体平移：新手 +4、简单 +2、困难 -2、噩梦 -4 回合（最早 R1） */
export function aiEventRound(ev: AiPlanEvent, difficulty: Difficulty): number {
  const offset = -difficultyAiShift(difficulty);
  return Math.max(1, ev.round + offset);
}

export function lowerCostSlot(template: string[]): number {
  const c0 = UNIT_MAP[template[0]]?.cost ?? 0;
  const c1 = UNIT_MAP[template[1]]?.cost ?? 0;
  return c1 < c0 ? 1 : 0;
}

export function initAiUnits(player: PlayerState): void {
  if (!player.template) return;
  const tpl = AI_TEMPLATES[player.template];
  player.aiUnits = tpl.map((defId) => ({ defId, star: 0 }));
  player.aiDone = AI_PLAN.map(() => false);
}

/** 将 AI 已上阵单位排到 4x4 棋盘：近战前排(c=3)，远程后排(c=0) */
export function layoutAiBoard(ai: PlayerState): void {
  const board: (UnitInstance | null)[] = new Array(BOARD_CELLS).fill(null);
  const front = [3, 7, 11, 15, 2, 6, 10, 14];
  const back = [0, 4, 8, 12, 1, 5, 9, 13];
  let fi = 0;
  let bi = 0;
  (ai.aiUnits ?? []).forEach((au, i) => {
    if (au.star <= 0) return;
    const def = UNIT_MAP[au.defId];
    if (!def) return;
    const idx = def.range <= 1 ? front[fi++] : back[bi++];
    if (idx === undefined) return;
    board[idx] = {
      uid: i + 1,
      defId: au.defId,
      star: Math.min(3, au.star) as 1 | 2 | 3,
      // AI 默认装备专属武器，与玩家侧默认配置保持对称
      weaponId: getExclusiveWeaponIdForUnit(au.defId),
    };
  });
  ai.board = board;
}

/** 每回合推进 AI 阵容（上阵顺延 / 升星 / 等级） */
export function applyAiRound(ai: PlayerState, round: number, difficulty: Difficulty): void {
  if (ai.eliminated || !ai.template || !ai.aiUnits || !ai.aiDone) return;
  const tpl = AI_TEMPLATES[ai.template];
  ai.level = aiLevel(round, difficulty);
  for (let i = 0; i < AI_PLAN.length; i++) {
    if (ai.aiDone[i]) continue;
    const ev = AI_PLAN[i];
    if (aiEventRound(ev, difficulty) > round) continue;
    if (ev.type === 'deploy') {
      const slot = ev.slot as number;
      if (ai.aiUnits[slot].star > 0) {
        ai.aiDone[i] = true;
        continue;
      }
      const deployed = ai.aiUnits.filter((u) => u.star > 0).length;
      if (deployed >= ai.level) continue; // 名额不足 → 顺延到名额足够的回合
      ai.aiUnits[slot].star = 1;
      ai.aiDone[i] = true;
    } else {
      const targetStar = ev.targetStar ?? 2;
      let slot: number;
      if (ev.slot === 'lower12') slot = lowerCostSlot(tpl);
      else if (ev.slot === 'other12') slot = 1 - lowerCostSlot(tpl);
      else slot = ev.slot;
      const u = ai.aiUnits[slot];
      if (u.star <= 0 || u.star >= targetStar) {
        ai.aiDone[i] = true;
        continue;
      }
      u.star = targetStar;
      ai.aiDone[i] = true;
    }
  }
  layoutAiBoard(ai);
}
