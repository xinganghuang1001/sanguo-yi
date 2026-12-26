import { describe, it, expect } from 'vitest';
import {
  DIFFICULTY_ORDER,
  DIFFICULTY_PRESETS,
  difficultyAiShift,
  isDifficulty,
  normalizeDifficulty,
} from '../../src/core/difficulty';
import {
  INCOME_PER_ROUND_MAX,
  INCOME_PER_ROUND_MIN,
  INITIAL_GOLD_MAX,
  INITIAL_GOLD_MIN,
  XP_PER_ROUND_MAX,
  XP_PER_ROUND_MIN,
  clampIncomePerRound,
  clampInitialGold,
  clampXpPerRound,
  defaultCustomNumbers,
  resolvePlayerNumbers,
} from '../../src/core/economy';
import { aiEventRound, aiLevel, AI_PLAN } from '../../src/core/ai';
import { createGame, createSimGame, finishPrepare } from '../../src/core/game';
import type { Difficulty } from '../../src/core/types';

describe('难度档位（5 档预设）', () => {
  it('顺序与名称：新手 > 简单 > 普通 > 困难 > 噩梦', () => {
    expect(DIFFICULTY_ORDER).toEqual(['novice', 'easy', 'normal', 'hard', 'nightmare']);
    expect(DIFFICULTY_PRESETS.novice.name).toBe('新手');
    expect(DIFFICULTY_PRESETS.nightmare.name).toBe('噩梦');
  });

  it('各档数值差异清晰：AI 偏移递增，玩家经济递减', () => {
    const shifts = DIFFICULTY_ORDER.map((d) => DIFFICULTY_PRESETS[d].aiShift);
    expect(shifts).toEqual([-4, -2, 0, 2, 4]);
    // 初始金币 / 每回合金币 / 每回合经验：新手段位最宽裕，噩梦最紧
    const golds = DIFFICULTY_ORDER.map((d) => DIFFICULTY_PRESETS[d].initialGold);
    expect(golds).toEqual([...golds].sort((a, b) => b - a));
    const incomes = DIFFICULTY_ORDER.map((d) => DIFFICULTY_PRESETS[d].incomePerRound);
    expect(incomes).toEqual([7, 6, 5, 4, 3]);
    const xps = DIFFICULTY_ORDER.map((d) => DIFFICULTY_PRESETS[d].xpPerRound);
    expect(xps).toEqual([4, 3, 2, 2, 1]);
    // 普通档与旧版完全一致：初始 10 / 每回合金币 5 / 每回合经验 2
    expect(DIFFICULTY_PRESETS.normal.initialGold).toBe(10);
    expect(DIFFICULTY_PRESETS.normal.incomePerRound).toBe(5);
    expect(DIFFICULTY_PRESETS.normal.xpPerRound).toBe(2);
  });

  it('难度合法性判断与非法回退', () => {
    for (const d of DIFFICULTY_ORDER) {
      expect(isDifficulty(d)).toBe(true);
      expect(normalizeDifficulty(d)).toBe(d);
    }
    expect(isDifficulty('impossible')).toBe(false);
    expect(normalizeDifficulty('impossible')).toBe('normal');
    expect(normalizeDifficulty(undefined)).toBe('normal');
    expect(difficultyAiShift('novice')).toBe(-4);
    expect(difficultyAiShift('nightmare')).toBe(4);
  });

  it('AI 成长节奏随新档位平移', () => {
    expect(aiLevel(1, 'novice')).toBe(3);
    expect(aiLevel(1, 'easy')).toBe(3);
    expect(aiLevel(1, 'hard')).toBe(4);
    expect(aiLevel(1, 'nightmare')).toBe(5); // +4：使用 R5 时刻表
    expect(aiEventRound(AI_PLAN[0], 'novice')).toBe(5); // R1 + 4
    expect(aiEventRound(AI_PLAN[0], 'nightmare')).toBe(1); // max(1, R1 - 4)
    // 新手 R1 还没有 AI 上阵
    const nov = createGame('n-diff', 'novice');
    expect(nov.players[1].aiUnits!.filter((u) => u.star > 0).length).toBe(0);
    // 噩梦 R1 更强：等级 5、更多上阵
    const nm = createGame('nm-diff', 'nightmare');
    expect(nm.players[1].level).toBe(5);
    expect(nm.players[1].aiUnits!.filter((u) => u.star > 0).length).toBeGreaterThanOrEqual(4);
  });
});

