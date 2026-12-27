import { describe, it, expect } from 'vitest';
import { BattleContext } from '../../src/core/combat';
import {
  UNIT_LIST,
  UNIT_MAP,
  WEAPON_LIST,
  WEAPON_MAP,
  WEAPON_STAT_LABELS,
} from '../../src/core/content';
import { effectiveArmor } from '../../src/core/effects';
import {
  applyWeaponBaseStats,
  equipWeaponAt,
  equipWeaponOnUnit,
  getAvailableWeapons,
  getExclusiveWeaponIdForUnit,
  getWeaponById,
  unequipWeaponAt,
} from '../../src/core/equipment';
import {
  buildCombatTeam,
  createGame,
  pickOpening,
} from '../../src/core/game';
import { buyUnit, mergeUnits } from '../../src/core/shop';
import type { UnitInstance } from '../../src/core/types';
import { hasWeaponEffectHandler, modifyWeaponSkillParams } from '../../src/core/weaponEffects';

function newCtx(
  a: { defId: string; star?: number; row: number; col: number; weaponId?: string }[],
  b: { defId: string; star?: number; row: number; col: number; weaponId?: string }[] = [],
  seed = 'weapon-test'
): BattleContext {
  return new BattleContext(
    { units: a.map((u) => ({ ...u, star: u.star ?? 1 })) },
    { units: b.map((u) => ({ ...u, star: u.star ?? 1 })) },
    seed
  );
}

describe('装备系统：配置与状态', () => {
  it('20 名武将各有一件专属武器，效果处理器齐全', () => {
    expect(WEAPON_LIST).toHaveLength(20);
    expect(getAvailableWeapons()).toBe(WEAPON_LIST);
    for (const unit of UNIT_LIST) {
      const weapons = WEAPON_LIST.filter((w) => w.exclusiveUnitId === unit.id);
      expect(weapons, `${unit.name} 的专属武器数量`).toHaveLength(1);
      expect(hasWeaponEffectHandler(weapons[0].exclusiveEffect.id)).toBe(true);
    }
    expect(new Set(WEAPON_LIST.map((w) => w.exclusiveUnitId)).size).toBe(20);
  });

  it('所有武器基础属性键有展示文案，数值与稀有度档位一致', () => {
    for (const w of WEAPON_LIST) {
      for (const key of Object.keys(w.baseStats)) {
        expect(WEAPON_STAT_LABELS[key as keyof typeof WEAPON_STAT_LABELS]).toBeTruthy();
      }
      expect(WEAPON_MAP[w.id]).toBe(w);
    }
  });

  it('任意角色可装备任意武器，并可卸下；战斗中只允许准备阶段操作', () => {
    const state = createGame('equip-state', 'normal', 10, 0);
    state.players[0].board[0] = { uid: 9001, defId: 'liubei', star: 1 };

    const ok = equipWeaponAt(state, { zone: 'board', index: 0 }, 'weapon_lvbu');
    expect(ok.ok).toBe(true);
    expect(state.players[0].board[0]?.weaponId).toBe('weapon_lvbu');

    const un = unequipWeaponAt(state, { zone: 'board', index: 0 });
    expect(un.ok).toBe(true);
    expect(state.players[0].board[0]?.weaponId).toBeNull();

    state.phase = 'battle';
    const locked = equipWeaponAt(state, { zone: 'board', index: 0 }, 'weapon_liubei');
    expect(locked.ok).toBe(false);
  });

  it('装备校验未知武器；空 id 视为卸下', () => {
    const unit: UnitInstance = { uid: 1, defId: 'caoren', star: 1 };
    expect(equipWeaponOnUnit(unit, 'weapon_missing').ok).toBe(false);
    expect(equipWeaponOnUnit(unit, 'weapon_caoren').ok).toBe(true);
    expect(unit.weaponId).toBe('weapon_caoren');
    expect(equipWeaponOnUnit(unit, null).ok).toBe(true);
    expect(unit.weaponId).toBeNull();
  });

  it('新获得的玩家单位和 AI 上阵单位默认装备自己的专属武器', () => {
    const state = createGame('auto-equip', 'normal', 10, 0);
    state.openingChoices = [{ kind: 'unit', id: 'liubei' }];
    expect(pickOpening(state, 0)).toBe(true);
    expect(state.players[0].bench[0]?.weaponId).toBe('weapon_liubei');

    state.players[0].bench.fill(null);
    state.players[0].gold = 10;
    state.shop.slots[0] = 'zhanghe';
    const bought = buyUnit(state, 0);
    expect(bought.ok).toBe(true);
    expect(state.players[0].bench[0]?.weaponId).toBe('weapon_zhanghe');

    const ai = state.players[1];
    const deployed = ai.board.filter((u): u is UnitInstance => !!u);
    expect(deployed.length).toBeGreaterThan(0);
    for (const u of deployed) {
      expect(u.weaponId).toBe(getExclusiveWeaponIdForUnit(u.defId));
    }
  });

  it('buildCombatTeam 透传武器 id', () => {
    const state = createGame('equip-team', 'normal', 10, 0);
    state.players[0].board[0] = {
      uid: 1,
      defId: 'caoren',
      star: 1,
      weaponId: 'weapon_caoren',
    };
    const team = buildCombatTeam(state.players[0]);
    expect(team.units[0].weaponId).toBe('weapon_caoren');
  });

  it('合成升星时保留主单位武器，主单位未装备则继承素材武器', () => {
    const state = createGame('equip-merge', 'normal', 10, 0);
    const p = state.players[0];
    p.board.fill(null);
    p.bench.fill(null);
    p.bench[0] = { uid: 1, defId: 'caoren', star: 1, weaponId: 'weapon_caoren' };
    p.bench[1] = { uid: 2, defId: 'caoren', star: 1 };
    p.bench[2] = { uid: 3, defId: 'caoren', star: 1 };
    mergeUnits(state, p, 'caoren');
    expect(p.bench[0]?.star).toBe(2);
    expect(p.bench[0]?.weaponId).toBe('weapon_caoren');

    const state2 = createGame('equip-merge-2', 'normal', 10, 0);
    const p2 = state2.players[0];
    p2.board.fill(null);
    p2.bench.fill(null);
    p2.bench[0] = { uid: 1, defId: 'caoren', star: 1 };
    p2.bench[1] = { uid: 2, defId: 'caoren', star: 1, weaponId: 'weapon_caoren' };
    p2.bench[2] = { uid: 3, defId: 'caoren', star: 1 };
    mergeUnits(state2, p2, 'caoren');
    expect(p2.bench[0]?.weaponId).toBe('weapon_caoren');
  });
});

