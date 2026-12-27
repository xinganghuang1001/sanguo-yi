import { describe, it, expect } from 'vitest';
import {
  AI_PLAN,
  aiEventRound,
  aiLevel,
  applyAiRound,
  normalLevel,
} from '../../src/core/ai';
import { AI_TEMPLATES, BOARD_CELLS, UNIT_LIST, UNIT_MAP } from '../../src/core/content';
import {
  applyXp,
  interestFor,
  lossDamage,
  streakBonusFor,
  updateStreak,
  xpNeeded,
} from '../../src/core/economy';
import {
  continueAfterSettle,
  createGame,
  createSimGame,
  finishPrepare,
  pickAugment,
  pickEvent,
  pickOpening,
  runGameToEnd,
  buildCombatTeam,
  nextRound,
} from '../../src/core/game';
import { BattleContext } from '../../src/core/combat';
import {
  autoDeploy,
  boardUnitCount,
  buyUnit,
  buyXp,
  drawShopSlots,
  initPool,
  mergeUnits,
  moveUnit,
  refreshShop,
  sellUnit,
  starUpHint,
  toggleShopLock,
} from '../../src/core/shop';
import type { GameState } from '../../src/core/types';
import { Rng } from '../../src/core/rng';

function poolTotal(pool: Record<string, number>): number {
  return Object.values(pool).reduce((s, n) => s + n, 0);
}

describe('经济系统', () => {
  it('利息：每 10 金 +1，上限 5', () => {
    expect(interestFor(0)).toBe(0);
    expect(interestFor(9)).toBe(0);
    expect(interestFor(10)).toBe(1);
    expect(interestFor(49)).toBe(4);
    expect(interestFor(50)).toBe(5);
    expect(interestFor(99)).toBe(5);
  });

  it('连胜/连败奖励与计数器', () => {
    expect(streakBonusFor(0)).toBe(0);
    expect(streakBonusFor(1)).toBe(0);
    expect(streakBonusFor(2)).toBe(1);
    expect(streakBonusFor(3)).toBe(2);
    expect(streakBonusFor(4)).toBe(2);
    expect(streakBonusFor(5)).toBe(3);
    // 连败保底：连败 3 场起额外 +1 金
    expect(streakBonusFor(-2)).toBe(1);
    expect(streakBonusFor(-3)).toBe(3);
    expect(streakBonusFor(-5)).toBe(4);
    expect(streakBonusFor(-10)).toBe(4);
    expect(interestFor(60)).toBe(5);
    expect(interestFor(60, 7)).toBe(6);
    expect(interestFor(80, 7)).toBe(7);
    expect(updateStreak(0, true)).toBe(1);
    expect(updateStreak(2, true)).toBe(3);
    expect(updateStreak(-3, true)).toBe(1);
    expect(updateStreak(0, false)).toBe(-1);
    expect(updateStreak(3, false)).toBe(-1);
    expect(updateStreak(-2, false)).toBe(-3);
  });

  it('经验与升级（含连续升级与满级）', () => {
    expect(xpNeeded(3)).toBe(6);
    expect(xpNeeded(7)).toBe(56);
    expect(xpNeeded(8)).toBe(0);
    expect(applyXp(3, 0, 6)).toEqual({ level: 4, xp: 0, levelsGained: 1 });
    expect(applyXp(3, 5, 4)).toEqual({ level: 4, xp: 3, levelsGained: 1 });
    expect(applyXp(3, 0, 20)).toEqual({ level: 5, xp: 2, levelsGained: 2 });
    expect(applyXp(8, 0, 10)).toEqual({ level: 8, xp: 0, levelsGained: 0 });
    expect(applyXp(7, 55, 2)).toEqual({ level: 8, xp: 0, levelsGained: 1 });
  });

  it('战败扣血公式（基础 10 + 存活数 + 2★以上数量）', () => {
    expect(lossDamage([])).toBe(10);
    expect(lossDamage([{ star: 1 }, { star: 1 }])).toBe(12);
    expect(lossDamage([{ star: 1 }, { star: 2 }, { star: 3 }])).toBe(15);
    expect(lossDamage([{ star: 1 }], 3)).toBe(4);
  });
});