describe('自定义数值：范围校验与叠加规则', () => {
  it('范围常量与钳制', () => {
    expect([INITIAL_GOLD_MIN, INITIAL_GOLD_MAX]).toEqual([0, 100]);
    expect([INCOME_PER_ROUND_MIN, INCOME_PER_ROUND_MAX]).toEqual([0, 50]);
    expect([XP_PER_ROUND_MIN, XP_PER_ROUND_MAX]).toEqual([0, 50]);
    expect(clampInitialGold(-1)).toBe(0);
    expect(clampInitialGold(101)).toBe(100);
    expect(clampInitialGold(12.6)).toBe(13);
    expect(clampInitialGold('abc')).toBe(10);
    expect(clampIncomePerRound(99)).toBe(50);
    expect(clampIncomePerRound(-5)).toBe(0);
    expect(clampXpPerRound(51)).toBe(50);
    expect(clampXpPerRound(null)).toBe(2);
    expect(defaultCustomNumbers()).toEqual({ initialGold: 10, incomePerRound: 5, xpPerRound: 2 });
  });

  it('未开启自定义：完全使用难度预设', () => {
    for (const d of DIFFICULTY_ORDER) {
      const preset = DIFFICULTY_PRESETS[d];
      const eff = resolvePlayerNumbers(preset, null);
      expect(eff).toEqual({
        initialGold: preset.initialGold,
        incomePerRound: preset.incomePerRound,
        xpPerRound: preset.xpPerRound,
      });
      const off = resolvePlayerNumbers(preset, {
        enabled: false,
        initialGold: 99,
        incomePerRound: 42,
        xpPerRound: 42,
      });
      expect(off).toEqual({
        initialGold: preset.initialGold,
        incomePerRound: preset.incomePerRound,
        xpPerRound: preset.xpPerRound,
      });
    }
  });

  it('开启自定义：逐项覆盖对应预设项', () => {
    const preset = DIFFICULTY_PRESETS.normal;
    const eff = resolvePlayerNumbers(preset, {
      enabled: true,
      initialGold: 33,
      incomePerRound: 12,
      xpPerRound: 7,
    });
    expect(eff).toEqual({ initialGold: 33, incomePerRound: 12, xpPerRound: 7 });
    // 越界值在解析时被钳制到合法范围
    const clamped = resolvePlayerNumbers(preset, {
      enabled: true,
      initialGold: 999,
      incomePerRound: -5,
      xpPerRound: 80,
    });
    expect(clamped).toEqual({ initialGold: 100, incomePerRound: 0, xpPerRound: 50 });
    // 某字段缺失时回退该难度的预设项（逐项覆盖）
    const partial = resolvePlayerNumbers(preset, {
      enabled: true,
      initialGold: 20,
      incomePerRound: undefined,
      xpPerRound: 9,
    });
    expect(partial).toEqual({
      initialGold: 20,
      incomePerRound: preset.incomePerRound,
      xpPerRound: 9,
    });
  });
});