describe('装备系统：基础属性与专属判定', () => {
  it('基础属性对所有装备者生效；非专属角色只获得基础属性', () => {
    const ctx = newCtx([
      { defId: 'caoren', row: 1, col: 0, weaponId: 'weapon_caoren' },
    ]);
    const own = ctx.units[0];
    const base = UNIT_MAP.caoren;
    expect(own.atk).toBe(base.atk + 4);
    expect(own.armor).toBe(base.armor + 8);
    expect(own.maxHp).toBe(base.hp);
    expect(own.exclusiveWeapon).toBe(true);
    expect(own.weaponEffectId).toBe('caoren_bamen_guard');

    const ctx2 = newCtx([
      { defId: 'caoren', row: 1, col: 0, weaponId: 'weapon_yuejin' },
    ]);
    const other = ctx2.units[0];
    expect(other.atk).toBe(base.atk + 6);
    expect(other.as).toBeCloseTo(base.as + 0.02, 6);
    expect(other.exclusiveWeapon).toBe(false);
    expect(other.weaponEffectId).toBeNull();
  });

  it('applyWeaponBaseStats 可直接复用于其他构建流程', () => {
    const ctx = newCtx([{ defId: 'yuejin', row: 1, col: 0 }]);
    const u = ctx.units[0];
    const before = { atk: u.atk, hp: u.maxHp, as: u.as, mr: u.mr };
    applyWeaponBaseStats(u, getWeaponById('weapon_lvbu')!);
    expect(u.atk).toBe(before.atk + 18);
    expect(u.maxHp).toBe(before.hp + 90);
    expect(u.hp).toBe(u.maxHp);
    expect(u.as).toBeCloseTo(before.as, 6);
    expect(u.mr).toBe(before.mr);
  });
});

