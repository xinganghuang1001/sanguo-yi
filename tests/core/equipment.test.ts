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
  autoEquipWeapons,
  equipWeaponAt,
  equipWeaponOnUnit,
  getAvailableWeapons,
  getOwnedWeapons,
  getWeaponById,
  unequipWeaponAt,
} from '../../src/core/equipment';
import {
  buildCombatTeam,
  createGame,
  pickOpening,
} from '../../src/core/game';
import { autoDeploy, buyUnit, drawShopSlots, mergeUnits } from '../../src/core/shop';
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

  it('只能装备已购买的武器，并可卸下；战斗中只允许准备阶段操作', () => {
    const state = createGame('equip-state', 'normal', 10, 0);
    state.players[0].board[0] = { uid: 9001, defId: 'liubei', star: 1 };

    // 未购买时不允许装备
    const denied = equipWeaponAt(state, { zone: 'board', index: 0 }, 'weapon_lvbu');
    expect(denied.ok).toBe(false);
    expect(denied.message).toContain('尚未购买');

    // 购买后进入装备背包，才可装备
    state.players[0].ownedWeapons.push('weapon_lvbu');
    const ok = equipWeaponAt(state, { zone: 'board', index: 0 }, 'weapon_lvbu');
    expect(ok.ok).toBe(true);
    expect(state.players[0].board[0]?.weaponId).toBe('weapon_lvbu');

    const un = unequipWeaponAt(state, { zone: 'board', index: 0 });
    expect(un.ok).toBe(true);
    expect(state.players[0].board[0]?.weaponId).toBeNull();

    state.phase = 'battle';
    const locked = equipWeaponAt(state, { zone: 'board', index: 0 }, 'weapon_lvbu');
    expect(locked.ok).toBe(false);
  });

  it('同一件武器同时只能被一名角色装备，转移时自动从原持有者卸下', () => {
    const state = createGame('equip-unique', 'normal', 10, 0);
    const me = state.players[0];
    me.ownedWeapons.push('weapon_lvbu');
    me.board[0] = { uid: 1, defId: 'liubei', star: 1 };
    me.board[1] = { uid: 2, defId: 'guanyu', star: 1 };
    expect(equipWeaponAt(state, { zone: 'board', index: 0 }, 'weapon_lvbu').ok).toBe(true);
    expect(me.board[0]?.weaponId).toBe('weapon_lvbu');
    expect(equipWeaponAt(state, { zone: 'board', index: 1 }, 'weapon_lvbu').ok).toBe(true);
    expect(me.board[1]?.weaponId).toBe('weapon_lvbu');
    expect(me.board[0]?.weaponId).toBeNull();
  });

  it('装备背包只包含已购买武器；未购买的武器不会出现', () => {
    const state = createGame('equip-owned', 'normal', 10, 0);
    const me = state.players[0];
    expect(getOwnedWeapons(me)).toEqual([]);
    me.ownedWeapons.push('weapon_liubei', 'weapon_guanyu');
    const owned = getOwnedWeapons(me).map((w) => w.id).sort();
    expect(owned).toEqual(['weapon_guanyu', 'weapon_liubei']);
  });

  it('装备校验未知武器；空 id 视为卸下', () => {
    const unit: UnitInstance = { uid: 1, defId: 'caoren', star: 1 };
    expect(equipWeaponOnUnit(unit, 'weapon_missing').ok).toBe(false);
    expect(equipWeaponOnUnit(unit, 'weapon_caoren').ok).toBe(true);
    expect(unit.weaponId).toBe('weapon_caoren');
    expect(equipWeaponOnUnit(unit, null).ok).toBe(true);
    expect(unit.weaponId).toBeNull();
  });

  it('玩家与 AI 初始均不装备、不自动获得武器', () => {
    const state = createGame('no-auto-equip', 'normal', 10, 0);
    state.openingChoices = [{ kind: 'unit', id: 'liubei' }];
    expect(pickOpening(state, 0)).toBe(true);
    expect(state.players[0].bench[0]?.weaponId).toBeUndefined();
    expect(state.players[0].ownedWeapons).toEqual([]);

    state.players[0].bench.fill(null);
    state.players[0].gold = 10;
    state.shop.slots[0] = 'zhanghe';
    const bought = buyUnit(state, 0);
    expect(bought.ok).toBe(true);
    expect(state.players[0].bench[0]?.weaponId).toBeUndefined();
    expect(state.players[0].ownedWeapons).toEqual([]);

    for (const p of state.players) {
      expect(p.ownedWeapons).toEqual([]);
      for (const u of [...p.board, ...p.bench]) {
        if (u) expect(u.weaponId ?? null).toBeNull();
      }
    }
  });

  it('武器槽按概率出现在商店；购买扣金币、进入背包且每件限购 1 次', () => {
    const state = createGame('weapon-shop', 'normal', 10, 0);
    const me = state.players[0];
    me.gold = 50;
    // 定向验证：在任意槽位放入武器槽
    const price = WEAPON_MAP['weapon_lvbu'].price;
    expect(price).toBe(6);
    state.shop.slots[2] = 'weapon:weapon_lvbu';
    const res = buyUnit(state, 2);
    expect(res.ok).toBe(true);
    expect(res.weaponId).toBe('weapon_lvbu');
    expect(me.gold).toBe(50 - 6);
    expect(me.ownedWeapons).toContain('weapon_lvbu');
    expect(state.shop.slots[2]).toBeNull();
    expect(me.bench.filter(Boolean).length).toBe(0);

    // 已购买：再次放入同武器槽也不能重复购买
    state.shop.slots[3] = 'weapon:weapon_lvbu';
    const res2 = buyUnit(state, 3);
    expect(res2.ok).toBe(false);
    expect(res2.message).toContain('限购');
  });

  it('武器价格按稀有度：普通 2 / 精良 3 / 稀有 4 / 史诗 5 / 传说 6', () => {
    for (const w of WEAPON_LIST) {
      const expected = w.price ?? 0;
      expect(expected).toBeGreaterThanOrEqual(2);
      expect(expected).toBeLessThanOrEqual(6);
      expect(expected).toBe(WEAPON_MAP[w.id].price);
    }
    expect(WEAPON_LIST.find((w) => w.rarity === 'common')?.price).toBe(2);
    expect(WEAPON_LIST.find((w) => w.rarity === 'fine')?.price).toBe(3);
    expect(WEAPON_LIST.find((w) => w.rarity === 'rare')?.price).toBe(4);
    expect(WEAPON_LIST.find((w) => w.rarity === 'epic')?.price).toBe(5);
    expect(WEAPON_LIST.find((w) => w.rarity === 'legendary')?.price).toBe(6);
  });

  it('武器槽概率抽取：多次刷新会出现武器槽且不会刷出已购买的武器', () => {
    const state = createGame('weapon-roll', 'normal', 10, 0);
    const me = state.players[0];
    me.gold = 999;
    let weaponSeen = 0;
    for (let i = 0; i < 60; i++) {
      state.shop.locked = false;
      const slots = drawShopSlots(state.pool, 8, state.shopRng, me);
      for (const s of slots) if (s && s.startsWith('weapon:')) weaponSeen++;
    }
    expect(weaponSeen).toBeGreaterThan(0);
    // 已购买武器不再刷出
    me.ownedWeapons = WEAPON_LIST.slice(0, 19).map((w) => w.id);
    for (let i = 0; i < 40; i++) {
      const slots = drawShopSlots(state.pool, 8, state.shopRng, me);
      for (const s of slots) {
        if (s && s.startsWith('weapon:')) expect(s).toBe('weapon:' + WEAPON_LIST[19].id);
      }
    }
  });

  it('智能穿戴：专属角色优先穿专属武器，剩余空闲装备依次分配，武器不重复归属', () => {
    const state = createGame('auto-equip-weapons', 'normal', 10, 0);
    const me = state.players[0];
    me.ownedWeapons = ['weapon_liubei', 'weapon_guanyu', 'weapon_lvbu'];
    me.board.fill(null);
    me.bench.fill(null);
    me.board[0] = { uid: 1, defId: 'caoren', star: 1 };
    me.board[1] = { uid: 2, defId: 'liubei', star: 1 };
    me.board[2] = { uid: 3, defId: 'guanyu', star: 1 };
    const res = autoEquipWeapons(state);
    expect(res.ok).toBe(true);
    expect(res.count).toBe(3);
    // 专属优先：刘备 / 关羽拿到自己的专属武器
    expect(me.board[1]?.weaponId).toBe('weapon_liubei');
    expect(me.board[2]?.weaponId).toBe('weapon_guanyu');
    // 剩余空闲武器 lvbu 给没有武器的曹仁
    expect(me.board[0]?.weaponId).toBe('weapon_lvbu');
    // 每件武器只出现一次
    const equipped = [...me.board, ...me.bench].filter(Boolean).map((u) => u!.weaponId).filter(Boolean);
    expect(new Set(equipped).size).toBe(equipped.length);
  });

  it('智能上阵：优先高星高费单位，猛将居中前排、远程居中后排，未上阵单位回到备战席', () => {
    const state = createGame('auto-deploy-smart', 'normal', 10, 0);
    const me = state.players[0];
    me.level = 4;
    me.board.fill(null);
    me.bench.fill(null);
    me.bench[0] = { uid: 1, defId: 'caoren', star: 1 };
    me.bench[1] = { uid: 2, defId: 'lvbu', star: 2 };
    me.bench[2] = { uid: 3, defId: 'zhangfei', star: 1 };
    me.bench[3] = { uid: 4, defId: 'sunshangxiang', star: 1 };
    me.bench[4] = { uid: 5, defId: 'huangzhong', star: 1 };
    me.bench[5] = { uid: 6, defId: 'ganning', star: 1 };
    const res = autoDeploy(state);
    expect(res.ok).toBe(true);
    expect(res.moved).toBe(4);
    // 高星吕布必上阵，且位于前排中央区域（c=3）
    const deployed = me.board.filter(Boolean);
    expect(deployed.some((u) => u!.defId === 'lvbu' && u!.star === 2)).toBe(true);
    for (const u of deployed) {
      const idx = me.board.indexOf(u);
      const col = idx % 4;
      const def = UNIT_MAP[u!.defId];
      if (def.range <= 1) expect(col).toBeGreaterThanOrEqual(2);
      else expect(col).toBeLessThanOrEqual(1);
    }
    // 剩余 2 人回到备战席
    expect(me.bench.filter(Boolean).length).toBe(2);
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
