import { describe, it, expect } from 'vitest';
import { BattleContext } from '../../src/core/combat';
import { STORY_BOND_LIST, STORY_BOND_MAP, UNIT_MAP } from '../../src/core/content';
import {
  applyStoryBondsOnStart,
  computeActiveStoryBonds,
  missingStoryBondUnits,
  modifyStoryBondSkillParams,
  storyBondUnitNames,
} from '../../src/core/storyBonds';
import { storyBondDetailModalHtml, storyBondsCodexHtml, storyBondsPanelHtml, storyBondTooltipHtml } from '../../src/render/ui';
import type { CombatUnit } from '../../src/core/types';

/**
 * 仅初始化典故羁绊本身：用空队伍创建战斗上下文，再手动加入单位并只调用 applyStoryBondsOnStart，
 * 避免阵营/职业羁绊干扰数值断言。
 */
function bareCtx(team = 0): BattleContext {
  return new BattleContext({ units: [] }, { units: [] }, 'bond-test');
}

function makeUnit(ctx: BattleContext, defId: string, team: 0 | 1 = 0): CombatUnit {
  const def = UNIT_MAP[defId];
  const unit: CombatUnit = {
    uid: 1000 + ctx.units.length,
    defId: def.id,
    name: def.name,
    star: 1,
    team,
    cls: def.class,
    faction: def.faction,
    r: 1,
    c: team === 0 ? 3 : 4,
    maxHp: def.hp,
    hp: def.hp,
    atk: def.atk,
    as: def.as,
    armor: def.armor,
    mr: def.mr,
    range: def.range,
    mana: 0,
    maxMana: def.manaMax,
    manaStart: def.manaStart,
    critChance: 0,
    critDamage: 1.5,
    lifesteal: 0,
    skillPower: 1,
    dmgReduce: 0,
    ccResist: 0,
    moveSpeed: 1,
    atkBonus: 0,
    skill: { id: def.skill.id, name: def.skill.name, params: { ...def.skill.params } },
    traitBurnDps: 0,
    traitBurnDuration: 0,
    xuezhan: null,
    xinghuoTrue: 0,
    weaponId: null,
    exclusiveWeapon: false,
    weaponEffectId: null,
    shieldArmorPct: 0,
    storyBonds: [],
    bondFlags: {},
    shields: [],
    effects: [],
    burn: null,
    dots: [],
    nextAttackAt: 0,
    nextMoveAt: 0,
    alive: true,
  };
  ctx.units.push(unit);
  return unit;
}

describe('典故羁绊：数据与判定', () => {
  it('配置包含 14 组人物关系典故，立绘全部就绪', () => {
    expect(STORY_BOND_LIST.length).toBe(14);
    const ids = new Set(STORY_BOND_LIST.map((b) => b.id));
    expect(ids.size).toBe(14);
    for (const b of STORY_BOND_LIST) {
      expect(b.artStatus).toBe('ready');
      expect(b.artKey).toBeTruthy();
      expect(b.unitIds.length).toBeGreaterThanOrEqual(2);
      expect(b.desc).toBeTruthy();
      expect(b.story).toBeTruthy();
    }
    for (const required of ['bond_taoyuan', 'bond_chibi', 'bond_fuci', 'bond_lianhuan', 'bond_kurou']) {
      expect(STORY_BOND_MAP[required]).toBeTruthy();
    }
  });

  it('所需武将全部在场才激活，缺少一人不激活，同名重复只计 1 次', () => {
    const taoyuan = STORY_BOND_MAP['bond_taoyuan'];
    expect(computeActiveStoryBonds(['liubei', 'guanyu', 'zhangfei']).map((b) => b.id)).toContain('bond_taoyuan');
    expect(computeActiveStoryBonds(['liubei', 'liubei', 'guanyu', 'zhangfei']).map((b) => b.id)).toContain('bond_taoyuan');
    expect(computeActiveStoryBonds(['liubei', 'liubei', 'guanyu']).map((b) => b.id)).not.toContain('bond_taoyuan');
    expect(missingStoryBondUnits(['liubei', 'guanyu'], taoyuan)).toEqual(['zhangfei']);
    expect(storyBondUnitNames(taoyuan)).toEqual(['刘备', '关羽', '张飞']);
  });

  it('可同时激活多个典故羁绊', () => {
    const active = computeActiveStoryBonds([
      'liubei',
      'guanyu',
      'zhangfei',
      'huangzhong',
      'zhugeliang',
      'zhouyu',
      'huanggai',
    ]).map((b) => b.id);
    expect(active).toContain('bond_taoyuan');
    expect(active).toContain('bond_chibi');
    expect(active).toContain('bond_kurou');
    expect(active).toContain('bond_sangu');
    expect(active).toContain('bond_changsha');
  });
});