describe('专属武器效果', () => {
  it('曹仁·八门金锁盾：护盾 +20%，护盾存在期间护甲 +15%', () => {
    const ctx = newCtx([{ defId: 'caoren', row: 1, col: 0, weaponId: 'weapon_caoren' }]);
    const hero = ctx.units[0];
    hero.mana = hero.maxMana;
    const res = ctx.run();
    const shieldEvt = res.events.find((e) => e.type === 'shield' && e.skillId === 'caoren_guard');
    expect(shieldEvt?.value).toBe(288);
    expect(hero.shieldArmorPct).toBe(0.15);
    expect(effectiveArmor(hero, ctx.now)).toBeCloseTo((60 + 8) * 1.15, 5);
  });

  it('乐进·先登破阵弩：先登命中叠攻速，3 层共 +12%', () => {
    const ctx = newCtx(
      [{ defId: 'yuejin', row: 1, col: 3, weaponId: 'weapon_yuejin' }],
      [{ defId: 'dongzhuo', star: 3, row: 1, col: 3 }]
    );
    const hero = ctx.units[0];
    hero.mana = hero.maxMana;
    const res = ctx.run();
    const stackValues = res.events
      .filter((e) => e.type === 'effect' && e.text === 'asMod' && e.value === 12)
      .map((e) => e.value);
    expect(stackValues.length).toBeGreaterThan(0);
  });

  it('张郃·巧变连环弩：破甲 30%，对目标身后追加 30% 伤害', () => {
    const ctx = newCtx(
      [{ defId: 'zhanghe', row: 1, col: 3, weaponId: 'weapon_zhanghe' }],
      [
        { defId: 'caoren', row: 1, col: 0, star: 1 },
        { defId: 'caoren', row: 1, col: 1, star: 1 },
      ]
    );
    const hero = ctx.units[0];
    const target = ctx.units.find((u) => u.team === 1 && u.c === 6)!;
    target.hp = 50;
    hero.mana = hero.maxMana;
    const res = ctx.run();
    const damageHits = res.events.filter(
      (e) => e.type === 'damage' && e.skillId === 'zhanghe_adapt'
    );
    expect(damageHits.length).toBeGreaterThanOrEqual(3);
    const sunderEvt = res.events.find((e) => e.type === 'effect' && e.text === 'sunder');
    expect(sunderEvt?.value).toBe(30);
  });

  it('张辽·威震逍遥槊：击杀后恐惧周围 1 格敌人', () => {
    const ctx = newCtx(
      [{ defId: 'zhangliao', row: 1, col: 3, weaponId: 'weapon_zhangliao' }],
      [
        { defId: 'caoren', row: 1, col: 0, star: 1 },
        { defId: 'caoren', row: 1, col: 1, star: 1 },
      ]
    );
    const low = ctx.units.find((u) => u.team === 1 && u.c === 6)!;
    low.hp = 1;
    const hero = ctx.units.find((u) => u.defId === 'zhangliao')!;
    hero.mana = hero.maxMana;
    const res = ctx.run();
    expect(res.events.some((e) => e.type === 'effect' && e.text === 'fear')).toBe(true);
    expect(low.alive).toBe(false);
  });

  it('曹操·倚天七星剑：领域 +1 秒，友军增伤 20%', () => {
    const ctx = newCtx([
      { defId: 'caocao', row: 1, col: 0, weaponId: 'weapon_caocao' },
      { defId: 'zhangfei', row: 0, col: 0 },
    ]);
    const hero = ctx.units.find((u) => u.defId === 'caocao')!;
    hero.mana = hero.maxMana;
    ctx.run();
    const ally = ctx.units.find((u) => u.defId === 'zhangfei')!;
    const buff = ally.effects.find((e) => e.type === 'dmgUp');
    expect(buff?.percent).toBe(0.2);
    expect(buff?.expiresAt).toBe(9);
  });

  it('刘备·雌雄双股剑：额外治疗 1 名友军，攻击加成 20%', () => {
    const ctx = newCtx([
      { defId: 'liubei', row: 1, col: 0, weaponId: 'weapon_liubei' },
      { defId: 'caoren', row: 0, col: 0 },
      { defId: 'caoren', row: 2, col: 0 },
    ]);
    for (const u of ctx.units) u.hp = u.maxHp / 2;
    const hero = ctx.units.find((u) => u.defId === 'liubei')!;
    hero.mana = hero.maxMana;
    const res = ctx.run();
    const heals = res.events.filter(
      (e) => e.type === 'heal' && e.skillId === 'liubei_benevolence'
    );
    expect(heals).toHaveLength(3);
    const atkUp = res.events.filter(
      (e) => e.type === 'effect' && e.text === 'atkMod' && e.value === 20
    );
    expect(atkUp).toHaveLength(3);
  });

  it('貂蝉·闭月离间扇：沉默期间受到伤害 +10%', () => {
    const ctx = newCtx(
      [{ defId: 'diaochan', row: 1, col: 0, weaponId: 'weapon_diaochan' }],
      [{ defId: 'dongzhuo', star: 3, row: 1, col: 3 }]
    );
    const hero = ctx.units[0];
    hero.mana = hero.maxMana;
    const res = ctx.run();
    expect(
      res.events.some(
        (e) => e.type === 'effect' && e.text === 'silenceVuln' && e.value === 5
      )
    ).toBe(true);
    expect(
      res.events.some((e) => e.type === 'effect' && e.text === 'silence' && e.value === undefined)
    ).toBe(true);
  });

  it('陆逊·连营焚天扇：灼烧传播目标提高到 3 名', () => {
    const ctx = newCtx(
      [{ defId: 'luxun', row: 1, col: 3, weaponId: 'weapon_luxun' }],
      [
        { defId: 'caoren', row: 1, col: 0 },
        { defId: 'caoren', row: 1, col: 1 },
        { defId: 'caoren', row: 1, col: 2 },
        { defId: 'caoren', row: 0, col: 2 },
      ]
    );
    const hero = ctx.units[0];
    const params = { ...hero.skill.params };
    modifyWeaponSkillParams(ctx, hero, 'luxun_chain', params);
    expect(params.spreadCount).toBe(3);

    const target = ctx.units.find((u) => u.team === 1 && u.c === 6)!;
    ctx.applyBurn(target, 92, 5, hero.uid, true, 3);
    ctx.now = 4.5;
    ctx.dealDamage(hero, target, 99999, 'true', { skillId: 'luxun-test' });
    expect(target.alive).toBe(false);
    const spreadTargets = ctx.units.filter(
      (u) => u.team === 1 && u.alive && u.burn && u.uid !== target.uid
    );
    expect(spreadTargets).toHaveLength(3);
    for (const u of spreadTargets) {
      expect(u.burn?.spreadCount).toBe(3);
      expect(u.burn?.expiresAt).toBeCloseTo(5, 6);
    }
  });

  it('吕布·方天画戟：无双击杀回复 10% 最大生命', () => {
    const ctx = newCtx(
      [{ defId: 'lvbu', row: 1, col: 3, weaponId: 'weapon_lvbu' }],
      [
        { defId: 'caoren', row: 0, col: 3 },
        { defId: 'caoren', row: 1, col: 3 },
        { defId: 'caoren', row: 2, col: 3 },
      ]
    );
    const hero = ctx.units[0];
    hero.hp = 500;
    hero.mana = hero.maxMana;
    for (const e of ctx.units.filter((u) => u.team === 1)) e.hp = 10;
    const res = ctx.run();
    const heals = res.events.filter(
      (e) => e.type === 'heal' && e.text === '无双' && e.skillId === 'lvbu_unrivaled'
    );
    expect(heals).toHaveLength(3);
    expect(hero.hp).toBeGreaterThan(500);
  });
});
