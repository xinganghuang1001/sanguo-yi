import { effectiveAtk } from './effects';
import type { BattleContext, DamageOpts } from './combat';
import type { CombatUnit } from './types';

export type SkillHandler = (ctx: BattleContext, caster: CombatUnit, p: Record<string, number>) => void;

const DIRS8: [number, number][] = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
];

function byUid(a: CombatUnit, b: CombatUnit): number {
  return a.uid - b.uid;
}

export const SKILL_HANDLERS: Record<string, SkillHandler> = {
  // 曹仁·据守：护盾 + 护盾期间受普攻反击
  caoren_guard(ctx, caster, p) {
    ctx.addShield(caster, caster, p.shield, p.duration, {
      thorns: p.thorns,
      skillId: 'caoren_guard',
    });
  },

  // 乐进·先登：3 箭 55% 攻击力物理；自身攻速 +25% 4s
  yuejin_vanguard(ctx, caster, p) {
    let target = ctx.nearestEnemy(caster);
    for (let i = 0; i < p.arrows; i++) {
      if (!target || !target.alive) target = ctx.nearestEnemy(caster);
      if (!target) break;
      const dmg = effectiveAtk(caster, ctx.now) * p.ratio;
      ctx.dealDamage(caster, target, dmg, 'physical', {
        skillId: 'yuejin_vanguard',
      } satisfies DamageOpts);
    }
    ctx.applyEffect(caster, 'asMod', p.duration, {
      percent: p.asBonus,
      sourceUid: caster.uid,
      skillId: 'yuejin_vanguard',
    });
  },

  // 张郃·巧变：目标 + 身后 1 格；130 物理 + 破甲 25% 4s
  zhanghe_adapt(ctx, caster, p) {
    const target = ctx.nearestEnemy(caster);
    if (!target) return;
    const hit = (t: CombatUnit) => {
      if (!t.alive) return;
      ctx.dealDamage(caster, t, p.damage, 'physical', { skillId: 'zhanghe_adapt' });
      if (t.alive) {
        ctx.applyEffect(t, 'sunder', p.duration, {
          percent: p.sunder,
          sourceUid: caster.uid,
          skillId: 'zhanghe_adapt',
        });
      }
    };
    hit(target);
    const dr = Math.sign(target.r - caster.r);
    const dc = Math.sign(target.c - caster.c);
    if (dr !== 0 || dc !== 0) {
      const br = target.r + dr * p.behind;
      const bc = target.c + dc * p.behind;
      if (ctx.inBounds(br, bc)) {
        const behind = ctx.aliveAt(br, bc);
        if (behind && behind.team !== caster.team) hit(behind);
      }
    }
  },

  // 张辽·威震逍遥津：瞬移到最低血敌人相邻空格，280 物理，低血 +60%，350 护盾 4s
  zhangliao_raid(ctx, caster, p) {
    const enemies = ctx.enemiesOf(caster);
    if (!enemies.length) return;
    let target = enemies[0];
    for (const e of enemies) {
      if (e.hp < target.hp || (e.hp === target.hp && e.uid < target.uid)) target = e;
    }
    const candidates: { r: number; c: number; d: number }[] = [];
    for (const [dr, dc] of DIRS8) {
      const r = target.r + dr;
      const c = target.c + dc;
      if (ctx.inBounds(r, c) && !ctx.isOccupied(r, c)) {
        candidates.push({ r, c, d: ctx.dist({ r, c }, caster) });
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => a.d - b.d || a.r - b.r || a.c - b.c);
      ctx.moveUnitTo(caster, candidates[0].r, candidates[0].c);
    }
    let dmg = p.damage;
    if (target.hp / target.maxHp < p.executeThreshold) dmg *= 1 + p.executeBonus;
    ctx.dealDamage(caster, target, dmg, 'physical', { skillId: 'zhangliao_raid' });
    ctx.addShield(caster, caster, p.shield, p.duration, { skillId: 'zhangliao_raid' });
  },

  // 曹操·宁我负人：全体 220 法术；8s 领域（敌攻 -15%，己方其他增伤 +15%）
  caocao_domain(ctx, caster, p) {
    const enemies = ctx.enemiesOf(caster);
    for (const e of [...enemies]) {
      ctx.dealDamage(caster, e, p.damage, 'magic', { skillId: 'caocao_domain' });
    }
    for (const e of ctx.enemiesOf(caster)) {
      ctx.applyEffect(e, 'atkMod', p.duration, {
        percent: -p.enemyAtkDown,
        sourceUid: caster.uid,
        skillId: 'caocao_domain',
      });
    }
    for (const a of ctx.alliesOf(caster, false)) {
      ctx.applyEffect(a, 'dmgUp', p.duration, {
        percent: p.allyDmgUp,
        sourceUid: caster.uid,
        skillId: 'caocao_domain',
      });
    }
  },

  // 张飞·当阳桥：2 格内 70 法术 + 嘲讽 1.5s；自身 140 护盾 3s
  zhangfei_bridge(ctx, caster, p) {
    const victims = ctx.enemiesInRadiusOf(caster, p.radius);
    for (const v of [...victims]) {
      if (!v.alive) continue;
      ctx.dealDamage(caster, v, p.damage, 'magic', { skillId: 'zhangfei_bridge' });
    }
    for (const v of victims) {
      if (v.alive) {
        ctx.applyEffect(v, 'taunt', p.tauntDuration, {
          sourceUid: caster.uid,
          skillId: 'zhangfei_bridge',
        });
      }
    }
    ctx.addShield(caster, caster, p.shield, p.shieldDuration, { skillId: 'zhangfei_bridge' });
  },

  // 刘备·仁德：治疗生命百分比最低的 2 名友军 130 + 攻击力 +15% 4s
  liubei_benevolence(ctx, caster, p) {
    const allies = ctx
      .alliesOf(caster, true)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.uid - b.uid);
    const targets = allies.slice(0, p.targets);
    for (const t of targets) {
      ctx.heal(caster, t, p.heal, { skillId: 'liubei_benevolence', text: '仁德' });
      ctx.applyEffect(t, 'atkMod', p.duration, {
        percent: p.atkBonus,
        sourceUid: caster.uid,
        skillId: 'liubei_benevolence',
      });
    }
  },

  // 黄忠·百步穿杨：距离最远敌人 320 物理，必定暴击 175%
  huangzhong_shot(ctx, caster, p) {
    const enemies = ctx.enemiesOf(caster);
    if (!enemies.length) return;
    let target = enemies[0];
    let bestDist = ctx.dist(caster, target);
    for (const e of enemies) {
      const d = ctx.dist(caster, e);
      if (d > bestDist || (d === bestDist && e.uid < target.uid)) {
        target = e;
        bestDist = d;
      }
    }
    ctx.dealDamage(caster, target, p.damage, 'physical', {
      skillId: 'huangzhong_shot',
      crit: 'forced',
      critMult: p.critMultiplier,
    });
  },

  // 关羽·青龙偃月：1 格内 240 物理（<35% 血 +50%）；每命中 1 名 +80 护盾 2s（上限 320）
  guanyu_blade(ctx, caster, p) {
    const victims = ctx.enemiesInRadiusOf(caster, 1);
    let hits = 0;
    for (const v of [...victims]) {
      if (!v.alive) continue;
      let dmg = p.damage;
      if (v.hp / v.maxHp < p.executeThreshold) dmg *= 1 + p.executeBonus;
      ctx.dealDamage(caster, v, dmg, 'physical', { skillId: 'guanyu_blade' });
      hits++;
    }
    if (hits > 0) {
      const total = Math.min(p.maxShield, p.shieldPerHit * caster.skillPower * hits);
      ctx.addShield(caster, caster, total, p.duration, {
        skillId: 'guanyu_blade',
        multiplySkillPower: false,
      });
    }
  },

  // 诸葛亮·借东风：敌方全体 300 法术 + 攻速 -30% 4s；己方全体回复 150
  zhugeliang_wind(ctx, caster, p) {
    const enemies = ctx.enemiesOf(caster);
    for (const e of [...enemies]) {
      if (!e.alive) continue;
      ctx.dealDamage(caster, e, p.damage, 'magic', { skillId: 'zhugeliang_wind' });
    }
    for (const e of ctx.enemiesOf(caster)) {
      ctx.applyEffect(e, 'slow', p.duration, {
        percent: p.asSlow,
        sourceUid: caster.uid,
        skillId: 'zhugeliang_wind',
      });
    }
    for (const a of ctx.alliesOf(caster, true)) {
      ctx.heal(caster, a, p.heal, { skillId: 'zhugeliang_wind', text: '借东风' });
    }
  },

  // 甘宁·锦帆：对目标连射 2 次 70% 攻击力物理，每次命中护甲 -15% 3s
  ganning_sail(ctx, caster, p) {
    let target = ctx.nearestEnemy(caster);
    for (let i = 0; i < p.hits; i++) {
      if (!target || !target.alive) target = ctx.nearestEnemy(caster);
      if (!target) break;
      const dmg = effectiveAtk(caster, ctx.now) * p.ratio;
      ctx.dealDamage(caster, target, dmg, 'physical', { skillId: 'ganning_sail' });
      if (target.alive) {
        ctx.applyEffect(target, 'sunder', p.duration, {
          percent: p.sunder,
          sourceUid: caster.uid,
          skillId: 'ganning_sail',
        });
      }
    }
  },

  // 孙尚香·枭姬：3 支箭（主目标 1 支，其余优先相邻，不足继续打主目标），每支 110 物理
  sunshangxiang_bow(ctx, caster, p) {
    const main = ctx.nearestEnemy(caster);
    if (!main) return;
    const neighbors = ctx
      .enemiesOf(caster)
      .filter((e) => e.uid !== main.uid && ctx.dist(e, main) <= 1)
      .sort((a, b) => ctx.dist(a, main) - ctx.dist(b, main) || byUid(a, b));
    const plan: (CombatUnit | null)[] = [main];
    for (const n of neighbors) {
      if (plan.length < p.arrows) plan.push(n);
    }
    while (plan.length < p.arrows) plan.push(null);
    for (const planned of plan) {
      let target = planned && planned.alive ? planned : null;
      if (!target && main.alive) target = main;
      if (!target) target = ctx.nearestEnemy(caster);
      if (!target) break;
      ctx.dealDamage(caster, target, p.damage, 'physical', { skillId: 'sunshangxiang_bow' });
    }
  },

  // 黄盖·苦肉：消耗自身当前生命 15%（至少留 1），1 格内 260 法术 + 眩晕 1s
  huanggai_sacrifice(ctx, caster, p) {
    const cost = Math.min(Math.max(0, caster.hp - 1), caster.hp * p.hpCost);
    if (cost > 0.01) ctx.selfDamage(caster, cost, '苦肉', 'huanggai_sacrifice');
    const victims = ctx.enemiesInRadiusOf(caster, 1);
    for (const v of [...victims]) {
      if (!v.alive) continue;
      ctx.dealDamage(caster, v, p.damage, 'magic', { skillId: 'huanggai_sacrifice' });
    }
    for (const v of victims) {
      if (v.alive) {
        ctx.applyEffect(v, 'stun', p.stunDuration, {
          sourceUid: caster.uid,
          skillId: 'huanggai_sacrifice',
        });
      }
    }
  },

  // 周瑜·火烧赤壁：3x3 覆盖敌人最多区域，180 法术 + 4s 每秒 90 法术
  zhouyu_fire(ctx, caster, p) {
    const half = Math.floor((p.size - 1) / 2);
    let bestR = 0;
    let bestC = 0;
    let bestCount = -1;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 8; c++) {
        const count = ctx.enemiesInRectAround(caster.team, r, c, half).length;
        if (count > bestCount) {
          bestCount = count;
          bestR = r;
          bestC = c;
        }
      }
    }
    const victims = ctx.enemiesInRectAround(caster.team, bestR, bestC, half);
    const ticks = Math.max(1, Math.round(p.duration));
    const dotValue = p.dotDamage * caster.skillPower;
    for (const v of [...victims]) {
      if (!v.alive) continue;
      ctx.dealDamage(caster, v, p.damage, 'magic', { skillId: 'zhouyu_fire' });
      if (v.alive) {
        ctx.addDot(v, dotValue, ticks, 1.0, caster.uid, 'zhouyu_fire');
      }
    }
  },

  // 陆逊·火烧连营：目标及 1 格内 260 法术 + 5s 灼烧 80/s 真伤（死亡传播最近 2 名敌人）
  luxun_chain(ctx, caster, p) {
    const main = ctx.nearestEnemy(caster);
    if (!main) return;
    const victims = ctx
      .enemiesOf(caster)
      .filter((e) => ctx.dist(e, main) <= 1)
      .sort(byUid);
    for (const v of [...victims]) {
      if (!v.alive) continue;
      ctx.dealDamage(caster, v, p.damage, 'magic', { skillId: 'luxun_chain' });
      if (v.alive) {
        ctx.applyBurn(v, p.burnDps, p.duration, caster.uid, true, p.spreadCount);
      }
    }
  },

  // 公孙瓒·白马义从：目标及相邻 1 名敌人各 100 物理；自身攻速 +20% 4s
  gongsunzan_cavalry(ctx, caster, p) {
    const main = ctx.nearestEnemy(caster);
    if (!main) return;
    ctx.dealDamage(caster, main, p.damage, 'physical', { skillId: 'gongsunzan_cavalry' });
    const extra = ctx
      .enemiesOf(caster)
      .filter((e) => e.uid !== main.uid && ctx.dist(e, main) <= 1)
      .sort((a, b) => ctx.dist(a, main) - ctx.dist(b, main) || byUid(a, b))
      .slice(0, p.extraTargets);
    for (const t of extra) {
      ctx.dealDamage(caster, t, p.damage, 'physical', { skillId: 'gongsunzan_cavalry' });
    }
    ctx.applyEffect(caster, 'asMod', p.duration, {
      percent: p.asBonus,
      sourceUid: caster.uid,
      skillId: 'gongsunzan_cavalry',
    });
  },

  // 董卓·暴虐：250 护盾 4s；护盾期间受到伤害的 30% 转化为生命
  dongzhuo_tyranny(ctx, caster, p) {
    ctx.addShield(caster, caster, p.shield, p.duration, {
      leech: p.leechRatio,
      skillId: 'dongzhuo_tyranny',
    });
  },

  // 貂蝉·离间：眩晕 1.5s，易伤 +25% 4s，沉默 4s
  diaochan_sow(ctx, caster, p) {
    const target = ctx.nearestEnemy(caster);
    if (!target) return;
    ctx.applyEffect(target, 'stun', p.stunDuration, {
      sourceUid: caster.uid,
      skillId: 'diaochan_sow',
    });
    ctx.applyEffect(target, 'vulnerable', p.vulnerableDuration ?? p.silenceDuration, {
      percent: p.vulnerable,
      sourceUid: caster.uid,
      skillId: 'diaochan_sow',
    });
    ctx.applyEffect(target, 'silence', p.silenceDuration, {
      sourceUid: caster.uid,
      skillId: 'diaochan_sow',
    });
  },

  // 张角·黄天当立：随机 3 名敌人各 180 法术；每命中回复自身 60 并使其攻击力 -15% 3s
  zhangjiao_thunder(ctx, caster, p) {
    const enemies = ctx.enemiesOf(caster);
    if (!enemies.length) return;
    const targets = ctx.rng.shuffle(enemies).slice(0, p.targets);
    for (const t of targets) {
      ctx.dealDamage(caster, t, p.damage, 'magic', { skillId: 'zhangjiao_thunder' });
      ctx.heal(caster, caster, p.healPerHit, { skillId: 'zhangjiao_thunder', text: '黄天当立' });
      if (t.alive) {
        ctx.applyEffect(t, 'atkMod', p.debuffDuration, {
          percent: -p.atkDebuff,
          sourceUid: caster.uid,
          skillId: 'zhangjiao_thunder',
        });
      }
    }
  },

  // 吕布·无双：1 格内 220 物理，减伤 40% 2s；击杀则对最近敌人再次释放（最多 5 次）
  lvbu_unrivaled(ctx, caster, p) {
    ctx.applyEffect(caster, 'dmgReduce', p.duration, {
      percent: p.dmgReduce,
      sourceUid: caster.uid,
      skillId: 'lvbu_unrivaled',
    });
    let releases = 0;
    let center: CombatUnit | null = caster; // 首次以自身为中心
    while (releases < p.maxChain) {
      let victims: CombatUnit[];
      if (center === caster) {
        victims = ctx.enemiesInRadiusOf(caster, 1);
      } else {
        if (!center || !center.alive) center = ctx.nearestEnemy(caster);
        if (!center) break;
        const c = center;
        victims = ctx.enemiesOf(caster).filter((e) => ctx.dist(e, c) <= 1);
      }
      if (!victims.length) break;
      releases++;
      const before = victims.map((v) => v.uid);
      for (const v of victims) {
        if (v.alive) ctx.dealDamage(caster, v, p.damage, 'physical', { skillId: 'lvbu_unrivaled' });
      }
      const killed = before.some((uid) => {
        const u = ctx.unitByUid(uid);
        return !!u && !u.alive;
      });
      if (!killed) break;
      const next = ctx.nearestEnemy(caster);
      if (!next) break;
      center = next;
    }
  },
};

export function getSkillHandler(id: string): SkillHandler | undefined {
  return SKILL_HANDLERS[id];
}
