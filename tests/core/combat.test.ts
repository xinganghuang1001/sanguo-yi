import { describe, it, expect } from 'vitest';
import { BattleContext, simulateBattle } from '../../src/core/combat';
import { AI_TEMPLATES, TRAIT_MAP, UNIT_LIST, UNIT_MAP } from '../../src/core/content';
import { computeTraits } from '../../src/core/traits';
import type { CombatTeamInput, CombatTeamUnit } from '../../src/core/types';

function place(ids: string[], star = 1): CombatTeamUnit[] {
  const front: [number, number][] = [
    [0, 3],
    [1, 3],
    [2, 3],
    [3, 3],
    [0, 2],
    [1, 2],
    [2, 2],
    [3, 2],
  ];
  const back: [number, number][] = [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [0, 1],
    [1, 1],
    [2, 1],
    [3, 1],
  ];
  let fi = 0;
  let bi = 0;
  return ids.map((defId) => {
    const def = UNIT_MAP[defId];
    const pos = def.range <= 1 ? front[fi++] : back[bi++];
    return { defId, star, row: pos[0], col: pos[1] };
  });
}

function one(defId: string, row = 1, col = 3, star = 1): CombatTeamInput {
  return { units: [{ defId, star, row, col }] };
}

describe('战斗核心：确定性与终止', () => {
  it('同 seed 两次模拟事件流完全一致', () => {
    const a: CombatTeamInput = { units: place(AI_TEMPLATES.T1) };
    const b: CombatTeamInput = { units: place(AI_TEMPLATES.T2) };
    const r1 = simulateBattle(a, b, 'determinism-seed');
    const r2 = simulateBattle(a, b, 'determinism-seed');
    expect(JSON.stringify(r1.events)).toBe(JSON.stringify(r2.events));
    expect(r1.winnerTeam).toBe(r2.winnerTeam);
    expect(r1.tickCount).toBe(r2.tickCount);
    expect(r1.events.length).toBeGreaterThan(0);
  });

  it('战斗必然在 250 tick 内结束（坦克对局触发超时判定）', () => {
    const tanks: CombatTeamInput = {
      units: Array.from({ length: 8 }, (_, i) => ({
        defId: i % 2 === 0 ? 'caoren' : 'dongzhuo',
        star: 3,
        row: i % 4,
        col: Math.floor(i / 4) === 0 ? 3 : 2,
      })),
    };
    const res = simulateBattle(tanks, tanks, 'timeout-test');
    expect(res.tickCount).toBeLessThanOrEqual(250);
    expect(res.timedOut).toBe(true);
    expect([0, 1]).toContain(res.winnerTeam);
    expect(res.events[res.events.length - 1]?.t ?? 0).toBeLessThanOrEqual(25);
  });

  it('空场一方直接判负，双方空场随机判胜', () => {
    const empty: CombatTeamInput = { units: [] };
    const oneUnit: CombatTeamInput = { units: [{ defId: 'caoren', star: 1, row: 0, col: 0 }] };
    const r1 = simulateBattle(empty, oneUnit, 'empty-a');
    expect(r1.winnerTeam).toBe(1);
    expect(r1.survivorsA.length).toBe(0);
    expect(r1.survivorsB.length).toBe(1);

    const r2 = simulateBattle(oneUnit, empty, 'empty-b');
    expect(r2.winnerTeam).toBe(0);

    const r3 = simulateBattle(empty, empty, 'empty-both');
    expect(r3.doubleKo).toBe(true);
    expect([0, 1]).toContain(r3.winnerTeam);
  });
});

