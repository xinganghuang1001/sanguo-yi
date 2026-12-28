import { AUGMENT_MAP, BATTLE_COLS, BATTLE_ROWS, STAR_MULT, TRAIT_MAP, UNIT_MAP } from './content';
import { applyAugmentStatic, getAugmentStartBonus } from './augments';
import { applyWeaponBaseStats, getWeaponById } from './equipment';
import {
  modifyWeaponDamage,
  modifyWeaponShield,
  modifyWeaponSkillParams,
  onWeaponCombatStart,
  onWeaponKill,
  onWeaponSkillCastEnd,
  onWeaponSkillHit,
} from './weaponEffects';
import {
  EPS,
  applyEffect as addEffectRaw,
  effectiveArmor,
  effectiveAs,
  effectiveAtk,
  effectiveCritChance,
  effectiveCritDamage,
  effectiveDmgReduce,
  effectiveDmgUp,
  effectiveMr,
  effectiveVulnerable,
  getLatestEffect,
  getLeechRatio,
  getThorns,
  hasEffect,
  isExpired,
  pruneUnit,
  totalShield,
} from './effects';
import { Rng } from './rng';
import { SKILL_HANDLERS } from './skills';
import {
  applyStoryBondsOnStart,
  modifyStoryBondSkillParams,
  onStoryBondDeath,
  onStoryBondSkillHit,
  storyBondDamageMult,
  tryStoryBondSurvive,
} from './storyBonds';
import { computeTraits, tierFor } from './traits';
import type {
  BattleEvent,
  BattleResult,
  CombatTeamInput,
  CombatUnit,
  DmgType,
  EffectType,
  UnitSnapshot,
  WeaponCastInfo,
} from './types';
export interface DamageOpts {
  isAttack?: boolean;
  canCrit?: boolean;
  crit?: 'forced';
  critMult?: number;
  skillId?: string;
  skillPower?: number;
  hit?: boolean;
  noMana?: boolean;
  noLifesteal?: boolean;
  burn?: boolean;
  dot?: boolean;
  extra?: boolean;
}

const MAX_TICKS = 250;
const TICK_SECONDS = 0.1;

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

export class BattleContext {
  now = 0;
  tick = 0;
  readonly rng: Rng;
  readonly units: CombatUnit[] = [];
  readonly events: BattleEvent[] = [];
  /** 当前正在施放的技能上下文（同步执行，仅用于武器专属效果按命中分派） */
  activeCast: WeaponCastInfo | null = null;
  private nextUid = 1;

  constructor(teamA: CombatTeamInput, teamB: CombatTeamInput, seed: string | number) {
    this.rng = new Rng(`battle:${seed}`);
    this.buildTeam(teamA, 0);
    this.buildTeam(teamB, 1);
    this.initTeams(teamA);
  }