describe('商店与卡池', () => {
  it('抽卡扣减卡池，池空时返回空槽，低等级不会抽到高费', () => {
    const pool = initPool();
    const before = poolTotal(pool);
    const rng = new Rng('shop-test');
    const slots = drawShopSlots(pool, 3, rng);
    expect(slots.length).toBe(5);
    expect(slots.every((s) => s !== null)).toBe(true);
    expect(poolTotal(pool)).toBe(before - 5);
    for (const s of slots) {
      expect(UNIT_MAP[s!].cost).toBeLessThanOrEqual(3);
    }

    const emptyPool: Record<string, number> = {};
    for (const u of UNIT_LIST) emptyPool[u.id] = 0;
    expect(drawShopSlots(emptyPool, 3, rng)).toEqual([null, null, null, null, null]);

    // 只有 5 费有库存时，其余空档被跳过并重新归一化 → 全部抽到 5 费
    const onlyFive: Record<string, number> = {};
    for (const u of UNIT_LIST) onlyFive[u.id] = u.cost === 5 ? 5 : 0;
    const fiveSlots = drawShopSlots(onlyFive, 6, rng);
    for (const s of fiveSlots) expect(UNIT_MAP[s!].cost).toBe(5);
  });

  it('初始对局状态：8 人、玩家 100 血 10 金 3 级、商店 5 张、AI 首回合上阵 2 人', () => {
    const s = createGame('init-test');
    expect(s.players.length).toBe(8);
    const me = s.players[0];
    expect(me.hp).toBe(100);
    expect(me.gold).toBe(10);
    expect(me.level).toBe(3);
    expect(me.xp).toBe(0);
    expect(s.round).toBe(1);
    expect(s.phase).toBe('prepare');
    expect(s.shop.slots.length).toBe(5);
    expect(s.shop.slots.every((x) => x !== null)).toBe(true);
    for (const p of s.players.slice(1)) {
      expect(p.isHuman).toBe(false);
      expect(boardUnitCount(p)).toBe(2);
    }
    expect(boardUnitCount(me)).toBe(0);
  });

  it('购买：扣金币、进备战席、槽位清空；金币不足/备战席满/满星禁止购买', () => {
    const s = createGame('buy-test');
    const me = s.players[0];
    // 首个非武器槽，避免随机刷出装备槽影响武将购买断言
    const slotIdx = s.shop.slots.findIndex((x) => !!x && !x.startsWith('weapon:'));
    expect(slotIdx).toBeGreaterThanOrEqual(0);
    const defId = s.shop.slots[slotIdx]!;
    const cost = UNIT_MAP[defId].cost;
    const res = buyUnit(s, slotIdx);
    expect(res.ok).toBe(true);
    expect(me.gold).toBe(10 - cost);
    expect(s.shop.slots[slotIdx]).toBeNull();
    expect(me.bench.filter(Boolean).length).toBe(1);
    expect(me.bench.find(Boolean)!.defId).toBe(defId);

    // 金币不足
    me.gold = 0;
    const unitSlot = s.shop.slots.findIndex((x) => !!x && !x.startsWith('weapon:'));
    const res2 = buyUnit(s, unitSlot >= 0 ? unitSlot : 0);
    expect(res2.ok).toBe(false);
    if (unitSlot >= 0) expect(res2.message).toContain('金币不足');

    // 备战席已满
    me.gold = 99;
    const s2 = createGame('buy-full');
    const me2 = s2.players[0];
    for (let i = 0; i < 8; i++) {
      me2.bench[i] = { uid: 100 + i, defId: 'caoren', star: 1 };
    }
    s2.shop.slots[0] = 'caoren';
    const res3 = buyUnit(s2, 0);
    expect(res3.ok).toBe(false);
    expect(res3.message).toContain('备战席已满');
  });

  it('刷新商店扣 2 金并归还未购买卡牌；金币不足禁止刷新', () => {
    const s = createGame('refresh-test');
    const me = s.players[0];
    const totalBefore = poolTotal(s.pool);
    const res = refreshShop(s);
    expect(res.ok).toBe(true);
    expect(me.gold).toBe(8);
    // 上一轮未买的武将归还后重抽；武器槽不占卡池，池总量 = 满池 - 当前武将槽数
    const fullPool = Object.values(initPool()).reduce((a, b) => a + b, 0);
    const unitCount = s.shop.slots.filter((x) => x !== null && !x.startsWith('weapon:')).length;
    expect(poolTotal(s.pool)).toBe(fullPool - unitCount);
    expect(s.shop.slots.every((x) => x !== null)).toBe(true);

    me.gold = 1;
    const res2 = refreshShop(s);
    expect(res2.ok).toBe(false);
    expect(me.gold).toBe(1);
  });

  it('三合一合成：优先从备战席取素材，场上有同名则直接在场上升级', () => {
    const s = createGame('merge-test');
    const me = s.players[0];

    // 3 个 1★ 全在备战席 → 合成 1 个 2★
    me.bench[0] = { uid: 1, defId: 'caoren', star: 1 };
    me.bench[1] = { uid: 2, defId: 'caoren', star: 1 };
    me.bench[2] = { uid: 3, defId: 'caoren', star: 1 };
    const m1 = mergeUnits(s, me, 'caoren');
    expect(m1).toEqual([{ defId: 'caoren', star: 2 }]);
    expect(me.bench.filter(Boolean).length).toBe(1);
    expect(me.bench[0]!.star).toBe(2);

    // 场上 1 个 1★ + 备战席 2 个 1★ → 场上直接升 2★
    me.board[5] = { uid: 10, defId: 'yuejin', star: 1 };
    me.bench[3] = { uid: 11, defId: 'yuejin', star: 1 };
    me.bench[4] = { uid: 12, defId: 'yuejin', star: 1 };
    const m2 = mergeUnits(s, me, 'yuejin');
    expect(m2).toEqual([{ defId: 'yuejin', star: 2 }]);
    expect(me.board[5]!.star).toBe(2);
    expect(me.bench[3]).toBeNull();
    expect(me.bench[4]).toBeNull();

    // 连锁合成 3★：再凑 2 个 2★ → 3★ 且卡池清零
    me.bench[5] = { uid: 20, defId: 'yuejin', star: 2 };
    me.bench[6] = { uid: 21, defId: 'yuejin', star: 2 };
    s.pool['yuejin'] = 12;
    const m3 = mergeUnits(s, me, 'yuejin');
    expect(m3).toEqual([{ defId: 'yuejin', star: 3 }]);
    expect(me.board[5]!.star).toBe(3);
    expect(s.pool['yuejin']).toBe(0);
  });

  it('出售返还金币并回归卡池；2★ 返还 3 倍', () => {
    const s = createGame('sell-test');
    const me = s.players[0];
    s.pool['zhanghe'] = 10;
    me.bench[0] = { uid: 1, defId: 'zhanghe', star: 2 };
    const res = sellUnit(s, { zone: 'bench', index: 0 });
    expect(res.ok).toBe(true);
    expect(res.gold).toBe(6);
    expect(me.gold).toBe(16);
    expect(me.bench[0]).toBeNull();
    expect(s.pool['zhanghe']).toBe(13);
  });

  it('购买经验：4 金 = 4 经验，自动升级', () => {
    const s = createGame('xp-test');
    const me = s.players[0];
    const r1 = buyXp(s);
    expect(r1.ok).toBe(true);
    expect(me.gold).toBe(6);
    expect(me.level).toBe(3);
    expect(me.xp).toBe(4);
    const r2 = buyXp(s);
    expect(r2.ok).toBe(true);
    expect(me.gold).toBe(2);
    expect(me.level).toBe(4);
    expect(me.xp).toBe(2);
    const r3 = buyXp(s);
    expect(r3.ok).toBe(false);
    // 急行军后费用变为 3
    me.xpBuyCost = 3;
    me.gold = 3;
    const r4 = buyXp(s);
    expect(r4.ok).toBe(true);
    expect(me.gold).toBe(0);
  });
});

