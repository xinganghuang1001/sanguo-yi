import { describe, it, expect } from 'vitest';
import { simulateBattle } from '../../src/core/combat';
import { BattleFxManager, MAX_ACTIVE_BATTLE_FX } from '../../src/render/battleFx';
import {
  ATTACK_HIT_DELAY,
  selectAttackStartFx,
  selectNormalHitFx,
  selectSkillCastFx,
  selectSkillHitFx,
} from '../../src/render/battleFxRules';

describe('战斗特效选择规则', () => {
  it('普攻起手按职业与角色映射', () => {
    expect(ATTACK_HIT_DELAY).toBe(0.11);
    const slash = selectAttackStartFx({ defId: 'guanyu', cls: 'vanguard', faction: 'shu' });
    expect(slash.effect).toBe('slash');
    expect(slash.palette?.length).toBeGreaterThan(0);

    expect(selectAttackStartFx({ defId: 'zhangfei', cls: 'vanguard', faction: 'shu' }).effect).toBe('thrust');
    expect(selectAttackStartFx({ defId: 'zhangliao', cls: 'vanguard', faction: 'wei' }).effect).toBe('thrust');
    expect(selectAttackStartFx({ defId: 'lvbu', cls: 'vanguard', faction: 'qun' }).effect).toBe('thrust');
    expect(selectAttackStartFx({ defId: 'huanggai', cls: 'vanguard', faction: 'wu' }).effect).toBe('whip');

    const arrow = selectAttackStartFx({ defId: 'huangzhong', cls: 'archer', faction: 'shu' });
    expect(arrow).toMatchObject({ effect: 'arrow', projectile: true, ttl: ATTACK_HIT_DELAY });

    const weiMagic = selectAttackStartFx({ defId: 'caocao', cls: 'strategist', faction: 'wei' });
    const wuMagic = selectAttackStartFx({ defId: 'zhouyu', cls: 'strategist', faction: 'wu' });
    expect(weiMagic).toMatchObject({ effect: 'fireball', projectile: true, ttl: ATTACK_HIT_DELAY });
    expect(weiMagic.palette).toBeDefined();
    expect(weiMagic.palette).not.toEqual(wuMagic.palette);
  });

  it('普攻命中：暴击覆盖普通命中', () => {
    const normal = selectNormalHitFx(false);
    const crit = selectNormalHitFx(true);
    expect(normal.effect).toBe('hitSpark');
    expect(crit.effect).toBe('critHit');
    expect(crit.priority).toBeGreaterThan(normal.priority);
  });

  it('关键技能映射到少量专属特效', () => {
    expect(selectSkillHitFx('zhangjiao_thunder')?.effect).toBe('zapHit');
    expect(selectSkillHitFx('huangzhong_shot')).toMatchObject({ effect: 'critHit', oncePerCast: true });
    expect(selectSkillHitFx('guanyu_blade')).toMatchObject({ effect: 'heavyCleave', anchor: 'self', oncePerCast: true });
    expect(selectSkillHitFx('lvbu_unrivaled')).toMatchObject({ effect: 'heavyCleave', anchor: 'self', oncePerCast: true });
    expect(selectSkillHitFx('zhouyu_fire')).toMatchObject({ effect: 'fireRing', layer: 'back', anchor: 'target', oncePerCast: true });
    expect(selectSkillHitFx('luxun_chain')).toMatchObject({ effect: 'fireRing', layer: 'back', anchor: 'target', oncePerCast: true });
    expect(selectSkillHitFx('ganning_sail')).toBeNull();
    expect(selectSkillCastFx('huanggai_sacrifice')).toMatchObject({ effect: 'fireRing', anchor: 'self' });
    expect(selectSkillCastFx('zhangjiao_thunder')).toBeNull();
  });
});

describe('战斗事件与特效生命周期', () => {
  it('普通攻击伤害标记 attack，技能伤害不标记', () => {
    const res = simulateBattle(
      {
        units: [
          { defId: 'ganning', star: 1, row: 1, col: 3 },
          { defId: 'caoren', star: 1, row: 0, col: 3 },
        ],
      },
      { units: [{ defId: 'dongzhuo', star: 2, row: 1, col: 3 }] },
      'fx-event-flag'
    );
    const attackEvents = res.events.filter((e) => e.type === 'attack');
    expect(attackEvents.length).toBeGreaterThan(0);
    expect(res.events.some((e) => e.type === 'damage' && e.attack === true)).toBe(true);
    const skillDamage = res.events.filter((e) => e.type === 'damage' && e.skillId === 'ganning_sail');
    expect(skillDamage.length).toBeGreaterThan(0);
    for (const e of skillDamage) expect(e.attack).toBeUndefined();
  });

  it('特效管理器限制并发并在到期后自动清理', () => {
    const mgr = new BattleFxManager();
    const req = selectNormalHitFx(false);
    for (let i = 0; i < MAX_ACTIVE_BATTLE_FX + 12; i++) {
      mgr.spawn(req, { x: 100 + i, y: 100 });
    }
    expect(mgr.activeCount).toBe(MAX_ACTIVE_BATTLE_FX);
    expect(mgr.hasActive).toBe(true);
    mgr.update(0.6);
    expect(mgr.activeCount).toBe(0);

    mgr.spawn(req, { x: 100, y: 100 });
    expect(mgr.activeCount).toBe(1);
    mgr.clear();
    expect(mgr.activeCount).toBe(0);
  });
});