describe('战斗核心：阵容对局', () => {
  it('3★ 高费强队碾压 1★ 杂兵', () => {
    const strong: CombatTeamInput = {
      units: place(['lvbu', 'zhugeliang', 'guanyu', 'zhangliao', 'luxun'], 3),
    };
    const weak: CombatTeamInput = { units: [{ defId: 'caoren', star: 1, row: 1, col: 3 }] };
    const res = simulateBattle(strong, weak, 'strong-vs-weak');
    expect(res.winnerTeam).toBe(0);
    expect(res.survivorsB.length).toBe(0);
    expect(res.survivorsA.length).toBeGreaterThan(0);
  });

  it('镜像阵容同 seed 结果一致且胜负与存活一致', () => {
    const t1: CombatTeamInput = { units: place(AI_TEMPLATES.T1) };
    const t1b: CombatTeamInput = { units: place(AI_TEMPLATES.T1) };
    const r1 = simulateBattle(t1, t1b, 'mirror-seed');
    const r2 = simulateBattle(t1, t1b, 'mirror-seed');
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
    if (!r1.timedOut) {
      const winnerAlive = r1.winnerTeam === 0 ? r1.survivorsA : r1.survivorsB;
      const loserAlive = r1.winnerTeam === 0 ? r1.survivorsB : r1.survivorsA;
      if (!r1.doubleKo) {
        expect(winnerAlive.length).toBeGreaterThan(0);
        expect(loserAlive.length).toBe(0);
      }
    }
  });

  it('满编 T1 vs T2 正常完赛（不变量校验）', () => {
    const t1: CombatTeamInput = { units: place(AI_TEMPLATES.T1) };
    const t2: CombatTeamInput = { units: place(AI_TEMPLATES.T2) };
    const res = simulateBattle(t1, t2, 't1-vs-t2');
    expect(res.initial.length).toBe(16);
    expect(res.tickCount).toBeGreaterThan(0);
    expect(res.tickCount).toBeLessThanOrEqual(250);
    expect([0, 1]).toContain(res.winnerTeam);
    expect(res.events.some((e) => e.type === 'damage')).toBe(true);
    expect(res.events.some((e) => e.type === 'attack')).toBe(true);
    if (!res.timedOut && !res.doubleKo) {
      const winnerAlive = res.winnerTeam === 0 ? res.survivorsA : res.survivorsB;
      const loserAlive = res.winnerTeam === 0 ? res.survivorsB : res.survivorsA;
      expect(winnerAlive.length).toBeGreaterThan(0);
      expect(loserAlive.length).toBe(0);
    }
  });
});

describe('战斗核心：羁绊', () => {
  it('羁绊计数只统计不同武将（重复同名只计 1 次）', () => {
    const traits = computeTraits(['zhangfei', 'zhangfei', 'liubei']);
    const shu = traits.find((t) => t.id === 'shu')!;
    expect(shu.count).toBe(2);
    expect(shu.tier).toBe(0);
    const vanguard = traits.find((t) => t.id === 'vanguard')!;
    expect(vanguard.count).toBe(1);
    expect(vanguard.tier).toBe(-1);
  });

  it('魏 5 档：全体魏将开局获得最高档护盾', () => {
    const wei: CombatTeamInput = {
      units: place(['caoren', 'yuejin', 'zhanghe', 'zhangliao', 'caocao']),
    };
    const res = simulateBattle(wei, one('caoren', 0, 3), 'trait-wei');
    const teamA = res.initial.filter((u) => u.team === 0);
    expect(teamA.length).toBe(5);
    const topShield = TRAIT_MAP['wei'].params[2].shield;
    for (const u of teamA) expect(u.shield).toBeGreaterThanOrEqual(topShield);
  });

  it('蜀 5 档：桃园吸血触发 heal 事件', () => {
    const shu: CombatTeamInput = {
      units: place(['zhangfei', 'liubei', 'huangzhong', 'guanyu', 'zhugeliang']),
    };
    const res = simulateBattle(shu, one('caoren', 1, 3, 3), 'trait-shu');
    expect(res.events.some((e) => e.type === 'heal' && e.text === '吸血')).toBe(true);
  });

  it('吴 2 档：普攻命中附带灼烧，产生真实伤害', () => {
    const wu: CombatTeamInput = {
      units: place(['ganning', 'sunshangxiang']),
    };
    const res = simulateBattle(wu, one('caoren', 1, 3, 3), 'trait-wu');
    expect(res.events.some((e) => e.type === 'damage' && e.dmgType === 'true')).toBe(true);
  });
});

describe('战斗核心：20 个技能全部可触发', () => {
  for (const def of UNIT_LIST) {
    it(`${def.name}·${def.skill.name} 施法且产生可见效果`, () => {
      const ctx = new BattleContext(
        { units: [{ defId: def.id, star: 1, row: 1, col: 3 }] },
        {
          units: [
            { defId: 'caoren', star: 1, row: 0, col: 3 },
            { defId: 'caoren', star: 1, row: 1, col: 3 },
            { defId: 'caoren', star: 1, row: 2, col: 3 },
          ],
        },
        `skill-${def.id}`
      );
      const hero = ctx.units[0];
      hero.mana = hero.maxMana;
      const result = ctx.run();
      const castIdx = result.events.findIndex(
        (e) => e.type === 'cast' && e.skillId === def.skill.id
      );
      expect(castIdx, `${def.name} 未施放 ${def.skill.id}`).toBeGreaterThanOrEqual(0);
      const after = result.events.slice(castIdx + 1);
      expect(
        after.some(
          (e) =>
            e.type === 'damage' ||
            e.type === 'heal' ||
            e.type === 'shield' ||
            e.type === 'effect' ||
            e.type === 'death'
        ),
        `${def.name} 技能无可见效果`
      ).toBe(true);
      expect(result.tickCount).toBeLessThanOrEqual(250);
    });
  }
});