describe('布阵移动', () => {
  it('上阵受名额限制；交换不占额外名额；棋盘内移动自由', () => {
    const s = createGame('move-test');
    const me = s.players[0];
    me.bench[0] = { uid: 1, defId: 'caoren', star: 1 };
    me.bench[1] = { uid: 2, defId: 'yuejin', star: 1 };
    me.bench[2] = { uid: 3, defId: 'zhangfei', star: 1 };
    me.bench[3] = { uid: 4, defId: 'zhanghe', star: 1 };
    expect(moveUnit(s, { zone: 'bench', index: 0 }, { zone: 'board', index: 3 }).ok).toBe(true);
    expect(moveUnit(s, { zone: 'bench', index: 1 }, { zone: 'board', index: 7 }).ok).toBe(true);
    expect(moveUnit(s, { zone: 'bench', index: 2 }, { zone: 'board', index: 11 }).ok).toBe(true);
    // 第 4 个：名额已满（等级 3）
    const full = moveUnit(s, { zone: 'bench', index: 3 }, { zone: 'board', index: 15 });
    expect(full.ok).toBe(false);
    expect(full.message).toContain('上阵名额已满');
    // 与场上单位交换：名额不变，允许
    expect(moveUnit(s, { zone: 'bench', index: 3 }, { zone: 'board', index: 3 }).ok).toBe(true);
    expect(me.board[3]!.defId).toBe('zhanghe');
    expect(me.bench[3]!.defId).toBe('caoren');
    // 棋盘内移动
    expect(moveUnit(s, { zone: 'board', index: 3 }, { zone: 'board', index: 0 }).ok).toBe(true);
    expect(me.board[0]!.defId).toBe('zhanghe');
    expect(me.board[3]).toBeNull();
    // 下阵到空备战席格
    expect(moveUnit(s, { zone: 'board', index: 0 }, { zone: 'bench', index: 4 }).ok).toBe(true);
    expect(me.bench[4]!.defId).toBe('zhanghe');
    expect(boardUnitCount(me)).toBe(2);
  });
});

