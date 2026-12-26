import { TRAIT_LIST, UNIT_MAP } from './content';
import type { TraitDef } from './types';

export interface ActiveTrait {
  id: string;
  kind: 'faction' | 'class';
  name: string;
  count: number;
  tier: number; // -1 = 未激活，否则为满足的最高档下标
  thresholds: number[];
  desc: string[];
}

/**
 * 计算羁绊：只统计不同 defId 的场上武将（重复武将只计 1 次），
 * 返回全部 7 条羁绊的当前计数与档位。
 */
export function computeTraits(unitDefIds: string[]): ActiveTrait[] {
  const unique = new Set(unitDefIds);
  const counts: Record<string, number> = {};
  for (const defId of unique) {
    const def = UNIT_MAP[defId];
    if (!def) continue;
    counts[def.faction] = (counts[def.faction] ?? 0) + 1;
    counts[def.class] = (counts[def.class] ?? 0) + 1;
  }
  return TRAIT_LIST.map((t) => {
    const count = counts[t.id] ?? 0;
    return {
      id: t.id,
      kind: t.kind,
      name: t.name,
      count,
      tier: tierFor(t, count),
      thresholds: t.thresholds,
      desc: t.desc,
    };
  });
}

export function tierFor(t: TraitDef, count: number): number {
  let tier = -1;
  for (let i = 0; i < t.thresholds.length; i++) {
    if (count >= t.thresholds[i]) tier = i;
  }
  return tier;
}

export function activeTraitDef(id: string, unitDefIds: string[]): { def: TraitDef; tier: number; count: number } | null {
  const def = TRAIT_LIST.find((t) => t.id === id);
  if (!def) return null;
  const unique = new Set(unitDefIds);
  let count = 0;
  for (const defId of unique) {
    const u = UNIT_MAP[defId];
    if (!u) continue;
    if (u.faction === id || u.class === id) count++;
  }
  return { def, tier: tierFor(def, count), count };
}