describe('典故羁绊：战斗效果', () => {
  it('桃园三结义：三人攻击/生命提升，首次兄弟阵亡时其余人回血并加速', () => {
    const tb = STORY_BOND_MAP['bond_taoyuan'].params as Record<string, number>;
    const ctx = bareCtx();
    const liubei = makeUnit(ctx, 'liubei');
    const guanyu = makeUnit(ctx, 'guanyu');
    const zhangfei = makeUnit(ctx, 'zhangfei');
    const team = [liubei, guanyu, zhangfei];
    applyStoryBondsOnStart(ctx, team);
    for (const u of team) {
      expect(u.storyBonds).toContain('bond_taoyuan');
      const base = UNIT_MAP[u.defId];
      expect(u.maxHp).toBeCloseTo(base.hp * (1 + tb.hpPct), 5);
      expect(u.hp).toBeCloseTo(base.hp * (1 + tb.hpPct), 5);
      expect(u.atk).toBeCloseTo(base.atk * (1 + tb.atkPct), 5);
    }
    guanyu.hp = guanyu.maxHp * 0.5;
    liubei.hp = liubei.maxHp * 0.5;
    const hpBefore = guanyu.hp;
    ctx.dealDamage(liubei, zhangfei, 999999, 'true', { skillId: 'test-kill' });
    expect(zhangfei.alive).toBe(false);
    expect(guanyu.hp).toBeGreaterThan(hpBefore + guanyu.maxHp * (tb.siblingHealPct - 0.005));
    expect(guanyu.effects.some((e) => e.skillId === 'bond_taoyuan' && e.type === 'asMod')).toBe(true);
  });

  it('桃园三结义：兄弟阵亡触发仅一次', () => {
    const ctx = bareCtx();
    const liubei = makeUnit(ctx, 'liubei');
    const guanyu = makeUnit(ctx, 'guanyu');
    const zhangfei = makeUnit(ctx, 'zhangfei');
    applyStoryBondsOnStart(ctx, [liubei, guanyu, zhangfei]);
    ctx.dealDamage(liubei, zhangfei, 999999, 'true', { skillId: 'k1' });
    const liubeiAfterFirst = liubei.effects.filter((e) => e.skillId === 'bond_taoyuan').length;
    expect(liubeiAfterFirst).toBe(1);
    ctx.dealDamage(liubei, guanyu, 999999, 'true', { skillId: 'k2' });
    expect(liubei.effects.filter((e) => e.skillId === 'bond_taoyuan').length).toBe(1);
  });

  it('火烧赤壁：周瑜/诸葛亮技能强度提升，技能命中附加灼烧', () => {
    const cb = STORY_BOND_MAP['bond_chibi'].params as Record<string, number>;
    const ctx = bareCtx();
    const zhouyu = makeUnit(ctx, 'zhouyu');
    const zhugeliang = makeUnit(ctx, 'zhugeliang');
    applyStoryBondsOnStart(ctx, [zhouyu, zhugeliang]);
    expect(zhouyu.skillPower).toBeCloseTo(1 + cb.skillPower, 5);
    expect(zhugeliang.skillPower).toBeCloseTo(1 + cb.skillPower, 5);
    const target = makeUnit(ctx, 'caoren', 1);
    ctx.dealDamage(zhouyu, target, 100, 'magic', { skillId: 'zhouyu_fire' });
    expect(target.burn).not.toBeNull();
    expect(target.burn!.dps).toBe(cb.burnDps);
    expect(target.burn!.expiresAt).toBeCloseTo(ctx.now + cb.burnDuration, 5);
  });

  it('父慈子孝：董卓获得护盾与吸血，吕布攻击提升；一方阵亡后另一方攻击提升', () => {
    const fb = STORY_BOND_MAP['bond_fuci'].params as Record<string, number>;
    const ctx = bareCtx();
    const dongzhuo = makeUnit(ctx, 'dongzhuo');
    const lvbu = makeUnit(ctx, 'lvbu');
    applyStoryBondsOnStart(ctx, [dongzhuo, lvbu]);
    expect(dongzhuo.lifesteal).toBeCloseTo(fb.lifesteal, 5);
    expect(dongzhuo.shields.some((s) => s.skillId === 'bond_fuci')).toBe(true);
    expect(dongzhuo.shields.find((s) => s.skillId === 'bond_fuci')!.amount).toBeCloseTo(
      UNIT_MAP.dongzhuo.hp * fb.shieldPct,
      5
    );
    expect(lvbu.atk).toBeCloseTo(UNIT_MAP.lvbu.atk * (1 + fb.lvbuAtkPct), 5);
    const lvbuAtkBefore = lvbu.atk;
    ctx.dealDamage(lvbu, dongzhuo, 999999, 'true', { skillId: 'test-kill' });
    expect(dongzhuo.alive).toBe(false);
    expect(lvbu.atk).toBeCloseTo(lvbuAtkBefore * (1 + fb.rageAtkPct), 5);
  });

  it('连环计：貂蝉离间眩晕与沉默延长；被控敌人受吕布/董卓伤害提高', () => {
    const lh = STORY_BOND_MAP['bond_lianhuan'].params as Record<string, number>;
    const ctx = bareCtx();
    const diaochan = makeUnit(ctx, 'diaochan');
    const lvbu = makeUnit(ctx, 'lvbu');
    const dongzhuo = makeUnit(ctx, 'dongzhuo');
    applyStoryBondsOnStart(ctx, [diaochan, lvbu, dongzhuo]);
    const p: Record<string, number> = { ...diaochan.skill.params };
    modifyStoryBondSkillParams(diaochan, 'diaochan_sow', p);
    expect(p.stunDuration).toBeCloseTo(1.86 + lh.ccBonus, 5);
    expect(p.silenceDuration).toBeCloseTo(4 + lh.ccBonus, 5);
    expect(p.vulnerableDuration).toBeCloseTo(4, 5);

    const target = makeUnit(ctx, 'caoren', 1);
    const normal = ctx.dealDamage(lvbu, target, 100, 'physical', { skillId: 'test-n' });
    ctx.applyEffect(target, 'stun', 5, { sourceUid: diaochan.uid, skillId: 'diaochan_sow' });
    const boosted = ctx.dealDamage(lvbu, target, 100, 'physical', { skillId: 'test-b' });
    expect(boosted).toBeCloseTo(normal * (1 + lh.controlledDmgBonus), 1);
  });

  it('周瑜打黄盖：周瑜技能强度/初始法力提升，黄盖受伤减免', () => {
    const ctx = bareCtx();
    const zhouyu = makeUnit(ctx, 'zhouyu');
    const huanggai = makeUnit(ctx, 'huanggai');
    applyStoryBondsOnStart(ctx, [zhouyu, huanggai]);
    const kr = STORY_BOND_MAP['bond_kurou'].params as Record<string, number>;
    expect(zhouyu.skillPower).toBeCloseTo(1 + kr.zhouyuSkillPower, 5);
    expect(zhouyu.manaStart).toBe(UNIT_MAP.zhouyu.manaStart + kr.zhouyuManaStart);
    expect(huanggai.dmgReduce).toBeCloseTo(kr.huanggaiDmgReduce, 5);
  });

  it('三顾茅庐：诸葛亮初始法力/技能强度提升，刘备仁德治疗提升', () => {
    const sg = STORY_BOND_MAP['bond_sangu'].params as Record<string, number>;
    const ctx = bareCtx();
    const liubei = makeUnit(ctx, 'liubei');
    const zhugeliang = makeUnit(ctx, 'zhugeliang');
    applyStoryBondsOnStart(ctx, [liubei, zhugeliang]);
    expect(zhugeliang.storyBonds).toContain('bond_sangu');
    expect(zhugeliang.manaStart).toBe(UNIT_MAP.zhugeliang.manaStart + sg.manaStart);
    expect(zhugeliang.skillPower).toBeCloseTo(1 + sg.skillPower, 5);
    const p: Record<string, number> = { ...liubei.skill.params };
    const before = p.heal;
    modifyStoryBondSkillParams(liubei, 'liubei_benevolence', p);
    expect(p.heal).toBeCloseTo(before * (1 + sg.healPct), 5);
  });

  it('华容道：关羽首次致命伤害免死并保留 1 点生命，第二次不再触发', () => {
    const ctx = bareCtx();
    const guanyu = makeUnit(ctx, 'guanyu');
    const caocao = makeUnit(ctx, 'caocao');
    applyStoryBondsOnStart(ctx, [guanyu, caocao]);
    const enemy = makeUnit(ctx, 'caoren', 1);
    ctx.dealDamage(enemy, guanyu, 999999, 'true', { skillId: 'test-lethal' });
    expect(guanyu.alive).toBe(true);
    expect(guanyu.hp).toBe(1);
    expect(guanyu.effects.some((e) => e.skillId === 'bond_huarong')).toBe(true);
    ctx.dealDamage(enemy, guanyu, 999999, 'true', { skillId: 'test-lethal-2' });
    expect(guanyu.alive).toBe(false);
  });

  it('其余典故：青梅煮酒、孙刘联姻、辕门射戟、战长沙、火烧连营', () => {
    const c1 = bareCtx();
    const caocao = makeUnit(c1, 'caocao');
    const liubei = makeUnit(c1, 'liubei');
    applyStoryBondsOnStart(c1, [caocao, liubei]);
    const qm = STORY_BOND_MAP['bond_qingmei'].params as Record<string, number>;
    expect(caocao.maxHp).toBeCloseTo(UNIT_MAP.caocao.hp * (1 + qm.hpPct), 5);
    expect(caocao.atk).toBeCloseTo(UNIT_MAP.caocao.atk * (1 + qm.atkPct), 5);
    expect(caocao.shields.some((s) => s.skillId === 'bond_qingmei')).toBe(true);
    expect(liubei.atk).toBeCloseTo(UNIT_MAP.liubei.atk * (1 + qm.atkPct), 5);

    const c2 = bareCtx();
    const lb2 = makeUnit(c2, 'liubei');
    const ssx = makeUnit(c2, 'sunshangxiang');
    applyStoryBondsOnStart(c2, [lb2, ssx]);
    expect(ssx.range).toBe(UNIT_MAP.sunshangxiang.range + 1);
    const ly = STORY_BOND_MAP['bond_lianyin'].params as Record<string, number>;
    expect(ssx.as).toBeCloseTo(UNIT_MAP.sunshangxiang.as * (1 + ly.asPct), 5);

    const c3 = bareCtx();
    const lvbu = makeUnit(c3, 'lvbu');
    const lb3 = makeUnit(c3, 'liubei');
    applyStoryBondsOnStart(c3, [lvbu, lb3]);
    const ym = STORY_BOND_MAP['bond_yuanmen'].params as Record<string, number>;
    expect(lvbu.critChance).toBeCloseTo(ym.lvbuCritChance, 5);
    expect(lb3.dmgReduce).toBeCloseTo(ym.liubeiDmgReduce, 5);

    const c4 = bareCtx();
    const guanyu = makeUnit(c4, 'guanyu');
    const huangzhong = makeUnit(c4, 'huangzhong');
    applyStoryBondsOnStart(c4, [guanyu, huangzhong]);
    const cs = STORY_BOND_MAP['bond_changsha'].params as Record<string, number>;
    expect(guanyu.critChance).toBeCloseTo(cs.critChance, 5);
    expect(huangzhong.critDamage).toBeCloseTo(1.5 + cs.critDamage, 5);

    const c5 = bareCtx();
    const luxun = makeUnit(c5, 'luxun');
    const lb5 = makeUnit(c5, 'liubei');
    applyStoryBondsOnStart(c5, [luxun, lb5]);
    const lx = STORY_BOND_MAP['bond_lianying'].params as Record<string, number>;
    expect(luxun.skillPower).toBeCloseTo(1 + lx.luxunSkillPower, 5);
    const p: Record<string, number> = { ...luxun.skill.params };
    const burnBefore = p.burnDps;
    modifyStoryBondSkillParams(luxun, 'luxun_chain', p);
    expect(p.burnDps).toBeCloseTo(burnBefore * (1 + lx.burnPct), 5);

    const c6 = bareCtx();
    const zl = makeUnit(c6, 'zhangliao');
    const yj = makeUnit(c6, 'yuejin');
    const zh = makeUnit(c6, 'zhanghe');
    applyStoryBondsOnStart(c6, [zl, yj, zh]);
    const wz = STORY_BOND_MAP['bond_wuzi'].params as Record<string, number>;
    expect(zl.atk).toBeCloseTo(UNIT_MAP.zhangliao.atk * (1 + wz.atkPct), 5);
    expect(yj.as).toBeCloseTo(UNIT_MAP.yuejin.as * (1 + wz.asPct), 5);
    expect(zh.storyBonds).toContain('bond_wuzi');

    const c7 = bareCtx();
    const lv7 = makeUnit(c7, 'lvbu');
    const dc7 = makeUnit(c7, 'diaochan');
    applyStoryBondsOnStart(c7, [lv7, dc7]);
    const fy = STORY_BOND_MAP['bond_fengyi'].params as Record<string, number>;
    expect(lv7.critChance).toBeCloseTo(fy.lvbuCritChance, 5);
    expect(lv7.critDamage).toBeCloseTo(1.5 + fy.lvbuCritDamage, 5);
    expect(dc7.dmgReduce).toBeCloseTo(fy.diaochanDmgReduce, 5);
    expect(dc7.manaStart).toBe(UNIT_MAP.diaochan.manaStart + fy.diaochanManaStart);
  });

  it('未满足典故条件时不会生效', () => {
    const ctx = bareCtx();
    const liubei = makeUnit(ctx, 'liubei');
    applyStoryBondsOnStart(ctx, [liubei]);
    expect(liubei.storyBonds).toEqual([]);
    expect(liubei.atk).toBeCloseTo(UNIT_MAP.liubei.atk, 5);
  });
});