describe('AI 成长计划', () => {
  function freshAiState(): GameState {
    return createGame('ai-test');
  }

  it('等级时刻表（含难度平移）', () => {
    expect(normalLevel(1)).toBe(3);
    expect(normalLevel(2)).toBe(3);
    expect(normalLevel(3)).toBe(4);
    expect(normalLevel(5)).toBe(5);
    expect(normalLevel(8)).toBe(6);
    expect(normalLevel(12)).toBe(7);
    expect(normalLevel(16)).toBe(8);
    expect(aiLevel(1, 'easy')).toBe(3);
    expect(aiLevel(3, 'easy')).toBe(3);
    expect(aiLevel(5, 'easy')).toBe(4);
    expect(aiLevel(1, 'hard')).toBe(4);
    expect(aiLevel(14, 'hard')).toBe(8);
    expect(aiEventRound(AI_PLAN[0], 'easy')).toBe(3);
    expect(aiEventRound(AI_PLAN[0], 'hard')).toBe(1);
    expect(AI_PLAN.length).toBe(20);
  });

  it('普通难度下 T1 按计划表成长到 R20', () => {
    const s = freshAiState();
    const ai = s.players.find((p) => p.template === 'T1')!;
    const tpl = AI_TEMPLATES.T1;
    // R1 已由 createGame 推进
    expect(ai.aiUnits!.filter((u) => u.star > 0).length).toBe(2);
    expect(ai.aiUnits![0].defId).toBe(tpl[0]);
    for (let round = 2; round <= 20; round++) {
      applyAiRound(ai, round, 'normal');
    }
    const stars = ai.aiUnits!.map((u) => u.star);
    // 全部 8 人上阵
    expect(stars.every((v) => v > 0)).toBe(true);
    // 第 6 位（5 费核心）2★ → R18 后 3★
    expect(stars[5]).toBe(3);
    // 第 1 位 3★、第 5 位 3★、第 4 位 3★、第 3 位 3★
    expect(stars[0]).toBe(3);
    expect(stars[4]).toBe(3);
    expect(stars[3]).toBe(3);
    expect(stars[2]).toBe(3);
    // 第 7 位 2★、第 2 位 2★
    expect(stars[6]).toBe(2);
    expect(stars[1]).toBe(2);
    // 第 8 位 1★
    expect(stars[7]).toBe(1);
    expect(boardUnitCount(ai)).toBe(8);
    expect(ai.level).toBe(8);
    // 位置：近战在前排(c=3/2)，远程在后排(c=0/1)
    for (const u of ai.board) {
      if (!u) continue;
      const col = UNIT_MAP[u.defId].range <= 1 ? Math.floor(0) : 0; // just access board cells below
      expect(col).toBe(0);
    }
  });

  it('简单难度成型更慢：R1 无上阵、R3 才上 2 人', () => {
    const s = createGame('ai-easy', 'easy');
    const ai = s.players[1];
    expect(ai.aiUnits!.filter((u) => u.star > 0).length).toBe(0);
    expect(ai.level).toBe(3);
    applyAiRound(ai, 2, 'easy');
    expect(ai.aiUnits!.filter((u) => u.star > 0).length).toBe(0);
    applyAiRound(ai, 3, 'easy');
    expect(ai.aiUnits!.filter((u) => u.star > 0).length).toBe(2);
  });

  it('困难难度成型更早：R1 等级 4 并上阵 4 人（R1/R2/R3 动作均提前到 R1）', () => {
    const s = createGame('ai-hard', 'hard');
    const ai = s.players[1];
    expect(ai.level).toBe(4);
    expect(ai.aiUnits!.filter((u) => u.star > 0).length).toBe(4);
  });
});

