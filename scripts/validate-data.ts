import { pathToFileURL } from 'node:url';
import {
  AI_DEFS,
  AI_TEMPLATES,
  AUGMENT_LIST,
  POOL_BY_COST,
  SHOP_ODDS,
  STORY_BOND_LIST,
  TRAIT_LIST,
  UNIT_LIST,
  UNIT_MAP,
  WEAPON_LIST,
  WEAPON_PRICES,
  WEAPON_RARITY_TIER,
  WEAPON_STAT_ORDER,
  WEAPON_STAT_RANGES,
} from '../src/core/content';
import { SKILL_HANDLERS } from '../src/core/skills';
import { hasWeaponEffectHandler } from '../src/core/weaponEffects';

export function validateData(): string[] {
  const errors: string[] = [];
  const factions = ['wei', 'shu', 'wu', 'qun'];
  const classes = ['vanguard', 'strategist', 'archer'];

  // ---- units ----
  if (UNIT_LIST.length !== 20) errors.push(`武将数量应为 20，实际 ${UNIT_LIST.length}`);
  const unitIds = new Set<string>();
  for (const u of UNIT_LIST) {
    const tag = `units[${u.id ?? '?'}]`;
    if (!u.id || unitIds.has(u.id)) errors.push(`${tag} id 缺失或重复`);
    unitIds.add(u.id);
    if (!u.name) errors.push(`${tag} 缺少 name`);
    if (!Number.isInteger(u.cost) || u.cost < 1 || u.cost > 5) errors.push(`${tag} cost 非 1..5`);
    if (!factions.includes(u.faction)) errors.push(`${tag} faction 非法: ${u.faction}`);
    if (!classes.includes(u.class)) errors.push(`${tag} class 非法: ${u.class}`);
    for (const key of ['hp', 'atk', 'as', 'armor', 'mr', 'range', 'manaStart', 'manaMax'] as const) {
      if (typeof u[key] !== 'number' || !Number.isFinite(u[key]) || u[key] < 0) {
        errors.push(`${tag} ${key} 非法: ${u[key]}`);
      }
    }
    if (u.hp <= 0 || u.atk <= 0 || u.as <= 0 || u.range < 1 || u.manaMax <= 0) {
      errors.push(`${tag} 基础属性必须为正`);
    }
    if (u.manaStart > u.manaMax) errors.push(`${tag} manaStart > manaMax`);
    const s = u.skill;
    if (!s || !s.id || !s.name || !s.type || !s.desc) {
      errors.push(`${tag} skill 字段不完整`);
      continue;
    }
    if (!SKILL_HANDLERS[s.id]) errors.push(`${tag} 技能 ${s.id} 没有处理器`);
    if (!s.params || typeof s.params !== 'object') {
      errors.push(`${tag} skill.params 缺失`);
    } else {
      for (const [k, v] of Object.entries(s.params)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`${tag} 参数 ${k} 非数字`);
      }
      if (!Array.isArray(s.fixed)) errors.push(`${tag} skill.fixed 缺失`);
      else {
        for (const k of s.fixed) {
          if (!(k in s.params)) errors.push(`${tag} fixed 含未知键 ${k}`);
        }
      }
    }
  }
  if (Object.keys(SKILL_HANDLERS).length !== 20) {
    errors.push(`技能处理器数量应为 20，实际 ${Object.keys(SKILL_HANDLERS).length}`);
  }

  // ---- weapons ----
  if (WEAPON_LIST.length !== 20) errors.push(`武器数量应为 20，实际 ${WEAPON_LIST.length}`);
  const weaponIds = new Set<string>();
  const artKeys = new Set<string>();
  const exclusiveUnits = new Map<string, string>();
  const effectIds = new Set<string>();
  const allowedWeaponEvents = new Set([
    'onShieldGain',
    'onSkillCast',
    'onSkillCastEnd',
    'onSkillHit',
    'onKill',
  ]);
  const allowedRarities = Object.keys(WEAPON_RARITY_TIER);
  for (const w of WEAPON_LIST) {
    const tag = `weapons[${w.id ?? '?'}]`;
    if (!w.id || weaponIds.has(w.id)) errors.push(`${tag} id 缺失或重复`);
    weaponIds.add(w.id);
    if (!w.name) errors.push(`${tag} 缺少 name`);
    if (!w.type) errors.push(`${tag} 缺少 type`);
    if (!allowedRarities.includes(w.rarity)) errors.push(`${tag} rarity 非法: ${w.rarity}`);
    if (!Number.isInteger(w.tier) || w.tier < 1 || w.tier > 5) {
      errors.push(`${tag} tier 非 1..5`);
    } else if (allowedRarities.includes(w.rarity) && WEAPON_RARITY_TIER[w.rarity] !== w.tier) {
      errors.push(`${tag} rarity(${w.rarity}) 与 tier(${w.tier}) 不匹配`);
    }
    if (!w.baseStats || typeof w.baseStats !== 'object') {
      errors.push(`${tag} baseStats 缺失`);
    } else {
      const keys = Object.keys(w.baseStats);
      if (keys.length !== 2) errors.push(`${tag} baseStats 应恰好 2 项，实际 ${keys.length}`);
      for (const key of keys) {
        if (!(WEAPON_STAT_ORDER as string[]).includes(key)) {
          errors.push(`${tag} baseStats 含未知属性 ${key}`);
          continue;
        }
        const value = w.baseStats[key as keyof typeof w.baseStats];
        const range = WEAPON_STAT_RANGES[key as keyof typeof WEAPON_STAT_RANGES];
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          errors.push(`${tag} baseStats.${key} 非数字`);
        } else if (value < range.min || value > range.max) {
          errors.push(`${tag} baseStats.${key}=${value} 超出 ${range.min}..${range.max}`);
        }
      }
    }
    if (!w.exclusiveUnitId || !UNIT_MAP[w.exclusiveUnitId]) {
      errors.push(`${tag} exclusiveUnitId 不存在: ${w.exclusiveUnitId}`);
    } else {
      if (exclusiveUnits.has(w.exclusiveUnitId)) {
        errors.push(
          `${tag} 专属角色 ${w.exclusiveUnitId} 已有专属武器 ${exclusiveUnits.get(w.exclusiveUnitId)}`
        );
      } else {
        exclusiveUnits.set(w.exclusiveUnitId, w.id);
      }
      const owner = UNIT_MAP[w.exclusiveUnitId];
      const eff = w.exclusiveEffect;
      if (!eff || !eff.id || !eff.name || !eff.desc) {
        errors.push(`${tag} exclusiveEffect 字段不完整`);
      } else {
        if (effectIds.has(eff.id)) errors.push(`${tag} exclusiveEffect.id 重复: ${eff.id}`);
        effectIds.add(eff.id);
        if (!eff.trigger || !allowedWeaponEvents.has(eff.trigger.event)) {
          errors.push(`${tag} exclusiveEffect.trigger.event 非法: ${eff.trigger?.event}`);
        } else if (eff.trigger.skillId && owner && eff.trigger.skillId !== owner.skill.id) {
          errors.push(
            `${tag} trigger.skillId=${eff.trigger.skillId} 与专属武将技能 ${owner.skill.id} 不一致`
          );
        }
        if (!eff.params || typeof eff.params !== 'object') {
          errors.push(`${tag} exclusiveEffect.params 缺失`);
        } else {
          for (const [k, v] of Object.entries(eff.params)) {
            if (typeof v !== 'number' && typeof v !== 'boolean' && typeof v !== 'string') {
              errors.push(`${tag} exclusiveEffect.params.${k} 类型非法`);
            }
          }
        }
        if (!hasWeaponEffectHandler(eff.id)) {
          errors.push(`${tag} 专属效果 ${eff.id} 没有处理器`);
        }
      }
    }
    if (!w.description) errors.push(`${tag} 缺少 description`);
    if (typeof w.price !== 'number' || !Number.isFinite(w.price)) {
      errors.push(`${tag} price 缺失`);
    } else if (
      allowedRarities.includes(w.rarity) &&
      w.price !== WEAPON_PRICES[w.rarity as keyof typeof WEAPON_PRICES]
    ) {
      errors.push(
        `${tag} price=${w.price} 与稀有度 ${w.rarity} 定价 ${
          WEAPON_PRICES[w.rarity as keyof typeof WEAPON_PRICES]
        } 不一致`
      );
    }
    if (!w.artKey) errors.push(`${tag} 缺少 artKey`);
    else if (artKeys.has(w.artKey)) errors.push(`${tag} artKey 重复: ${w.artKey}`);
    else artKeys.add(w.artKey);
    if (w.artStatus !== 'pending' && w.artStatus !== 'ready') {
      errors.push(`${tag} artStatus 非法: ${w.artStatus}`);
    }
  }
  for (const u of UNIT_LIST) {
    if (!exclusiveUnits.has(u.id)) errors.push(`武将 ${u.id} 缺少专属武器`);
  }

  // ---- story bonds（人物关系典故羁绊） ----
  if (STORY_BOND_LIST.length < 8) {
    errors.push(`典故羁绊数量应不少于 8，实际 ${STORY_BOND_LIST.length}`);
  }
  const bondIds = new Set<string>();
  const bondArtKeys = new Set<string>();
  for (const b of STORY_BOND_LIST) {
    const tag = `storyBonds[${b.id ?? '?'}]`;
    if (!b.id || bondIds.has(b.id)) errors.push(`${tag} id 缺失或重复`);
    bondIds.add(b.id);
    if (!b.name) errors.push(`${tag} 缺少 name`);
    if (!b.story) errors.push(`${tag} 缺少 story`);
    if (!b.desc) errors.push(`${tag} 缺少 desc`);
    if (!Array.isArray(b.unitIds) || b.unitIds.length < 2) {
      errors.push(`${tag} unitIds 至少需要 2 名武将`);
    } else {
      if (new Set(b.unitIds).size !== b.unitIds.length) {
        errors.push(`${tag} unitIds 含重复武将`);
      }
      for (const id of b.unitIds) {
        if (!UNIT_MAP[id]) errors.push(`${tag} 含未知武将 ${id}`);
      }
    }
    if (!b.params || typeof b.params !== 'object') {
      errors.push(`${tag} params 缺失`);
    } else {
      for (const [k, v] of Object.entries(b.params)) {
        if (typeof v !== 'number' && typeof v !== 'boolean' && typeof v !== 'string') {
          errors.push(`${tag} params.${k} 类型非法`);
        }
      }
    }
    if (!b.artKey) errors.push(`${tag} 缺少 artKey`);
    else if (bondArtKeys.has(b.artKey)) errors.push(`${tag} artKey 重复: ${b.artKey}`);
    else bondArtKeys.add(b.artKey);
    if (b.artStatus !== 'pending' && b.artStatus !== 'ready') {
      errors.push(`${tag} artStatus 非法: ${b.artStatus}`);
    }
  }

  // ---- pool ----
  for (let c = 1; c <= 5; c++) {
    if (!POOL_BY_COST[c]) errors.push(`缺少 ${c} 费卡池配置`);
    if (!UNIT_LIST.some((u) => u.cost === c)) errors.push(`${c} 费没有可用武将`);
  }

  // ---- traits ----
  if (TRAIT_LIST.length !== 7) errors.push(`羁绊数量应为 7，实际 ${TRAIT_LIST.length}`);
  const traitIds = new Set<string>(TRAIT_LIST.map((t) => String(t.id)));
  for (const id of [...factions, ...classes]) {
    if (!traitIds.has(id)) errors.push(`缺少羁绊 ${id}`);
  }
  const availableByTrait: Record<string, number> = {};
  for (const f of factions) availableByTrait[f] = UNIT_LIST.filter((u) => u.faction === f).length;
  for (const c of classes) availableByTrait[c] = UNIT_LIST.filter((u) => u.class === c).length;
  for (const t of TRAIT_LIST) {
    if (!t.name) errors.push(`traits[${t.id}] 缺少 name`);
    if (!Array.isArray(t.thresholds) || t.thresholds.length === 0) {
      errors.push(`traits[${t.id}] thresholds 为空`);
      continue;
    }
    for (let i = 0; i < t.thresholds.length; i++) {
      const th = t.thresholds[i];
      if (!Number.isInteger(th) || th < 2) errors.push(`traits[${t.id}] 阈值 ${th} 非法`);
      if (i > 0 && th <= t.thresholds[i - 1]) errors.push(`traits[${t.id}] 阈值必须递增`);
      if (th > (availableByTrait[t.id] ?? 0)) {
        errors.push(`traits[${t.id}] 阈值 ${th} 超过可用人数 ${availableByTrait[t.id]}`);
      }
    }
    if (!Array.isArray(t.params) || t.params.length !== t.thresholds.length) {
      errors.push(`traits[${t.id}] params 数量与阈值不一致`);
    }
    if (!Array.isArray(t.desc) || t.desc.length !== t.thresholds.length) {
      errors.push(`traits[${t.id}] desc 数量与阈值不一致`);
    }
    if (t.kind !== 'faction' && t.kind !== 'class') errors.push(`traits[${t.id}] kind 非法`);
  }

  // ---- augments ----
  if (AUGMENT_LIST.length !== 15) errors.push(`强化数量应为 15，实际 ${AUGMENT_LIST.length}`);
  const augIds = new Set<string>();
  for (const a of AUGMENT_LIST) {
    if (!a.id || augIds.has(a.id)) errors.push(`augments[${a.id}] id 缺失或重复`);
    augIds.add(a.id);
    if (!a.name || !a.desc) errors.push(`augments[${a.id}] 缺少名称或描述`);
    if (!['common', 'rare'].includes(a.rarity)) errors.push(`augments[${a.id}] rarity 非法`);
    if (!['combatStart', 'static', 'economy'].includes(a.hook)) {
      errors.push(`augments[${a.id}] hook 非法`);
    }
    if (!a.params || typeof a.params !== 'object') errors.push(`augments[${a.id}] params 缺失`);
  }

  // ---- shop odds ----
  for (let level = 3; level <= 8; level++) {
    const row = SHOP_ODDS[level];
    if (!Array.isArray(row) || row.length !== 5) {
      errors.push(`shopOdds[${level}] 必须为 5 列`);
      continue;
    }
    for (const v of row) {
      if (typeof v !== 'number' || v < 0 || !Number.isInteger(v)) {
        errors.push(`shopOdds[${level}] 含非法值 ${v}`);
      }
    }
    const sum = row.reduce((s, v) => s + v, 0);
    if (sum !== 100) errors.push(`shopOdds[${level}] 概率和 = ${sum}，应为 100`);
  }

  // ---- ai ----
  if (AI_DEFS.length !== 7) errors.push(`AI 数量应为 7，实际 ${AI_DEFS.length}`);
  const aiNames = new Set<string>();
  for (const ai of AI_DEFS) {
    if (!ai.id || !ai.name) errors.push(`ai[${ai.id}] 字段缺失`);
    if (aiNames.has(ai.name)) errors.push(`ai 名称重复: ${ai.name}`);
    aiNames.add(ai.name);
    if (!(ai.template in AI_TEMPLATES)) errors.push(`ai[${ai.id}] 模板非法: ${ai.template}`);
  }
  for (const [tpl, ids] of Object.entries(AI_TEMPLATES)) {
    if (!Array.isArray(ids) || ids.length !== 8) {
      errors.push(`aiTemplates[${tpl}] 必须为 8 个单位`);
      continue;
    }
    if (new Set(ids).size !== 8) errors.push(`aiTemplates[${tpl}] 含重复单位`);
    for (const id of ids) {
      if (!UNIT_MAP[id]) errors.push(`aiTemplates[${tpl}] 含未知单位 ${id}`);
    }
  }

  return errors;
}

const isMain =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const errors = validateData();
  if (errors.length) {
    console.error(`数据校验失败（${errors.length} 项）：`);
    for (const e of errors) console.error(' - ' + e);
    process.exit(1);
  } else {
    console.log(`数据校验通过：20 武将 / 20 武器 / ${STORY_BOND_LIST.length} 典故羁绊 / 7 羁绊 / 15 强化 / 6 档商店概率 / 7 AI / 4 模板。`);
  }
}
