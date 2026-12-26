export interface GameEventDef {
  id: string;
  name: string;
  desc: string;
}

/** 奇遇事件：每 5 回合（非强化回合）结算后触发三选一 */
export const EVENT_DEFS: GameEventDef[] = [
  { id: 'gold_rain', name: '金雨', desc: '天降横财：立即获得 8 金。' },
  { id: 'trade_route', name: '商路通畅', desc: '商店刷新费用永久 -1 金（最低 0），并立即获得 4 金。' },
  { id: 'war_drums', name: '战鼓', desc: '己方全体本局永久获得攻击力 +4%、攻速 +4%（可叠加）。' },
  { id: 'study', name: '寒窗苦读', desc: '立即获得 6 点经验。' },
  { id: 'rest', name: '休整', desc: '回复 8 点生命（不超过 100），并立即获得 3 金。' },
];

export const EVENT_MAP: Record<string, GameEventDef> = Object.fromEntries(
  EVENT_DEFS.map((e) => [e.id, e])
);