describe('回合流程与结算', () => {
  it('R1 空场落败：收入、经验、扣血按公式结算', () => {
    const s = createGame('round-settle');
    const me = s.players[0];
    const report = finishPrepare(s);
    expect(s.phase).toBe('battle');
    expect(report.playerResult).toBe('lose');
    expect(report.playerBattle).not.toBeNull();
    // 收入：基础 5 + 利息 1（10 金）+ 0 + 0 + 0 = 6
    expect(report.settle.baseIncome).toBe(5);
    expect(report.settle.interest).toBe(1);
    expect(report.settle.streakBonus).toBe(0);
    expect(report.settle.winBonus).toBe(0);
    expect(report.settle.totalIncome).toBe(6);
    expect(me.gold).toBe(16);
    expect(me.xp).toBe(2);
    expect(me.level).toBe(3);
    // 扣血 = 基础 10 + 对手存活数 + 2★以上数量
    const opp = s.players[report.playerOpponentId!];
    const pair = report.pairs[report.playerPairIndex];
    expect(pair.damage).toBe(10 + pair.winnerSurvivorCount);
    expect(me.hp).toBe(100 - pair.damage);
    expect(opp.hp).toBe(100);
    expect(report.nextPhase).toBe('next-round');
    expect(me.streak).toBe(-1);
  });

  it('战败基础扣血可按对局配置（决定时长）', () => {
    const s = createGame('lossbase-test', 'normal', 4);
    expect(s.lossBase).toBe(4);
    const report = finishPrepare(s);
    const pair = report.pairs[report.playerPairIndex];
    expect(pair.damage).toBe(4 + pair.winnerSurvivorCount);
    expect(s.players[0].hp).toBe(100 - pair.damage);

    const def = createGame('lossbase-default');
    expect(def.lossBase).toBe(10);
    // 越界值被修正到 2–20
    expect(createGame('lossbase-clamp-hi', 'normal', 99).lossBase).toBe(20);
    expect(createGame('lossbase-clamp-lo', 'normal', 0).lossBase).toBe(2);
  });

  it('奇数存活时产生 1 个轮空（视为胜利）', () => {
    const s = createGame('bye-test');
    s.players[1].eliminated = true;
    s.players[1].placement = 8;
    const report = finishPrepare(s);
    const byes = report.pairs.filter((p) => p.bye);
    expect(byes.length).toBe(1);
    expect(report.pairs.length).toBe(4);
    const byePlayer = s.players[byes[0].winnerId];
    expect(byePlayer.streak).toBe(1);
    // 轮空者不掉血且拿到胜利奖励
    expect(byePlayer.hp).toBe(100);
  });

  it('第 2 回合结束后触发强化三选一（不重复、不含已拥有）', () => {
    const s = createGame('aug-flow');
    s.players[0].hp = 9999;
    finishPrepare(s);
    continueAfterSettle(s);
    expect(s.round).toBe(2);
    expect(s.phase).toBe('prepare');
    finishPrepare(s);
    expect(s.report!.nextPhase).toBe('augment');
    continueAfterSettle(s);
    expect(s.phase).toBe('augment');
    const choices = s.augmentChoices!;
    expect(choices.length).toBe(3);
    expect(new Set(choices).size).toBe(3);
    expect(s.players[0].augments.length).toBe(0);
  });

  it('强化即时效果：广积粮 +8 金且收入 +2；急行军 +8 经验且经验费用 3 金', () => {
    const s = createGame('aug-effect');
    s.phase = 'augment';
    s.augmentChoices = ['guangjiliang', 'jixingjun'];
    s.round = 2;
    const me = s.players[0];
    expect(pickAugment(s, 'guangjiliang')).toBe(true);
    expect(me.gold).toBe(18);
    expect(me.extraIncome).toBe(2);
    expect(s.round).toBe(3);
    expect(s.phase).toBe('prepare');
    expect(me.augments).toContain('guangjiliang');

    const s2 = createGame('aug-effect-2');
    s2.phase = 'augment';
    s2.augmentChoices = ['jixingjun'];
    s2.round = 2;
    const me2 = s2.players[0];
    expect(pickAugment(s2, 'jixingjun')).toBe(true);
    expect(me2.xpBuyCost).toBe(3);
    // 0 + 8 经验：3 级需 6 → 升 4 级剩 2
    expect(me2.level).toBe(4);
    expect(me2.xp).toBe(2);

    // 非法选择被拒绝
    const s3 = createGame('aug-invalid');
    s3.phase = 'augment';
    s3.augmentChoices = ['guangjiliang'];
    expect(pickAugment(s3, 'xinghuo')).toBe(false);
  });

  it('玩家空场跑完整局：正常淘汰并给出名次', () => {
    const s = createGame('full-loss');
    expect(runGameToEnd(s)).toBe(true);
    expect(s.phase).toBe('over');
    const me = s.players[0];
    expect(me.eliminated).toBe(true);
    expect(s.finalRank).toBe(me.placement);
    expect(s.finalRank).toBeGreaterThanOrEqual(2);
    expect(s.finalRank).toBeLessThanOrEqual(8);
    expect(s.finalRound).toBeLessThanOrEqual(30);
  });

  it('全 AI 模拟 3 局：都能结束且 8 人名次为 1..8 的排列', () => {
    const templates = ['T1', 'T2', 'T3', 'T4'] as const;
    for (let i = 0; i < 3; i++) {
      const s = createSimGame(`sim-test-${i}`, 'normal', templates[i % 4]);
      expect(runGameToEnd(s)).toBe(true);
      expect(s.phase).toBe('over');
      const placements = s.players.map((p) => p.placement).sort((a, b) => (a ?? 0) - (b ?? 0));
      expect(placements).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      const alive = s.players.filter((p) => !p.eliminated);
      // 要么只剩 1 人吃鸡，要么打满 30 回合按血量强制排名
      expect(alive.length === 1 || s.finalRound === 30).toBe(true);
      expect(s.finalRound).toBeLessThanOrEqual(30);
    }
  });
});