describe('新开局应用数值：仅玩家生效，AI 用难度预设', () => {
  it('createGame：玩家初始金币取自定义，AI 初始金币仍为难度预设', () => {
    const s = createGame('custom-init', 'normal', 10, 0, {
      initialGold: 33,
      incomePerRound: 12,
      xpPerRound: 7,
    });
    expect(s.players[0].gold).toBe(33);
    expect(s.playerInitialGold).toBe(33);
    expect(s.playerIncomePerRound).toBe(12);
    expect(s.playerXpPerRound).toBe(7);
    // AI 使用普通难度预设 10，不受自定义影响
    for (const p of s.players.slice(1)) expect(p.gold).toBe(10);
  });

  it('图鉴奖励在最终初始金币上额外叠加', () => {
    const s = createGame('custom-bonus', 'normal', 10, 3, {
      initialGold: 33,
      incomePerRound: 12,
      xpPerRound: 7,
    });
    expect(s.players[0].gold).toBe(36);
    expect(s.playerInitialGold).toBe(33);
    // 预设 10 + 3 = 13
    const s2 = createGame('custom-bonus-2', 'normal', 10, 3);
    expect(s2.players[0].gold).toBe(13);
  });

  it('回合结算：玩家用自定义每回合金币增量与经验增量', () => {
    const s = createGame('custom-settle', 'normal', 10, 0, {
      initialGold: 33,
      incomePerRound: 12,
      xpPerRound: 7,
    });
    const me = s.players[0];
    const report = finishPrepare(s);
    // 收入：基础 12 + 利息 3（33 金）+ 0 + 0 + 0 = 15
    expect(report.settle.baseIncome).toBe(12);
    expect(report.settle.interest).toBe(3);
    expect(report.settle.totalIncome).toBe(15);
    expect(me.gold).toBe(33 + 15);
    // 经验：7 → 等级 3 需 6 经验，升到 4 级后余 1
    expect(report.settle.xpGained).toBe(7);
    expect(me.level).toBe(4);
    expect(me.xp).toBe(1);
  });

  it('噩梦难度预设：玩家与 AI 初始金币为 8，每回合金币 +3，经验 +1', () => {
    const s = createGame('nm-settle', 'nightmare');
    const me = s.players[0];
    expect(me.gold).toBe(8);
    for (const p of s.players.slice(1)) expect(p.gold).toBe(8);
    const report = finishPrepare(s);
    expect(report.settle.baseIncome).toBe(3);
    expect(report.settle.interest).toBe(0);
    expect(report.settle.xpGained).toBe(1);
    expect(me.xp).toBe(1);
  });

  it('新手难度预设：玩家与 AI 初始金币为 12，每回合金币 +7，经验 +4', () => {
    const s = createGame('nv-settle', 'novice');
    const me = s.players[0];
    expect(me.gold).toBe(12);
    for (const p of s.players.slice(1)) expect(p.gold).toBe(12);
    const report = finishPrepare(s);
    expect(report.settle.baseIncome).toBe(7);
    expect(report.settle.interest).toBe(1);
    expect(report.settle.xpGained).toBe(4);
    expect(me.xp).toBe(4);
  });

  it('未传自定义参数时与原版行为一致（普通档：10 金 / 基础 5 / 经验 2）', () => {
    const s = createGame('default-same');
    expect(s.players[0].gold).toBe(10);
    expect(s.playerIncomePerRound).toBe(5);
    expect(s.playerXpPerRound).toBe(2);
    const report = finishPrepare(s);
    expect(report.settle.baseIncome).toBe(5);
    expect(report.settle.totalIncome).toBe(6);
    expect(report.settle.xpGained).toBe(2);
    expect(s.players[0].gold).toBe(16);
  });

  it('非法难度与非法自定义值被修正', () => {
    const s = createGame('bad-diff', 'impossible' as unknown as Difficulty);
    expect(s.difficulty).toBe('normal');
    expect(s.players[0].gold).toBe(10);
    const s2 = createGame('bad-num', 'normal', 10, 0, {
      initialGold: 999,
      incomePerRound: -9,
      xpPerRound: 123,
    });
    expect(s2.players[0].gold).toBe(100);
    expect(s2.playerIncomePerRound).toBe(0);
    expect(s2.playerXpPerRound).toBe(50);
  });

  it('createSimGame（全 AI 模拟）不使用自定义数值', () => {
    const s = createSimGame('sim-custom', 'normal', 'T1');
    expect(s.players[0].gold).toBe(10);
    expect(s.players[0].isHuman).toBe(false);
    expect(s.players[0].aiUnits!.length).toBeGreaterThan(0);
  });
});