  private buildTeam(input: CombatTeamInput, team: 0 | 1): void {
    const sorted = [...input.units].sort(
      (a, b) => a.row - b.row || a.col - b.col || (a.defId < b.defId ? -1 : a.defId > b.defId ? 1 : 0)
    );
    for (const item of sorted) {
      const def = UNIT_MAP[item.defId];
      if (!def) continue;
      const star = Math.max(1, Math.min(3, Math.round(item.star)));
      const mult = STAR_MULT[star] ?? 1;
      const row = Math.max(0, Math.min(BATTLE_ROWS - 1, item.row));
      const rawCol = Math.max(0, Math.min(BATTLE_COLS - 1, item.col));
      const col = team === 0 ? rawCol : 7 - rawCol;
      const params: Record<string, number> = {};
      for (const [key, val] of Object.entries(def.skill.params)) {
        params[key] = def.skill.fixed.includes(key) ? val : val * mult;
      }
      const unit: CombatUnit = {
        uid: this.nextUid++,
        defId: def.id,
        name: def.name,
        star,
        team,
        cls: def.class,
        faction: def.faction,
        r: row,
        c: col,
        maxHp: def.hp * mult,
        hp: def.hp * mult,
        atk: def.atk * mult,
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
        skill: { id: def.skill.id, name: def.skill.name, params },
        traitBurnDps: 0,
        traitBurnDuration: 0,
        xuezhan: null,
        xinghuoTrue: 0,
        weaponId: item.weaponId ?? null,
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
      this.units.push(unit);
    }
  }

  private initTeams(teamA: CombatTeamInput): void {
    // 天选之人：己方所有羁绊的判定人数 +1
    const traitBoost = (teamA.augments ?? []).includes('tianxuan') ? 1 : 0;
    // 2. 羁绊：只作用于拥有该羁绊的单位
    for (const team of [0, 1] as const) {
      const teamUnits = this.units.filter((u) => u.team === team);
      const traits = computeTraits(teamUnits.map((u) => u.defId));
      const boost = team === 0 ? traitBoost : 0;
      if (boost > 0) {
        for (const t of traits) {
          const def = TRAIT_MAP[t.id];
          if (def && t.count > 0) t.tier = tierFor(def, t.count + boost);
        }
      }
      for (const u of teamUnits) {
        const factionTrait = traits.find((t) => t.id === u.faction);
        if (factionTrait && factionTrait.tier >= 0) {
          const def = TRAIT_MAP[u.faction];
          const p = def.params[factionTrait.tier];
          if (u.faction === 'wei') {
            u.shields.push({ amount: p.shield, expiresAt: Infinity, skillId: 'trait_wei' });
          } else if (u.faction === 'shu') {
            u.lifesteal += p.lifesteal;
          } else if (u.faction === 'wu') {
            u.traitBurnDps = p.burnDps;
            u.traitBurnDuration = p.burnDuration;
          } else if (u.faction === 'qun') {
            u.critChance += p.critChance;
            u.critDamage += p.critDamage;
          }
        }
        const classTrait = traits.find((t) => t.id === u.cls);
        if (classTrait && classTrait.tier >= 0) {
          const def = TRAIT_MAP[u.cls];
          const p = def.params[classTrait.tier];
          if (u.cls === 'vanguard') {
            const delta = u.maxHp * p.hpPct;
            u.maxHp += delta;
            u.hp += delta;
            u.armor += p.armor;
          } else if (u.cls === 'strategist') {
            u.manaStart += p.manaStart;
            u.skillPower += p.skillPower;
          } else if (u.cls === 'archer') {
            u.as *= 1 + p.asPct;
          }
        }
      }
    }

    // 3. 强化（玩家方 team 0）
    for (const augId of teamA.augments ?? []) {
      const def = AUGMENT_MAP[augId];
      if (!def) continue;
      if (def.hook === 'static') {
        for (const u of this.units) {
          if (u.team === 0) applyAugmentStatic(u, augId);
        }
      } else if (def.hook === 'combatStart') {
        const bonus = getAugmentStartBonus(augId);
        for (const u of this.units) {
          if (u.team !== 0) continue;
          if (bonus.shield > 0) {
            u.shields.push({ amount: bonus.shield, expiresAt: Infinity, skillId: `aug_${augId}` });
          }
          if (bonus.manaStart > 0) u.manaStart += bonus.manaStart;
        }
      }
    }

    // 3.5 事件增益（战鼓等，仅玩家方）
    if (teamA.bonuses) {
      const atkPct = teamA.bonuses.atkPct ?? 0;
      const asPct = teamA.bonuses.asPct ?? 0;
      if (atkPct || asPct) {
        for (const u of this.units) {
          if (u.team !== 0) continue;
          if (atkPct) u.atk *= 1 + atkPct;
          if (asPct) u.as *= 1 + asPct;
        }
      }
    }

    // 3.7 武器：基础属性对所有装备者生效；专属效果仅在专属角色装备时注册
    for (const u of this.units) {
      const weapon = u.weaponId ? getWeaponById(u.weaponId) : null;
      if (!weapon) {
        u.weaponId = null;
        continue;
      }
      applyWeaponBaseStats(u, weapon);
      u.exclusiveWeapon = weapon.exclusiveUnitId === u.defId;
      u.weaponEffectId = u.exclusiveWeapon ? weapon.exclusiveEffect.id : null;
      if (u.exclusiveWeapon) onWeaponCombatStart(this, u);
    }

    // 3.8 典故羁绊（人物关系）：按队伍独立判定并应用开局效果
    for (const team of [0, 1] as const) {
      applyStoryBondsOnStart(
        this,
        this.units.filter((u) => u.team === team)
      );
    }

    // 4. 初始法力（封顶 manaMax）
    for (const u of this.units) {
      u.mana = Math.max(0, Math.min(u.maxMana, u.manaStart));
    }
  }

  // ---------- 查询辅助 ----------

  unitByUid(uid: number | undefined): CombatUnit | undefined {
    if (uid === undefined) return undefined;
    return this.units.find((u) => u.uid === uid);
  }

  aliveUnits(team: 0 | 1): CombatUnit[] {
    return this.units.filter((u) => u.alive && u.team === team);
  }

  enemiesOf(unit: CombatUnit): CombatUnit[] {
    return this.units.filter((u) => u.alive && u.team !== unit.team);
  }

  alliesOf(unit: CombatUnit, includeSelf = true): CombatUnit[] {
    return this.units.filter(
      (u) => u.alive && u.team === unit.team && (includeSelf || u.uid !== unit.uid)
    );
  }

  dist(a: { r: number; c: number }, b: { r: number; c: number }): number {
    return Math.max(Math.abs(a.r - b.r), Math.abs(a.c - b.c));
  }

  inBounds(r: number, c: number): boolean {
    return r >= 0 && r < BATTLE_ROWS && c >= 0 && c < BATTLE_COLS;
  }

  isOccupied(r: number, c: number, excludeUid?: number): boolean {
    return this.units.some((u) => u.alive && u.uid !== excludeUid && u.r === r && u.c === c);
  }

  aliveAt(r: number, c: number): CombatUnit | null {
    return this.units.find((u) => u.alive && u.r === r && u.c === c) ?? null;
  }

  nearestEnemy(from: { r: number; c: number; team: 0 | 1 }): CombatUnit | null {
    let best: CombatUnit | null = null;
    let bestD = Infinity;
    for (const u of this.units) {
      if (!u.alive || u.team === from.team) continue;
      const d = this.dist(from, u);
      if (d < bestD || (d === bestD && best !== null && u.uid < best.uid)) {
        best = u;
        bestD = d;
      }
    }
    return best;
  }

  enemiesInRadiusOf(unit: CombatUnit, radius: number): CombatUnit[] {
    return this.units.filter(
      (u) => u.alive && u.team !== unit.team && this.dist(u, unit) <= radius
    );
  }

  enemiesInRectAround(team: 0 | 1, r: number, c: number, half: number): CombatUnit[] {
    return this.units.filter(
      (u) =>
        u.alive &&
        u.team !== team &&
        Math.abs(u.r - r) <= half &&
        Math.abs(u.c - c) <= half
    );
  }

  // ---------- 战斗操作 ----------

  emit(e: Omit<BattleEvent, 't'> & { t?: number }): void {
    this.events.push({
      ...e,
      t: e.t !== undefined ? e.t : Math.round(this.now * 10) / 10,
    });
  }

  applyEffect(
    target: CombatUnit,
    type: EffectType,
    duration: number,
    data: { percent?: number; chance?: number; damage?: number; sourceUid?: number; skillId?: string } = {}
  ): void {
    if (!target.alive) return;
    addEffectRaw(target, type, duration, this.now, data);
    this.emit({
      type: 'effect',
      dstUid: target.uid,
      srcUid: data.sourceUid,
      skillId: data.skillId,
      text: type,
      value: data.percent !== undefined ? Math.round(data.percent * 100) : undefined,
    });
  }

  heal(
    src: CombatUnit | null,
    dst: CombatUnit,
    base: number,
    opts: { skillId?: string; text?: string; multiplySkillPower?: boolean } = {}
  ): number {
    if (!dst.alive) return 0;
    let amount = base;
    if (opts.multiplySkillPower !== false) {
      amount *= src && src.alive ? src.skillPower : 1;
    }
    return this.healRaw(src, dst, amount, opts.text, opts.skillId);
  }

  healRaw(src: CombatUnit | null, dst: CombatUnit, amount: number, text?: string, skillId?: string): number {
    if (!dst.alive || amount <= 0) return 0;
    const actual = Math.min(amount, dst.maxHp - dst.hp);
    if (actual <= 0) return 0;
    dst.hp += actual;
    if (actual >= 1) {
      this.emit({
        type: 'heal',
        srcUid: src?.uid,
        dstUid: dst.uid,
        value: Math.round(actual),
        text,
        skillId,
        hpAfter: dst.hp,
        shieldAfter: totalShield(dst),
        manaAfter: dst.mana,
      });
    }
    return actual;
  }

  addShield(
    src: CombatUnit | null,
    dst: CombatUnit,
    base: number,
    duration: number,
    opts: { leech?: number; thorns?: number; skillId?: string; multiplySkillPower?: boolean } = {}
  ): void {
    if (!dst.alive || base <= 0) return;
    const sp = opts.multiplySkillPower === false || !src ? 1 : src.skillPower;
    const adjustedBase = modifyWeaponShield(this, dst, base, opts.skillId);
    const amount = adjustedBase * sp;
    const expiresAt = duration === Infinity ? Infinity : this.now + duration;
    dst.shields.push({
      amount,
      expiresAt,
      leech: opts.leech,
      thorns: opts.thorns !== undefined ? opts.thorns * sp : undefined,
      skillId: opts.skillId,
    });
    this.emit({
      type: 'shield',
      srcUid: src?.uid,
      dstUid: dst.uid,
      value: Math.round(amount),
      skillId: opts.skillId,
      shieldAfter: totalShield(dst),
      hpAfter: dst.hp,
      manaAfter: dst.mana,
    });
  }

  applyBurn(
    dst: CombatUnit,
    dps: number,
    duration: number,
    sourceUid: number,
    spread: boolean,
    spreadCount: number
  ): void {
    if (!dst.alive) return;
    const expiresAt = this.now + duration;
    if (!dst.burn) {
      dst.burn = { dps, expiresAt, sourceUid, spread, spreadCount };
    } else {
      const prevDps = dst.burn.dps;
      dst.burn.dps = Math.max(prevDps, dps);
      dst.burn.expiresAt = Math.max(dst.burn.expiresAt, expiresAt);
      if (dps >= prevDps) dst.burn.sourceUid = sourceUid;
      if (spread) {
        dst.burn.spread = true;
        dst.burn.spreadCount = Math.max(dst.burn.spreadCount, spreadCount);
      }
    }
    this.emit({
      type: 'effect',
      dstUid: dst.uid,
      srcUid: sourceUid,
      text: 'burn',
      value: Math.round(dps),
    });
  }

  addDot(
    dst: CombatUnit,
    value: number,
    ticks: number,
    interval: number,
    srcUid: number,
    skillId: string
  ): void {
    if (!dst.alive) return;
    dst.dots.push({ value, srcUid, skillId, nextAt: this.now + interval, remaining: ticks, interval });
  }

  moveUnitTo(unit: CombatUnit, r: number, c: number): void {
    if (!unit.alive) return;
    const from: [number, number] = [unit.r, unit.c];
    unit.r = r;
    unit.c = c;
    this.emit({ type: 'move', srcUid: unit.uid, from, to: [r, c] });
  }

  selfDamage(unit: CombatUnit, amount: number, text: string, skillId: string): void {
    if (!unit.alive) return;
    const actual = Math.min(Math.max(0, unit.hp - 1), amount);
    if (actual <= 0) return;
    unit.hp -= actual;
    this.emit({
      type: 'damage',
      srcUid: unit.uid,
      dstUid: unit.uid,
      value: Math.round(actual),
      dmgType: 'true',
      skillId,
      text,
      hpAfter: unit.hp,
      shieldAfter: totalShield(unit),
      manaAfter: unit.mana,
    });
  }

  dealDamage(
    src: CombatUnit | null,
    dst: CombatUnit,
    base: number,
    dmgType: DmgType,
    opts: DamageOpts = {}
  ): number {
    if (!dst.alive || base <= 0) return 0;
    const now = this.now;
    // 记录本次技能施放的命中目标（供依赖命中顺序的专属效果使用）
    if (this.activeCast && src && this.activeCast.casterUid === src.uid && opts.skillId === this.activeCast.skillId) {
      if (!opts.extra && !opts.dot && !opts.burn) {
        if (this.activeCast.firstTargetUid === undefined) this.activeCast.firstTargetUid = dst.uid;
        this.activeCast.hits.push(dst.uid);
      }
    }
    let adjustedBase = base;
    if (src && src.alive && !opts.extra && !opts.dot && !opts.burn) {
      adjustedBase *= modifyWeaponDamage(this, src, dst, opts);
    }
    let value: number;
    if (dmgType === 'physical') {
      value = adjustedBase * (100 / (100 + effectiveArmor(dst, now)));
    } else if (dmgType === 'magic') {
      const sp =
        opts.skillPower !== undefined ? opts.skillPower : src && src.alive ? src.skillPower : 1;
      value = adjustedBase * sp * (100 / (100 + effectiveMr(dst)));
    } else {
      value = adjustedBase;
    }

    let crit = false;
    if (opts.crit === 'forced') {
      crit = true;
      value *= opts.critMult ?? (src ? effectiveCritDamage(src, now) : 1.5);
    } else if (opts.canCrit && src && src.alive) {
      const chance = effectiveCritChance(src, now);
      if (this.rng.next() < chance) {
        crit = true;
        value *= effectiveCritDamage(src, now);
      }
    }

    value *= 1 + effectiveVulnerable(dst, now);
    value *= 1 - effectiveDmgReduce(dst, now);
    if (src && src.alive) value *= 1 + effectiveDmgUp(src, now);
    if (src && src.alive && !opts.dot && !opts.burn && !opts.extra) {
      value *= storyBondDamageMult(this, src, dst);
    }
    if (value < 1) value = 1;

    const leechRatio = getLeechRatio(dst, now);
    const thorns = opts.isAttack ? getThorns(dst, now) : 0;

    // 护盾吸收：按剩余时间从短到长
    let remaining = value;
    const sortedShields = dst.shields
      .filter((s) => s.amount > 0 && !isExpired(s.expiresAt, now))
      .sort(
        (a, b) =>
          (a.expiresAt === Infinity ? Number.MAX_VALUE : a.expiresAt) -
          (b.expiresAt === Infinity ? Number.MAX_VALUE : b.expiresAt)
      );
    for (const s of sortedShields) {
      if (remaining <= EPS) break;
      const take = Math.min(s.amount, remaining);
      s.amount -= take;
      remaining -= take;
    }
    if (dst.shields.some((s) => s.amount <= EPS)) {
      dst.shields = dst.shields.filter((s) => s.amount > EPS);
    }

    dst.hp -= remaining;
    if (dst.hp <= 0) dst.hp = 0;
    let willDie = dst.hp <= 0;
    // 华容道：关羽首次致命伤害免死，保留 1 点生命并获得短时减伤
    if (willDie && tryStoryBondSurvive(this, dst)) {
      willDie = false;
    }

    // 受击回蓝（致命伤害不回蓝）
    if (!opts.noMana && !willDie) {
      dst.mana = Math.min(dst.maxMana, dst.mana + 5);
    }

    this.emit({
      type: 'damage',
      srcUid: src?.uid,
      dstUid: dst.uid,
      skillId: opts.skillId,
      value: Math.round(value),
      dmgType,
      crit: crit || undefined,
      attack: opts.isAttack || undefined,
      dot: opts.dot || undefined,
      burn: opts.burn || undefined,
      extra: opts.extra || undefined,
      hpAfter: dst.hp,
      shieldAfter: totalShield(dst),
      manaAfter: dst.mana,
    });

    if (willDie) {
      this.killUnit(dst);
      if (src && src.alive) onWeaponKill(this, src, dst, opts.skillId);
    }

    // 吸血（物理/法术，不含真实伤害、灼烧、额外伤害）
    if (
      (dmgType === 'physical' || dmgType === 'magic') &&
      src &&
      src.alive &&
      src.lifesteal > 0 &&
      !opts.noLifesteal &&
      !opts.burn &&
      !opts.extra
    ) {
      this.healRaw(src, src, value * src.lifesteal, '吸血', opts.skillId);
    }

    // 董卓·暴虐：护盾存在期间按受到伤害比例回血
    if (leechRatio > 0 && dst.alive) {
      this.healRaw(dst, dst, value * leechRatio, '暴虐', 'dongzhuo_tyranny');
    }

    // 命中特效（普攻与技能命中）
    if (opts.hit !== false && !opts.burn && !opts.dot && !opts.extra) {
      if (dst.alive && src && src.alive && src.traitBurnDps > 0) {
        this.applyBurn(dst, src.traitBurnDps, src.traitBurnDuration, src.uid, false, 0);
      }
      // 典故羁绊·火烧赤壁：周瑜/诸葛亮技能命中附加灼烧
      if (dst.alive && src && src.alive) {
        onStoryBondSkillHit(this, src, dst, opts);
      }
      if (opts.isAttack && dst.alive && thorns > 0) {
        const victims = this.enemiesInRadiusOf(dst, 1);
        for (const v of [...victims]) {
          if (!v.alive) continue;
          this.dealDamage(dst, v, thorns, 'magic', {
            skillId: 'caoren_guard',
            skillPower: 1,
            hit: false,
          });
        }
      }
      if (opts.isAttack && dst.alive && src && src.alive && src.xinghuoTrue > 0) {
        this.dealDamage(src, dst, src.xinghuoTrue, 'true', {
          extra: true,
          hit: false,
          noMana: true,
          noLifesteal: true,
          skillPower: 1,
        });
      }
    }

    // 技能命中类专属效果（如乐进·先登叠攻速）
    if (
      opts.hit !== false &&
      !opts.burn &&
      !opts.dot &&
      !opts.extra &&
      src &&
      src.alive &&
      opts.skillId
    ) {
      onWeaponSkillHit(this, src, dst, opts.skillId);
    }

    return value;
  }

  private killUnit(unit: CombatUnit): void {
    if (!unit.alive) return;
    unit.alive = false;
    unit.hp = 0;
    this.emit({ type: 'death', dstUid: unit.uid, hpAfter: 0, shieldAfter: 0 });
    // 典故羁绊·阵亡触发（桃园三结义 / 父慈子孝）
    onStoryBondDeath(this, unit);
    // 陆逊灼烧传播
    if (unit.burn && unit.burn.spread) {
      const burn = unit.burn;
      const remainingSec = Math.max(0.1, burn.expiresAt - this.now);
      // 传播给死亡单位同阵营的其他存活敌人（即施法者视角下的其余敌人）
      const enemies = this.aliveUnits(unit.team)
        .filter((e) => e.uid !== unit.uid)
        .sort((a, b) => {
          const da = Math.max(Math.abs(a.r - unit.r), Math.abs(a.c - unit.c));
          const db = Math.max(Math.abs(b.r - unit.r), Math.abs(b.c - unit.c));
          return da - db || a.uid - b.uid;
        })
        .slice(0, burn.spreadCount);
      for (const e of enemies) {
        this.applyBurn(e, burn.dps, remainingSec, burn.sourceUid, true, burn.spreadCount);
      }
    }
  }

  private snapshot(u: CombatUnit): UnitSnapshot {
    return {
      uid: u.uid,
      defId: u.defId,
      star: u.star,
      team: u.team,
      r: u.r,
      c: u.c,
      hp: u.hp,
      maxHp: u.maxHp,
      mana: u.mana,
      maxMana: u.maxMana,
      shield: totalShield(u),
      alive: u.alive,
    };
  }

  // ---------- 主循环 ----------

  run(): BattleResult {
    const initial = this.units.map((u) => this.snapshot(u));
    let winnerTeam: 0 | 1 = 0;
    let timedOut = false;
    let doubleKo = false;
    let ticksRun = 0;
    let ended = false;

    for (let tick = 0; tick < MAX_TICKS && !ended; tick++) {
      this.tick = tick;
      this.now = Math.round(tick * TICK_SECONDS * 10) / 10;
      ticksRun = tick + 1;
      const order = this.units.filter((u) => u.alive);
      for (const u of order) {
        if (!u.alive) continue;
        this.stepUnit(u);
      }
      const aAlive = this.aliveUnits(0).length;
      const bAlive = this.aliveUnits(1).length;
      if (aAlive === 0 && bAlive === 0) {
        doubleKo = true;
        ended = true;
        break;
      }
      if (aAlive === 0 || bAlive === 0) {
        ended = true;
        break;
      }
      this.events.push({ t: this.now, type: 'tickEnd' });
    }

    if (!ended) {
      timedOut = true;
      const aTotal = this.aliveUnits(0).reduce((s, u) => s + u.hp + totalShield(u), 0);
      const bTotal = this.aliveUnits(1).reduce((s, u) => s + u.hp + totalShield(u), 0);
      if (aTotal > bTotal + EPS) winnerTeam = 0;
      else if (bTotal > aTotal + EPS) winnerTeam = 1;
      else winnerTeam = this.rng.next() < 0.5 ? 0 : 1;
    } else if (doubleKo) {
      winnerTeam = this.rng.next() < 0.5 ? 0 : 1;
    } else {
      winnerTeam = this.aliveUnits(0).length === 0 ? 1 : 0;
    }

    return {
      winnerTeam,
      survivorsA: this.aliveUnits(0).map((u) => this.snapshot(u)),
      survivorsB: this.aliveUnits(1).map((u) => this.snapshot(u)),
      events: this.events,
      initial,
      tickCount: ticksRun,
      timedOut,
      doubleKo,
    };
  }

  private stepUnit(u: CombatUnit): void {
    const now = this.now;
    // 1. 状态维护
    pruneUnit(u, now);
    if (u.burn) {
      const src = this.unitByUid(u.burn.sourceUid) ?? null;
      this.dealDamage(src && src.alive ? src : null, u, u.burn.dps * TICK_SECONDS, 'true', {
        burn: true,
        hit: false,
        noMana: true,
        noLifesteal: true,
        skillPower: 1,
      });
      if (!u.alive) return;
    }
    if (u.dots.length) {
      for (const dot of u.dots) {
        let guard = 0;
        while (dot.remaining > 0 && now + EPS >= dot.nextAt && guard++ < 20) {
          dot.nextAt += dot.interval;
          dot.remaining--;
          const src = this.unitByUid(dot.srcUid) ?? null;
          this.dealDamage(src && src.alive ? src : null, u, dot.value, 'magic', {
            skillId: dot.skillId,
            dot: true,
            hit: false,
            skillPower: 1,
            noLifesteal: true,
          });
          if (!u.alive) break;
        }
        if (!u.alive) break;
      }
      u.dots = u.dots.filter((d) => d.remaining > 0);
      if (!u.alive) return;
    }

    // 2. 眩晕 / 恐惧
    if (hasEffect(u, 'stun', now) || hasEffect(u, 'fear', now)) return;

    // 3. 施法（技能参数可被专属武器修改，命中结果在技能处理器中记录）
    if (!hasEffect(u, 'silence', now) && u.maxMana > 0 && u.mana + EPS >= u.maxMana) {
      u.mana = 0;
      this.emit({
        type: 'cast',
        srcUid: u.uid,
        skillId: u.skill.id,
        text: u.skill.name,
        manaAfter: 0,
        hpAfter: u.hp,
        shieldAfter: totalShield(u),
      });
      const castParams = { ...u.skill.params };
      modifyWeaponSkillParams(this, u, u.skill.id, castParams);
      modifyStoryBondSkillParams(u, u.skill.id, castParams);
      const castInfo: WeaponCastInfo = {
        casterUid: u.uid,
        skillId: u.skill.id,
        params: castParams,
        hits: [],
      };
      this.activeCast = castInfo;
      try {
        const handler = SKILL_HANDLERS[u.skill.id];
        if (handler) handler(this, u, castParams);
      } finally {
        this.activeCast = null;
      }
      onWeaponSkillCastEnd(this, u, u.skill.id, castParams, castInfo.hits);
      return;
    }

    // 4. 目标选择
    const target = this.selectTarget(u);
    if (!target) return;

    // 5. 移动
    let d = this.dist(u, target);
    if (d > u.range && now + EPS >= u.nextMoveAt) {
      const dest = this.pickMoveStep(u, target);
      if (dest) {
        const from: [number, number] = [u.r, u.c];
        u.r = dest.r;
        u.c = dest.c;
        this.emit({ type: 'move', srcUid: u.uid, from, to: [dest.r, dest.c] });
        u.nextMoveAt = now + 0.35 / Math.max(0.1, u.moveSpeed);
        d = this.dist(u, target);
      }
    }

    // 6. 普攻
    if (d <= u.range && now + EPS >= u.nextAttackAt) {
      const asEff = effectiveAs(u, now);
      u.nextAttackAt = now + 1 / asEff;
      this.emit({ type: 'attack', srcUid: u.uid, dstUid: target.uid, manaAfter: u.mana });
      const atk = effectiveAtk(u, now);
      this.dealDamage(u, target, atk, 'physical', { isAttack: true, canCrit: true });
      if (u.alive) u.mana = Math.min(u.maxMana, u.mana + 10);
    }
  }

  private selectTarget(u: CombatUnit): CombatUnit | null {
    const taunt = getLatestEffect(u, 'taunt', this.now);
    if (taunt && taunt.sourceUid !== undefined) {
      const src = this.unitByUid(taunt.sourceUid);
      if (src && src.alive && src.team !== u.team) return src;
    }
    return this.nearestEnemy(u);
  }

  private pickMoveStep(u: CombatUnit, target: CombatUnit): { r: number; c: number } | null {
    let best: { r: number; c: number } | null = null;
    let bestD = this.dist(u, target);
    for (const [dr, dc] of DIRS8) {
      const r = u.r + dr;
      const c = u.c + dc;
      if (!this.inBounds(r, c)) continue;
      if (this.isOccupied(r, c, u.uid)) continue;
      const d = Math.max(Math.abs(r - target.r), Math.abs(c - target.c));
      if (d < bestD) {
        bestD = d;
        best = { r, c };
      }
    }
    return best;
  }
}

export function simulateBattle(
  teamA: CombatTeamInput,
  teamB: CombatTeamInput,
  seed: string | number
): BattleResult {
  return new BattleContext(teamA, teamB, seed).run();
}