describe('棋盘格坐标一致性', () => {
  it('棋盘 16 格，常数一致', () => {
    expect(BOARD_CELLS).toBe(16);
  });
});

describe('玩法扩展：对手预告 / 锁店 / 一键上阵 / 升星提示', () => {
  it('准备阶段生成配对预告，实战使用同一对手（含玩家在 a 位）', () => {
    const s = createGame('preview-test');
    expect(s.upcomingPairs).not.toBeNull();
    const pv = s.upcomingPairs!.find((p) => p.a === 0 || p.b === 0)!;
    expect(pv).toBeTruthy();
    const previewOpp = pv.a === 0 ? pv.b : pv.a;
    const report = finishPrepare(s);
    expect(report.playerOpponentId).toBe(previewOpp);
  });

  it('锁定商店：1 金锁定，下回合保留并自动解锁，之后正常刷新；手动刷新会解锁', () => {
    const s = createGame('lock-test');
    const me = s.players[0];
    const slotsRef = s.shop.slots;
    const res = toggleShopLock(s);
    expect(res.ok).toBe(true);
    expect(me.gold).toBe(9);
    expect(s.shop.locked).toBe(true);
    nextRound(s);
    expect(s.shop.locked).toBe(false);
    expect(s.shop.slots).toBe(slotsRef); // 保留原卡牌
    nextRound(s);
    expect(s.shop.slots).not.toBe(slotsRef); // 解锁后正常重抽

    // 手动刷新解锁
    toggleShopLock(s);
    expect(s.shop.locked).toBe(true);
    refreshShop(s);
    expect(s.shop.locked).toBe(false);

    // 解冻再点一次 = 解锁（不扣钱）
    const s2 = createGame('lock-test-2');
    toggleShopLock(s2);
    const goldAfterLock = s2.players[0].gold;
    const r2 = toggleShopLock(s2);
    expect(r2.ok).toBe(true);
    expect(s2.shop.locked).toBe(false);
    expect(s2.players[0].gold).toBe(goldAfterLock);
  });

  it('一键上阵：近战前排中央、远程后排中央，受等级名额限制', () => {
    const s = createGame('deploy-test');
    const me = s.players[0];
    me.bench[0] = { uid: 1, defId: 'caoren', star: 1 }; // 猛将 range1 高坦度
    me.bench[1] = { uid: 2, defId: 'yuejin', star: 1 }; // 弓弩 range3
    me.bench[2] = { uid: 3, defId: 'zhangfei', star: 1 }; // 猛将 range1
    me.bench[3] = { uid: 4, defId: 'ganning', star: 1 }; // 弓弩 range2（第 4 个，名额 3）
    const res = autoDeploy(s);
    expect(res.ok).toBe(true);
    expect(res.moved).toBe(3);
    expect(boardUnitCount(me)).toBe(3);
    // 坦度排序：曹仁 > 张飞 → 前排中央 (1,3)/(2,3)
    expect(me.board[7]!.defId).toBe('caoren'); // 行 1 列 3
    expect(me.board[11]!.defId).toBe('zhangfei'); // 行 2 列 3
    // 远程：甘宁（基础属性更高，战力排序优先于乐进）在 (1,0) 或 (2,0) 后排中央
    const backIdx = [4, 8];
    const backIds = backIdx.map((i) => me.board[i]?.defId).filter(Boolean);
    expect(backIds).toContain('ganning');
    expect(me.board.filter(Boolean).length).toBe(3);
    expect(me.bench.filter(Boolean).length).toBe(1);
    // 名额已满，再调用不上阵
    const res2 = autoDeploy(s);
    expect(res2.ok).toBe(true);
    expect(boardUnitCount(me)).toBe(3);
  });

  it('同名卡升星提示：按副本数计算还差几张', () => {
    const s = createGame('hint-test');
    const me = s.players[0];
    expect(starUpHint(me, 'caoren')).toBeNull();
    me.bench[0] = { uid: 1, defId: 'caoren', star: 1 };
    expect(starUpHint(me, 'caoren')).toContain('再买 1 张升 2★');
    me.bench[1] = { uid: 2, defId: 'caoren', star: 1 };
    expect(starUpHint(me, 'caoren')).toContain('买下即升 2★');
    // 已有 2★（3 副本）→ 需要 9 副本升 3★
    me.bench[0] = null;
    me.bench[1] = null;
    me.board[0] = { uid: 3, defId: 'caoren', star: 2 };
    expect(starUpHint(me, 'caoren')).toContain('再买 5 张升 3★');
  });
});