describe('典故羁绊：图鉴与面板', () => {
  it('图鉴渲染全部典故立绘缩略图，并可打开详情弹窗查看大图与效果', () => {
    const html = storyBondsCodexHtml();
    for (const b of STORY_BOND_LIST) {
      expect(html).toContain(b.name);
      expect(html).toContain(b.desc);
      expect(html).toContain(b.story);
      expect(html).toContain(`data-bond-detail="${b.id}"`);
      expect(html).toContain(`bonds/${b.artKey}.png`);
      const modal = storyBondDetailModalHtml(b.id);
      expect(modal).toContain(`bonds/${b.artKey}.png`);
      expect(modal).toContain(b.name);
      expect(modal).toContain(b.desc);
      expect(modal).toContain(b.story);
      for (const id of b.unitIds) {
        expect(modal).toContain(UNIT_MAP[id].name);
      }
    }
    expect(storyBondDetailModalHtml('not-exist')).toBe('');
  });

  it('准备阶段面板只显示相关典故并标记已激活/缺少人数', () => {
    const html = storyBondsPanelHtml(['liubei', 'guanyu', 'zhangfei']);
    expect(html).toContain('桃园三结义');
    expect(html).toContain('已激活');
    expect(html).toContain('差 1 人');
    expect(html).not.toContain('data-bond="bond_fuci"');
    const single = storyBondsPanelHtml(['liubei']);
    expect(single).toContain('桃园三结义');
    expect(single).toContain('差 2 人');
    // 无关武将与任何典故均不相关时显示空提示
    const unrelated = storyBondsPanelHtml(['zhangjiao']);
    expect(unrelated).toContain('同时上阵特定武将可触发典故羁绊');
  });

  it('信息卡展示所需武将与未激活提示', () => {
    const html = storyBondTooltipHtml('bond_taoyuan', ['liubei']);
    expect(html).toContain('桃园三结义');
    expect(html).toContain('未激活');
    const activeHtml = storyBondTooltipHtml('bond_taoyuan', ['liubei', 'guanyu', 'zhangfei']);
    expect(activeHtml).toContain('已激活');
  });
});