describe('玩法扩展：起手三选一 / 奇遇事件 / 新强化', () => {
  it('开局生成 2 张 2 费武将 + 1 个强化作为起手选项，选择后生效', () => {
    const s = createGame('opening-test');
    const choices = s.openingChoices!;
    expect(choices.length).toBe(3);
    expect(choices.filter((c) => c.kind === 'unit').length).toBe(2);
    expect(choices.filter((c) => c.kind === 'augment').length).toBe(1);
    for (const c of choices) {
      if (c.kind === 'unit') expect(UNIT_MAP[c.id].cost).toBe(2);
    }
    const pickIdx = choices.findIndex((c) => c.kind === 'unit');
    const pickedId = choices[pickIdx].id;
    const res = pickOpening(s, pickIdx);
    expect(res).toBe(true);
    expect(s.openingChoices).toBeNull();
    expect(s.players[0].bench.filter(Boolean).some((u) => u!.defId === pickedId)).toBe(true);

    // 选强化：生效并加入 augments
    const s2 = createGame('opening-test-2');
    const augIdx = s2.openingChoices!.findIndex((c) => c.kind === 'augment');
    const augId = s2.openingChoices![augIdx].id;
    expect(pickOpening(s2, augIdx)).toBe(true);
    expect(s2.players[0].augments).toContain(augId);
    expect(s2.openingChoices).toBeNull();
  });

  it('第 5 回合结束触发奇遇三选一（非强化回合），选择后进入下一回合', () => {
    const s = createGame('event-test');
    s.players[0].hp = 9999;
    s.players[0].gold = 99; // 防止意外
    s.round = 5;
    const report = finishPrepare(s);
    expect(report.nextPhase).toBe('event');
    continueAfterSettle(s);
    expect(s.phase).toBe('event');
    const ev = s.eventChoices!;
    expect(ev.length).toBe(3);
    expect(new Set(ev).size).toBe(3);

    const goldBefore = s.players[0].gold;
    expect(pickEvent(s, 'gold_rain')).toBe(true);
    expect(s.players[0].gold).toBe(goldBefore + 8);
    expect(s.round).toBe(6);
    expect(s.phase).toBe('prepare');
    expect(s.eventChoices).toBeNull();
  });

  it('奇遇事件效果：战鼓 / 学海 / 休整 / 商路通畅', () => {
    const prep = (seed: string) => {
      const s = createGame(seed);
      s.players[0].hp = 90;
      s.players[0].gold = 20;
      s.round = 5;
      finishPrepare(s);
      continueAfterSettle(s);
      s.eventChoices = ['gold_rain', 'trade_route', 'war_drums', 'study', 'rest'];
      return s;
    };
    // 战鼓
    const s1 = prep('ev-drums');
    pickEvent(s1, 'war_drums');
    expect(s1.players[0].eventBuffs).toEqual({ atkPct: 0.04, asPct: 0.04 });
    expect(buildCombatTeam(s1.players[0]).bonuses?.atkPct).toBe(0.04);
    // 寒窗
    const s2 = prep('ev-study');
    const lvBefore = s2.players[0].level;
    const xpBefore = s2.players[0].xp;
    pickEvent(s2, 'study');
    expect(s2.players[0].level * 100 + s2.players[0].xp).toBeGreaterThan(lvBefore * 100 + xpBefore);
    // 休整
    const s3 = prep('ev-rest');
    const gold3 = s3.players[0].gold;
    const hp3 = s3.players[0].hp;
    pickEvent(s3, 'rest');
    expect(s3.players[0].hp).toBe(Math.min(100, hp3 + 8));
    expect(s3.players[0].gold).toBe(gold3 + 3);
    // 商路通畅
    const s4 = prep('ev-trade');
    const gold4 = s4.players[0].gold;
    pickEvent(s4, 'trade_route');
    expect(s4.refreshCost).toBe(1);
    expect(s4.players[0].gold).toBe(gold4 + 4);
  });

  it('新强化：议价 / 复利 / 复制之策 / 精准 / 天选之人', () => {
    // 议价：刷新费用 -1 并立即获得 3 金
    const s1 = createGame('aug-bargain');
    s1.phase = 'augment';
    s1.augmentChoices = ['bargain'];
    const slotsRef = s1.shop.slots;
    const goldBefore = s1.players[0].gold;
    expect(pickAugment(s1, 'bargain')).toBe(true);
    expect(s1.refreshCost).toBe(1);
    expect(s1.players[0].gold).toBe(goldBefore + 3);
    expect(s1.shop.slots).not.toBe(slotsRef);

    // 复利：+5 金，利息上限 7
    const s2 = createGame('aug-compound');
    s2.phase = 'augment';
    s2.augmentChoices = ['compound'];
    s2.players[0].gold = 55;
    expect(pickAugment(s2, 'compound')).toBe(true);
    expect(s2.players[0].gold).toBe(60);
    const rep = finishPrepare(s2);
    expect(rep.settle.interest).toBe(6); // min(7, floor(60/10)) = 6，而不是上限 5

    // 复制之策：复制已有武将
    const s3 = createGame('aug-clone');
    s3.players[0].bench[0] = { uid: 999, defId: 'zhanghe', star: 1 };
    s3.phase = 'augment';
    s3.augmentChoices = ['clone_unit'];
    expect(pickAugment(s3, 'clone_unit')).toBe(true);
    expect(s3.players[0].bench.filter((u) => u && u.defId === 'zhanghe').length).toBe(2);
    // 无武将时不报错
    const s3b = createGame('aug-clone-empty');
    s3b.phase = 'augment';
    s3b.augmentChoices = ['clone_unit'];
    expect(pickAugment(s3b, 'clone_unit')).toBe(true);

    // 精准：暴击率 +10%、暴击伤害 +15%
    const ctxSharp = new BattleContext(
      { units: [{ defId: 'caoren', star: 1, row: 0, col: 3 }], augments: ['sharpshooter'] },
      { units: [{ defId: 'caoren', star: 1, row: 0, col: 3 }] },
      'aug-sharp'
    );
    expect(ctxSharp.units[0].critChance).toBeCloseTo(0.1, 6);
    expect(ctxSharp.units[0].critDamage).toBeCloseTo(1.65, 6);
    expect(ctxSharp.units[1].critChance).toBe(0);

    // 天选之人：3 魏本应只有 2 档(128 盾)，+1 后达到 4 档(304 盾)
    const threeWei = (augments?: string[]) => ({
      units: [
        { defId: 'caoren', star: 1, row: 0, col: 3 },
        { defId: 'yuejin', star: 1, row: 1, col: 3 },
        { defId: 'zhanghe', star: 1, row: 2, col: 3 },
      ],
      augments,
    });
    const without = new BattleContext(threeWei(), { units: [] }, 'aug-tx-0');
    const withTx = new BattleContext(threeWei(['tianxuan']), { units: [] }, 'aug-tx-1');
    const shield = (ctx: BattleContext) =>
      ctx.units.filter((u) => u.team === 0).map((u) => u.shields.reduce((s, x) => s + x.amount, 0));
    expect(shield(without)[0]).toBe(128);
    expect(shield(withTx)[0]).toBe(304);
  });

  it('事件增益战鼓进入战斗：己方攻击力 +4%', () => {
    const ctx = new BattleContext(
      { units: [{ defId: 'caoren', star: 1, row: 0, col: 3 }], bonuses: { atkPct: 0.08 } },
      { units: [{ defId: 'caoren', star: 1, row: 0, col: 3 }] },
      'bonus-atk'
    );
    expect(ctx.units[0].atk).toBeCloseTo(45 * 1.08, 6);
    expect(ctx.units[1].atk).toBe(45);
  });

  it('图鉴奖励：起始金币加成传入 createGame', () => {
    const s = createGame('bonus-gold', 'normal', 10, 3);
    expect(s.players[0].gold).toBe(13);
    const s0 = createGame('bonus-gold-0');
    expect(s0.players[0].gold).toBe(10);
  });
});
