import {
  AUGMENT_MAP,
  AUGMENT_RARITY_COLORS,
  CLASS_NAMES,
  FACTION_COLORS,
  FACTION_NAMES,
  MAX_LEVEL,
  STAR_MULT,
  STORY_BOND_LIST,
  STORY_BOND_MAP,
  TRAIT_LIST,
  UNIT_LIST,
  UNIT_MAP,
  WEAPON_LIST,
  WEAPON_MAP,
  WEAPON_RARITY_COLORS,
  WEAPON_RARITY_NAMES,
  weaponPrice,
} from '../core/content';
import {
  computeActiveStoryBonds,
  missingStoryBondUnits,
  storyBondUnitNames,
} from '../core/storyBonds';
import {
  describeShopSlot,
  findWeaponHolder,
  getExclusiveWeaponForUnit,
  getOwnedWeapons,
  getWeaponById,
  getWeaponOwnerName,
  isExclusiveWeaponFor,
  sortWeaponsForDisplay,
  weaponBaseStatsEntries,
  weaponShopPrice,
  weaponStatsText,
  type WeaponStatEntry,
} from '../core/equipment';
import { REFRESH_COST, xpNeeded } from '../core/economy';
import { EVENT_DEFS, EVENT_MAP } from '../core/events';
import { benchFreeIndex, hasStar3, starUpHint } from '../core/shop';
import { computeTraits } from '../core/traits';
import type { UnitLocation } from '../core/shop';
import type {
  BattleResult,
  Difficulty,
  GameState,
  OpeningChoice,
  RoundReport,
  SaveData,
  UnitInstance,
  WeaponDef,
} from '../core/types';
import { COST_COLORS } from './board';
import { avatarUrl, cardUrl, emblemUrl, portraitUrl, resultUrl, storyBondArtUrl, weaponArtUrl } from './assets';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
  novice: '新手',
  easy: '简单',
  normal: '普通',
  hard: '困难',
  nightmare: '噩梦',
};

export const DIFFICULTY_HINTS: Record<Difficulty, string> = {
  novice: 'AI 成长延后 4 回合，经济更宽裕',
  easy: 'AI 成长延后 2 回合，成型更慢',
  normal: '标准节奏',
  hard: 'AI 成长提前 2 回合，成型更快',
  nightmare: 'AI 成长提前 4 回合，经济更紧',
};

function fmtNum(n: number): string {
  return String(Math.round(n));
}

export function unitStatsTooltipHtml(defId: string, star = 1): string {
  const def = UNIT_MAP[defId];
  if (!def) return '';
  const mult = STAR_MULT[star] ?? 1;
  const costColor = COST_COLORS[def.cost] ?? '#9aa7b5';
  const fc = FACTION_COLORS[def.faction] ?? '#888';
  return `
    <div class="tt-title"><span class="cost-dot" style="background:${costColor}">${def.cost}</span><b>${esc(def.name)}</b><span class="tt-star">${'★'.repeat(star)}</span></div>
    <div class="tt-sub"><span style="color:${fc}">${FACTION_NAMES[def.faction] ?? def.faction}</span> · ${CLASS_NAMES[def.class] ?? def.class}</div>
    <div class="tt-stats">
      <span>生命 <b>${fmtNum(def.hp * mult)}</b></span>
      <span>攻击 <b>${fmtNum(def.atk * mult)}</b></span>
      <span>攻速 <b>${def.as.toFixed(2)}</b></span>
      <span>护甲 <b>${def.armor}</b></span>
      <span>魔抗 <b>${def.mr}</b></span>
      <span>射程 <b>${def.range}</b></span>
      <span>法力 <b>${def.manaStart}/${def.manaMax}</b></span>
    </div>
    <div class="tt-skill"><b>${esc(def.skill.name)}</b>：${esc(def.skill.desc)}</div>
    <div class="tt-note">技能描述为 1★ 数值；2★ / 3★ 可成长数值 ×1.8 / ×3.24</div>
  `;
}

export function augmentTooltipHtml(id: string): string {
  const a = AUGMENT_MAP[id];
  if (!a) return '';
  return `<div class="tt-title"><b>${esc(a.name)}</b><span class="tt-rarity" style="color:${AUGMENT_RARITY_COLORS[a.rarity]}">${a.rarity === 'rare' ? '稀有' : '普通'}</span></div>
    <div class="tt-skill">${esc(a.desc)}</div>`;
}

export function traitTooltipHtml(traitId: string): string {
  const t = TRAIT_LIST.find((x) => x.id === traitId);
  if (!t) return '';
  const rows = t.thresholds
    .map((th, i) => `<div class="tt-trait-row"><b>${th} 人</b>：${esc(t.desc[i] ?? '')}</div>`)
    .join('');
  return `<div class="tt-title"><b>${esc(t.name)}</b><span class="tt-sub">${t.kind === 'faction' ? '阵营羁绊' : '职业羁绊'}</span></div>${rows}<div class="tt-note">仅对拥有该羁绊的场上武将生效，同名武将只计 1 次</div>`;
}

// ---------- 装备系统 UI ----------

export function weaponTooltipHtml(weapon: WeaponDef, unitDefId?: string): string {
  const owner = getWeaponOwnerName(weapon);
  const exclusive = unitDefId ? isExclusiveWeaponFor(weapon, unitDefId) : false;
  const stats = weaponBaseStatsEntries(weapon)
    .map((e) => `<span>${e.label} <b>${e.display}</b></span>`)
    .join('');
  const status = unitDefId
    ? exclusive
      ? '<div class="tt-weapon-status exclusive">专属效果已生效</div>'
      : '<div class="tt-weapon-status">仅基础属性生效（专属角色装备时触发专属效果）</div>'
    : '';
  const art =
    weapon.artStatus === 'ready'
      ? `<img class="tt-weapon-art" src="${weaponArtUrl(weapon.artKey)}" alt="" loading="lazy" draggable="false" onerror="this.style.display='none'" />`
      : '';
  return `<div class="tt-weapon">
    <div class="tt-weapon-head">
      ${art}
      <div class="tt-weapon-info">
        <div class="tt-title"><b>${esc(weapon.name)}</b><span class="tt-rarity" style="color:${WEAPON_RARITY_COLORS[weapon.rarity]}">${WEAPON_RARITY_NAMES[weapon.rarity]}</span></div>
        <div class="tt-weapon-meta">${esc(weapon.type)} · 专属 ${esc(owner)}${weapon.artStatus === 'pending' ? ' · 立绘待补' : ''}</div>
      </div>
    </div>
    <div class="tt-stats">${stats}</div>
    <div class="tt-skill"><b>${esc(weapon.exclusiveEffect.name)}</b>：${esc(weapon.exclusiveEffect.desc)}</div>
    ${status}
  </div>`;
}

export function equipmentModalHtml(
  unit: UnitInstance,
  ownedWeapons: WeaponDef[] = [],
  state?: GameState
): string {
  const def = UNIT_MAP[unit.defId];
  if (!def) return '';
  const current = unit.weaponId ? WEAPON_MAP[unit.weaponId] : null;
  const list = sortWeaponsForDisplay(ownedWeapons);
  const cards = list
    .map((w) => {
      const equipped = unit.weaponId === w.id;
      const exclusive = isExclusiveWeaponFor(w, unit.defId);
      const owner = getWeaponOwnerName(w);
      const holder = state ? findWeaponHolder(state.players[0], w.id, unit.uid) : null;
      const holderName = holder ? UNIT_MAP[holder.unit.defId]?.name ?? '' : '';
      const holderTag = holder ? `<span class="equip-holder">${esc(holderName)}</span>` : '';
      const status = equipped
        ? exclusive
          ? '已装备 · 专属生效'
          : '已装备 · 仅基础属性'
        : holder
          ? `装备于 ${holderName} · 点击转移`
          : exclusive
            ? '点击装备 · 专属将生效'
            : '点击装备 · 仅基础属性';
      const art =
        w.artStatus === 'ready'
          ? `<img class="equip-art-img" src="${weaponArtUrl(w.artKey)}" alt="" loading="lazy" draggable="false" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex'" />`
          : '';
      const placeholder = `<span class="equip-art-ph"${art ? ' style="display:none"' : ''}>武</span>`;
      return `<button class="equip-card rarity-${w.rarity} ${equipped ? 'equipped' : ''} ${exclusive ? 'exclusive' : ''}" data-equip-weapon="${w.id}" style="--rarity:${WEAPON_RARITY_COLORS[w.rarity]}">
        <span class="equip-rarity-bar"></span>
        <span class="equip-card-main">
          <span class="equip-art">${art}${placeholder}</span>
          <span class="equip-card-info">
            <span class="equip-card-head"><b>${esc(w.name)}</b><span class="equip-rarity">${WEAPON_RARITY_NAMES[w.rarity]}</span></span>
            <span class="equip-type">${esc(w.type)} · 专属 ${esc(owner)} ${holderTag}</span>
            <span class="equip-stats">${esc(weaponStatsText(w))}</span>
            <span class="equip-effect-name">${esc(w.exclusiveEffect.name)}</span>
          </span>
        </span>
        <span class="equip-effect-desc">${esc(w.exclusiveEffect.desc)}</span>
        <span class="equip-status">${status}</span>
      </button>`;
    })
    .join('');
  const emptyTip = `<div class="equip-empty">装备背包为空。请在商店购买装备（每件限购 1 次），购买后可在这里装备给任意角色。</div>`;
  const idleCount = state
    ? ownedWeapons.filter((w) => !unit.weaponId || w.id !== unit.weaponId).length
    : ownedWeapons.length;
  return `<div class="modal equip-modal">
    <h2>装备 · ${esc(def.name)}</h2>
    <p class="modal-sub">任意角色可装备任意武器；仅专属角色装备自己的专属武器时触发专属效果。一件武器同时只能由一名角色装备。当前：<b>${current ? esc(current.name) : '未装备'}</b></p>
    <div class="equip-toolbar">
      <span class="equip-unit-tag" style="--fc:${FACTION_COLORS[def.faction] ?? '#888'}">${FACTION_NAMES[def.faction] ?? ''} · ${CLASS_NAMES[def.class] ?? ''} · ${'★'.repeat(unit.star)}</span>
      ${state && idleCount > 0 ? '<button class="btn tiny" data-auto-equip title="专属角色优先穿专属武器，其余依次分配">智能穿戴</button>' : ''}
      ${current ? '<button class="btn tiny" data-unequip-weapon>卸下当前武器</button>' : ''}
      <button class="btn tiny" data-close-equip>关闭</button>
    </div>
    <div class="equip-grid">${cards || emptyTip}</div>
    <div class="equip-foot">仅显示已购买的装备；点击另一角色正在使用的装备会自动转移到当前角色。</div>
  </div>`;
}

export function weaponShopCardHtml(weapon: WeaponDef, i: number, state: GameState): string {
  const me = state.players[0];
  const owned = me.ownedWeapons.includes(weapon.id);
  const price = weaponShopPrice(weapon);
  const poor = me.gold < price;
  const owner = getWeaponOwnerName(weapon);
  const rarityColor = WEAPON_RARITY_COLORS[weapon.rarity] ?? '#9aa7b5';
  let cls = 'weapon ok';
  let note = '';
  let noteCls = '';
  if (owned) {
    cls = 'weapon disabled';
    note = '已购买';
  } else if (poor) {
    cls = 'weapon poor';
    note = `差 ${price - me.gold} 金`;
  } else {
    note = `专属 ${owner}`;
    noteCls = 'hint';
  }
  const art =
    weapon.artStatus === 'ready'
      ? `<img class="card-weapon-art" src="${weaponArtUrl(weapon.artKey)}" alt="" loading="lazy" draggable="false" onerror="this.style.display='none'" />`
      : '';
  return `<button class="shop-card ${cls}" data-slot="${i}" style="--cost:${rarityColor};--fc:${rarityColor}">
    ${art}
    <span class="card-top"><span class="card-cost">${price}</span><span class="card-faction">${WEAPON_RARITY_NAMES[weapon.rarity]}</span><span class="card-class">装备</span></span>
    <span class="card-name">${esc(weapon.name)}</span>
    <span class="card-skill">${esc(weaponStatsText(weapon))}</span>
    ${note ? `<span class="card-note ${noteCls}">${note}</span>` : ''}
    <span class="card-key">${i + 1}</span>
  </button>`;
}

export function shopCardHtml(state: GameState, i: number, selectedSell: boolean): string {
  const slot = state.shop.slots[i];
  if (!slot) {
    return `<div class="shop-card empty"><span class="card-empty">已购</span></div>`;
  }
  const view = describeShopSlot(slot);
  if (view.kind === 'weapon') {
    return weaponShopCardHtml(view.weapon, i, state);
  }
  const defId = view.kind === 'unit' ? view.defId : null;
  if (!defId) return `<div class="shop-card empty"><span class="card-empty">已购</span></div>`;
  const def = UNIT_MAP[defId];
  if (!def) return `<div class="shop-card empty"><span class="card-empty">已购</span></div>`;
  const me = state.players[0];
  const costColor = COST_COLORS[def.cost] ?? '#9aa7b5';
  const fc = FACTION_COLORS[def.faction] ?? '#888';
  const maxed = hasStar3(me, defId);
  const benchFull = benchFreeIndex(me) < 0;
  const poor = me.gold < def.cost;
  let cls = 'ok';
  let note = '';
  let noteCls = '';
  if (maxed) {
    cls = 'disabled';
    note = '已满星';
  } else if (benchFull) {
    cls = 'disabled';
    note = '备战席已满';
  } else if (poor) {
    cls = 'poor';
    note = `差 ${def.cost - me.gold} 金`;
  } else {
    const hint = starUpHint(me, defId);
    if (hint) {
      note = hint;
      noteCls = 'hint';
    }
  }
  return `<button class="shop-card ${cls}" data-slot="${i}" style="--cost:${costColor};--fc:${fc}">
    <img class="card-avatar" src="${avatarUrl(defId)}" alt="" />
    <span class="card-top"><span class="card-cost">${def.cost}</span><span class="card-faction">${FACTION_NAMES[def.faction]}</span><span class="card-class">${CLASS_NAMES[def.class]}</span></span>
    <span class="card-name">${esc(def.name)}</span>
    <span class="card-skill">${esc(def.skill.name)}</span>
    ${note ? `<span class="card-note ${noteCls}">${note}</span>` : ''}
    <span class="card-key">${i + 1}</span>
  </button>`;
}

/** 左侧「装备背包」：展示已购买武器及其穿戴状态 */
export function weaponBagHtml(state: GameState): string {
  const me = state.players[0];
  if (!me.ownedWeapons.length) {
    return `<div class="bag-empty">尚未购买装备。商店会随机刷出装备，购买后可在此查看并装备给角色。</div>`;
  }
  return sortWeaponsForDisplay(getOwnedWeapons(me))
    .map((w) => {
      const holder = findWeaponHolder(me, w.id);
      const holderName = holder ? UNIT_MAP[holder.unit.defId]?.name ?? '' : '';
      const cls = holder ? 'bag-chip equipped' : 'bag-chip idle';
      const tag = holder ? `已装备·${holderName}` : '待装备';
      return `<span class="${cls}" data-bag-weapon="${w.id}" style="--rarity:${WEAPON_RARITY_COLORS[w.rarity]}">
        <i class="bag-dot"></i><b>${esc(w.name)}</b><small>${tag}</small>
      </span>`;
    })
    .join('');
}

export function traitsPanelHtml(unitDefIds: string[]): string {  const traits = computeTraits(unitDefIds);
  return traits
    .map((t) => {
      const active = t.tier >= 0;
      const nextTh = t.thresholds.find((th) => th > t.count);
      const desc = active ? t.desc[t.tier] : `未激活（${t.thresholds[0]} 人）：${t.desc[0]}`;
      return `<div class="trait-row ${active ? 'active' : ''}" data-trait="${t.id}">
        <div class="trait-head">
          <span class="trait-name"><img class="trait-icon" src="${emblemUrl(t.id)}" alt="" />${t.name}</span>
          <span class="trait-count">${t.count}</span>
          <span class="trait-th">${t.thresholds
            .map(
              (th, i) =>
                `<i class="${i <= t.tier ? 'on' : ''} ${th === nextTh ? 'next' : ''}">${th}</i>`
            )
            .join('')}</span>
        </div>
        <div class="trait-desc">${esc(desc)}</div>
      </div>`;
    })
    .join('');
}

/** 典故羁绊信息卡（悬停 / 点按） */
export function storyBondTooltipHtml(bondId: string, unitDefIds?: string[]): string {
  const b = STORY_BOND_MAP[bondId];
  if (!b) return '';
  const names = storyBondUnitNames(b);
  const active = unitDefIds ? missingStoryBondUnits(unitDefIds, b).length === 0 : false;
  const art =
    b.artStatus === 'ready'
      ? `<img class="tt-bond-art" src="${storyBondArtUrl(b.artKey)}" alt="" loading="lazy" draggable="false" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex'" /><span class="tt-bond-art-ph" style="display:none">典</span>`
      : '<span class="tt-bond-art-ph">典</span>';
  const status = unitDefIds
    ? active
      ? '<div class="tt-bond-status active">已激活</div>'
      : `<div class="tt-bond-status">未激活：还需 ${
          missingStoryBondUnits(unitDefIds, b)
            .map((id) => UNIT_MAP[id]?.name ?? id)
            .join('、')
        }</div>`
    : '';
  return `<div class="tt-bond">
    <div class="tt-bond-head">
      ${art}
      <div class="tt-bond-info">
        <div class="tt-title"><b>${esc(b.name)}</b></div>
        <div class="tt-bond-units">${names.map((n) => `<span>${esc(n)}</span>`).join('')}</div>
      </div>
    </div>
    <div class="tt-skill">${esc(b.desc)}</div>
    <div class="tt-bond-story">${esc(b.story)}</div>
    ${status}
  </div>`;
}

/** 准备阶段右侧「典故羁绊」面板：只显示与当前场上阵容相关的典故（已激活的置顶） */
export function storyBondsPanelHtml(unitDefIds: string[]): string {
  const activeIds = new Set(computeActiveStoryBonds(unitDefIds).map((b) => b.id));
  const present = new Set(unitDefIds);
  // 与场上武将相关（含已激活或已有至少 1 名成员）的典故
  const relevant = STORY_BOND_LIST.filter(
    (b) => activeIds.has(b.id) || b.unitIds.some((id) => present.has(id))
  ).sort((a, b) => Number(activeIds.has(b.id)) - Number(activeIds.has(a.id)));
  if (!relevant.length) {
    return `<div class="bond-empty">同时上阵特定武将可触发典故羁绊（如刘关张·桃园三结义）。</div>`;
  }
  return relevant
    .map((b) => {
      const active = activeIds.has(b.id);
      const names = storyBondUnitNames(b);
      const missing = missingStoryBondUnits(unitDefIds, b);
      const unitTags = b.unitIds
        .map((id, i) => {
          const has = present.has(id);
          return `<span class="bond-unit ${has ? 'have' : 'lack'}">${esc(names[i])}</span>`;
        })
        .join('');
      const art =
        b.artStatus === 'ready'
          ? `<img class="bond-icon" src="${storyBondArtUrl(b.artKey)}" alt="" loading="lazy" draggable="false" onerror="this.style.display='none'; this.nextElementSibling.style.display='inline-flex'" />`
          : '';
      return `<div class="bond-row ${active ? 'active' : ''}" data-bond="${b.id}">
        <div class="bond-head">
          <span class="bond-icon-wrap">${art}<span class="bond-icon-ph"${art ? ' style="display:none"' : ''}>典</span></span>
          <span class="bond-name">${esc(b.name)}</span>
          <span class="bond-state">${active ? '已激活' : `差 ${missing.length} 人`}</span>
        </div>
        <div class="bond-units">${unitTags}</div>
        <div class="bond-desc">${esc(b.desc)}</div>
      </div>`;
    })
    .join('');
}

/** 图鉴·典故羁绊页：缩略图列表，点击卡片打开详情弹窗查看大图与效果说明 */
export function storyBondsCodexHtml(): string {
  return `<div class="codex-bonds">
    <div class="bond-codex-grid">
      ${STORY_BOND_LIST.map((b) => {
        const names = storyBondUnitNames(b);
        const art =
          b.artStatus === 'ready'
            ? `<img class="bond-codex-art-img" src="${storyBondArtUrl(b.artKey)}" alt="${esc(b.name)}" loading="lazy" draggable="false" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex'" />`
            : '';
        return `<button class="bond-codex-card" type="button" data-bond-detail="${b.id}" aria-label="查看 ${esc(b.name)} 立绘与效果">
          <span class="bond-codex-head">
            <span class="bond-codex-art">${art}<span class="bond-codex-art-ph"${art ? ' style="display:none"' : ''}>${esc(b.name.slice(0, 1))}</span><span class="bond-codex-zoom">点击查看</span></span>
            <span class="bond-codex-title">
              <b class="bond-codex-name">${esc(b.name)}</b>
              <small class="bond-codex-units">${names.map((n) => esc(n)).join(' · ')}</small>
              <span class="bond-codex-more">立绘与效果 ›</span>
            </span>
          </span>
          <span class="bond-codex-desc">${esc(b.desc)}</span>
          <span class="bond-codex-story">${esc(b.story)}</span>
        </button>`;
      }).join('')}
    </div>
    <div class="codex-note">典故羁绊独立于阵营 / 职业羁绊：所需武将同时上阵即自动激活，可与阵营、职业羁绊叠加；同名武将只计 1 次。点击卡片可查看立绘与完整效果说明。</div>
  </div>`;
}

/** 典故羁绊详情弹窗：大图立绘 + 所需武将 + 效果说明 + 演义典故 */
export function storyBondDetailModalHtml(bondId: string): string {
  const b = STORY_BOND_MAP[bondId];
  if (!b) return '';
  const names = storyBondUnitNames(b);
  const tags = (b.tags ?? []).map((t) => `<i>${esc(t)}</i>`).join('');
  const art =
    b.artStatus === 'ready'
      ? `<img class="codex-detail-portrait-img bond-detail-img" src="${storyBondArtUrl(b.artKey)}" alt="${esc(b.name)} 立绘" loading="lazy" draggable="false" onerror="this.style.display='none'; if (this.nextElementSibling) this.nextElementSibling.style.display='flex'" />`
      : '';
  return `<div class="codex-modal-backdrop" data-codex-backdrop="1">
    <div class="modal codex-detail-modal bond-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(b.name)} 详情">
      <div class="codex-detail-head">
        <div class="codex-detail-title">
          <b style="color:#fff8e6">${esc(b.name)}</b>
          ${tags ? `<span class="codex-detail-tags bond-detail-tags">${tags}</span>` : ''}
        </div>
        <button class="btn tiny" type="button" data-close-unit-detail>关闭</button>
      </div>
      <div class="codex-detail-body">
        <div class="codex-detail-portrait bond-detail-portrait">
          ${art}
          <span class="codex-detail-portrait-ph"${art ? ' style="display:none"' : ''}>${esc(b.name)}</span>
        </div>
        <div class="codex-detail-info">
          <div class="bond-detail-units">
            <span class="bond-detail-label">所需武将</span>
            ${names.map((n) => `<span class="bond-detail-unit">${esc(n)}</span>`).join('')}
          </div>
          <div class="codex-detail-skill bond-detail-effect"><b>羁绊效果</b>：${esc(b.desc)}</div>
          <div class="bond-detail-story"><b>演义典故</b>：${esc(b.story)}</div>
          <div class="bond-detail-rule">所需武将同时上阵即自动激活；可与阵营 / 职业羁绊叠加，同名武将只计 1 次。</div>
        </div>
      </div>
      <div class="codex-detail-foot">点击背景或按 Esc 关闭</div>
    </div>
  </div>`;
}

export function standingsHtml(state: GameState): string {
  const players = [...state.players].sort((a, b) => {
    if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
    if (a.eliminated) return (a.placement ?? 99) - (b.placement ?? 99);
    return b.hp - a.hp || a.id - b.id;
  });
  return players
    .map((p) => {
      const hpCls = p.hp <= 20 ? 'low' : p.hp <= 50 ? 'mid' : '';
      return `<li class="standing ${p.isHuman ? 'me' : ''} ${p.eliminated ? 'dead' : ''}">
        <div class="st-line"><span class="st-name">${esc(p.name)}</span><span class="st-hp">${
          p.eliminated ? `第 ${p.placement} 名` : `${p.hp} HP`
        }</span></div>
        <div class="st-bar"><i class="${hpCls}" style="width:${
          p.eliminated ? 0 : Math.max(0, Math.min(100, p.hp))
        }%"></i></div>
      </li>`;
    })
    .join('');
}

export function augmentListHtml(ids: string[]): string {
  if (!ids.length) return `<div class="aug-empty">尚未获得强化</div>`;
  return ids
    .map((id) => {
      const a = AUGMENT_MAP[id];
      if (!a) return '';
      return `<div class="aug-chip" data-augment="${a.id}" style="border-color:${AUGMENT_RARITY_COLORS[a.rarity]}"><img class="aug-chip-icon" src="${cardUrl(a.id)}" alt="" />${esc(a.name)}</div>`;
    })
    .join('');
}

export function augmentModalHtml(choices: string[]): string {
  return `<div class="modal augment-modal">
    <h2>奇谋 · 三选一</h2>
    <p class="modal-sub">选择一项强化，本局内永久生效（不会重复出现）</p>
    <div class="augment-cards">
      ${choices
        .map((id) => {
          const a = AUGMENT_MAP[id];
          if (!a) return '';
          return `<button class="augment-card rarity-${a.rarity}" data-augment="${a.id}">
            <span class="rarity-bar" style="background:${AUGMENT_RARITY_COLORS[a.rarity]}"></span>
            <span class="rarity-label">${a.rarity === 'rare' ? '稀有' : '普通'}</span>
            <img class="aug-art" src="${cardUrl(a.id)}" alt="" />
            <strong class="aug-title">${esc(a.name)}</strong>
            <span class="aug-desc">${esc(a.desc)}</span>
          </button>`;
        })
        .join('')}
    </div>
  </div>`;
}

export function settleOverlayHtml(state: GameState, report: RoundReport): string {
  const s = report.settle;
  const me = state.players[0];
  const resultText =
    report.playerResult === 'win'
      ? '胜利'
      : report.playerResult === 'bye'
        ? '轮空（视为胜利）'
        : '落败';
  const vsText =
    report.playerResult === 'bye'
      ? '本轮轮空，不战而胜'
      : `你 vs ${esc(report.playerOpponentName ?? '对手')}：${resultText}${
          report.playerResult === 'lose' ? `，-${s.playerDamageTaken} HP` : ''
        }`;
  const pairLines = report.pairs
    .map((p) => {
      if (p.bye) return `${esc(state.players[p.aId].name)} 轮空（视为胜利）`;
      const w = state.players[p.winnerId];
      const l = state.players[p.loserId!];
      return `${esc(w.name)} 胜 ${esc(l.name)}（-${p.damage} HP）`;
    })
    .join(' ｜ ');
  const need = xpNeeded(s.levelAfter);
  const xpText =
    s.levelAfter >= MAX_LEVEL ? '已满级' : `${s.xpAfter}/${need}`;
  const levelUpText =
    s.levelAfter > s.levelBefore ? `（升级！等级 ${s.levelBefore} → ${s.levelAfter}）` : '';
  return `<div class="modal settle-modal">
    <h2>第 ${report.round} 回合 · ${resultText}</h2>
    <img class="settle-banner" src="${resultUrl(report.playerResult === 'lose' ? 'defeat' : 'victory')}" alt="" />
    <p class="settle-vs">${vsText}</p>
    ${report.playerBattle ? battleStatsHtml(report.playerBattle) : ''}
    <div class="settle-pairs">${pairLines}</div>
    <div class="settle-grid">
      <div class="settle-box">
        <h4>收入</h4>
        <ul>
          <li><span>基础收入</span><b>+${s.baseIncome}</b></li>
          <li><span>利息（${s.playerGoldBefore} 金）</span><b>+${s.interest}</b></li>
          <li><span>连胜/连败奖励</span><b>+${s.streakBonus}</b></li>
          <li><span>胜利奖励</span><b>+${s.winBonus}</b></li>
          <li><span>额外收入</span><b>+${s.extraIncome}</b></li>
          <li class="total"><span>合计</span><b>+${s.totalIncome}</b></li>
        </ul>
      </div>
      <div class="settle-box">
        <h4>状态</h4>
        <ul>
          <li><span>金币</span><b>${s.playerGoldBefore} → ${s.goldAfter}</b></li>
          <li><span>经验 +${s.xpGained}${levelUpText}</span><b>等级 ${s.levelAfter}（${xpText}）</b></li>
          <li><span>生命</span><b class="${s.playerHpAfter <= 20 ? 'danger' : ''}">${s.playerHpAfter} HP</b></li>
        </ul>
      </div>
    </div>
    ${
      s.eliminatedNames.length
        ? `<p class="settle-elim">淘汰：${s.eliminatedNames.map(esc).join('、')}</p>`
        : ''
    }
    <button class="btn primary" id="btnContinue">继续 <small>空格</small></button>
  </div>`;
}

export function compTokensHtml(list: { defId: string; star: number }[], max = 8): string {
  const cells: string[] = [];
  for (let i = 0; i < max; i++) {
    const u = list[i];
    if (!u) {
      cells.push(`<div class="comp-cell empty"></div>`);
      continue;
    }
    const def = UNIT_MAP[u.defId];
    if (!def) {
      cells.push(`<div class="comp-cell empty"></div>`);
      continue;
    }
    const fc = FACTION_COLORS[def.faction];
    const cc = COST_COLORS[def.cost];
    cells.push(`<div class="comp-cell" style="--fc:${fc};--cc:${cc}">
      <img class="comp-avatar" src="${avatarUrl(u.defId)}" alt="" />
      <span class="comp-star">${'★'.repeat(u.star)}</span>
      <span class="comp-name">${esc(def.name)}</span>
    </div>`);
  }
  return cells.join('');
}

export function playerBoardUnits(state: GameState): { defId: string; star: number }[] {
  const me = state.players[0];
  const list: { defId: string; star: number }[] = [];
  for (const u of me.board) {
    if (u) list.push({ defId: u.defId, star: u.star });
  }
  return list;
}

export function resultRankText(rank: number): string {
  if (rank === 1) return '吃鸡！天下归一';
  if (rank <= 4) return '进入前四，可堪一战';
  return '未能突围，重整旗鼓';
}

export function historyHtml(save: SaveData): string {
  const h = [...save.profile.history].reverse();
  if (!h.length) {
    return `<div class="empty-tip">还没有战绩，先去打一局吧。</div>`;
  }
  return `<table class="history-table">
    <thead><tr><th>时间</th><th>名次</th><th>回合</th><th>难度</th><th>终局阵容</th></tr></thead>
    <tbody>
      ${h
        .map((e) => {
          const date = new Date(e.date);
          const ds = Number.isNaN(date.getTime())
            ? e.date
            : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
                date.getDate()
              ).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(
                date.getMinutes()
              ).padStart(2, '0')}`;
          const comp = e.comp
            .map((id) => UNIT_MAP[id]?.name ?? id)
            .join('、');
          return `<tr class="${e.rank === 1 ? 'win-row' : ''}">
            <td>${ds}</td>
            <td><b>第 ${e.rank} 名</b></td>
            <td>${e.rounds}</td>
            <td>${DIFFICULTY_NAMES[e.difficulty] ?? e.difficulty}</td>
            <td class="comp-cell-text">${esc(comp || '—')}</td>
          </tr>`;
        })
        .join('')}
    </tbody>
  </table>`;
}

export function codexHtml(save: SaveData): string {
  const unlocked = new Set(save.profile.unlockedUnitIds);
  return UNIT_LIST.map((def) => {
    const isOpen = unlocked.has(def.id);
    const stat = save.profile.statsByUnit[def.id];
    const costColor = COST_COLORS[def.cost];
    const fc = FACTION_COLORS[def.faction];
    if (!isOpen) {
      return `<div class="codex-card locked">
        <div class="codex-top"><span class="cost-dot" style="background:${costColor}">${def.cost}</span><b class="codex-name">${esc(def.name)}</b><span class="codex-locked">未解锁</span></div>
        <img class="codex-silhouette codex-silhouette-img" src="${avatarUrl(def.id)}" alt="" />
        <div class="codex-hint">在商店首次购买后解锁图鉴</div>
      </div>`;
    }
    return `<div class="codex-card open" style="--fc:${fc};--cc:${costColor}">
      <div class="codex-top"><span class="cost-dot" style="background:${costColor}">${def.cost}</span><b class="codex-name">${esc(def.name)}</b><span class="codex-tags"><i style="color:${fc}">${FACTION_NAMES[def.faction]}</i><i>${CLASS_NAMES[def.class]}</i></span></div>
      <button class="codex-avatar-btn" type="button" data-unit-detail="${def.id}" aria-label="查看 ${esc(def.name)} 全身立绘">
        <img class="codex-avatar" src="${avatarUrl(def.id)}" alt="" />
        <span class="codex-avatar-tip">查看立绘</span>
      </button>
      <div class="codex-stats">
        <span>生命 ${def.hp}</span><span>攻击 ${def.atk}</span><span>攻速 ${def.as.toFixed(2)}</span>
        <span>护甲 ${def.armor}</span><span>魔抗 ${def.mr}</span><span>射程 ${def.range}</span>
        <span>法力 ${def.manaStart}/${def.manaMax}</span>
      </div>
      <div class="codex-skill"><b>${esc(def.skill.name)}</b>：${esc(def.skill.desc)}</div>
      <div class="codex-meta">购买 ${stat?.purchases ?? 0} 次 · 最高 ${stat?.maxStar ?? 1}★</div>
    </div>`;
  }).join('');
}

/** 武将详情弹窗：全身立绘 + 属性技能 + 专属装备立绘与效果 */
export function unitDetailModalHtml(defId: string): string {
  const def = UNIT_MAP[defId];
  if (!def) return '';
  const weapon = getExclusiveWeaponForUnit(defId);
  const costColor = COST_COLORS[def.cost] ?? '#9aa7b5';
  const fc = FACTION_COLORS[def.faction] ?? '#888';
  const weaponBlock = weapon
    ? `<div class="codex-weapon-block" style="--rarity:${WEAPON_RARITY_COLORS[weapon.rarity]}">
        <div class="codex-weapon-head">
          <span class="codex-weapon-art">
            <img src="${weaponArtUrl(weapon.artKey)}" alt="" loading="lazy" draggable="false" onerror="this.style.display='none'" />
          </span>
          <span class="codex-weapon-title">
            <b>${esc(weapon.name)}</b>
            <small style="color:${WEAPON_RARITY_COLORS[weapon.rarity]}">${WEAPON_RARITY_NAMES[weapon.rarity]} · ${esc(weapon.type)} · ${weaponShopPrice(weapon)} 金</small>
            <small class="codex-weapon-stats">${esc(weaponStatsText(weapon))}</small>
          </span>
        </div>
        <div class="codex-weapon-effect"><b>${esc(weapon.exclusiveEffect.name)}</b>：${esc(weapon.exclusiveEffect.desc)}</div>
        <div class="codex-weapon-lore">${esc(weapon.lore ?? '')}</div>
      </div>`
    : '';
  return `<div class="codex-modal-backdrop" data-codex-backdrop="1">
    <div class="modal codex-detail-modal" role="dialog" aria-modal="true" aria-label="${esc(def.name)} 详情">
      <div class="codex-detail-head">
        <div class="codex-detail-title">
          <span class="cost-dot" style="background:${costColor}">${def.cost}</span>
          <b style="color:#fff8e6">${esc(def.name)}</b>
          <span class="codex-detail-tags"><i style="color:${fc}">${FACTION_NAMES[def.faction]}</i><i>${CLASS_NAMES[def.class]}</i></span>
        </div>
        <button class="btn tiny" type="button" data-close-unit-detail>关闭</button>
      </div>
      <div class="codex-detail-body">
        <div class="codex-detail-portrait">
          <img class="codex-detail-portrait-img" src="${portraitUrl(defId)}" alt="${esc(def.name)} 全身立绘" loading="lazy" draggable="false" onerror="this.style.display='none'; if (this.nextElementSibling) this.nextElementSibling.style.display='flex'" />
          <span class="codex-detail-portrait-ph">${esc(def.name)}</span>
        </div>
        <div class="codex-detail-info">
          <div class="codex-detail-stats">
            <span>生命 <b>${def.hp}</b></span><span>攻击 <b>${def.atk}</b></span><span>攻速 <b>${def.as.toFixed(2)}</b></span>
            <span>护甲 <b>${def.armor}</b></span><span>魔抗 <b>${def.mr}</b></span><span>射程 <b>${def.range}</b></span>
            <span>法力 <b>${def.manaStart}/${def.manaMax}</b></span>
          </div>
          <div class="codex-detail-skill"><b>${esc(def.skill.name)}</b>：${esc(def.skill.desc)}</div>
          ${weaponBlock}
        </div>
      </div>
      <div class="codex-detail-foot">点击背景或按 Esc 关闭</div>
    </div>
  </div>`;
}

/** 图鉴·装备页：列出 20 件专属武器的立绘、属性、专属效果与演义依据 */
export function weaponsCodexHtml(): string {
  const sorted = sortWeaponsForDisplay(WEAPON_LIST);
  return `<div class="codex-weapons">
    <div class="weapon-codex-grid">
      ${sorted
        .map((w) => {
          const rarityColor = WEAPON_RARITY_COLORS[w.rarity] ?? '#9aa7b5';
          const ownerName = getWeaponOwnerName(w);
          const art =
            w.artStatus === 'ready'
              ? `<img class="weapon-codex-art" src="${weaponArtUrl(w.artKey)}" alt="${esc(w.name)}" loading="lazy" draggable="false" onerror="this.style.display='none'; if (this.nextElementSibling) this.nextElementSibling.style.display='flex'" />`
              : '';
          return `<article class="weapon-codex-card rarity-${w.rarity}" style="--rarity:${rarityColor}">
            <header class="weapon-codex-head">
              <span class="weapon-codex-art-wrap">${art}<span class="weapon-codex-art-ph">${esc(w.name.slice(0, 1))}</span></span>
              <span class="weapon-codex-title">
                <b>${esc(w.name)}</b>
                <small class="weapon-codex-meta">${WEAPON_RARITY_NAMES[w.rarity]} · ${esc(w.type)} · ${weaponShopPrice(w)} 金</small>
                <small class="weapon-codex-owner">专属角色：${esc(ownerName)}</small>
              </span>
            </header>
            <div class="weapon-codex-stats">${esc(weaponStatsText(w))}</div>
            <div class="weapon-codex-effect"><b>${esc(w.exclusiveEffect.name)}</b>：${esc(w.exclusiveEffect.desc)}</div>
            <div class="weapon-codex-trigger">触发：${esc(w.exclusiveEffect.trigger.condition ?? '装备者为专属角色')}</div>
            <div class="weapon-codex-desc">${esc(w.description)}</div>
            ${w.lore ? `<div class="weapon-codex-lore">${esc(w.lore)}</div>` : ''}
          </article>`;
        })
        .join('')}
    </div>
    <div class="codex-note">装备初始不会自动装备；在商店刷新后购买（每件限购 1 次），再于准备阶段装备给任意角色。仅专属角色装备自己的专属武器时触发专属效果。</div>
  </div>`;
}

/** 图鉴·羁绊效果页：列出全部羁绊的各档位效果 */
export function traitsCodexHtml(): string {
  const groups: { kind: 'faction' | 'class'; label: string }[] = [
    { kind: 'faction', label: '阵营羁绊' },
    { kind: 'class', label: '职业羁绊' },
  ];
  return `<div class="codex-traits">
    ${groups
      .map((g) => {
        const items = TRAIT_LIST.filter((t) => t.kind === g.kind);
        return `<section class="trait-codex-group">
          <h3 class="codex-section-title">${g.label}</h3>
          <div class="trait-codex-grid">
            ${items
              .map(
                (t) => `<article class="trait-codex-card">
                  <header class="trait-codex-head">
                    <img class="trait-codex-icon" src="${emblemUrl(t.id)}" alt="" />
                    <b class="trait-codex-name">${esc(t.name)}</b>
                    <span class="trait-codex-kind">${g.label}</span>
                  </header>
                  <ul class="trait-codex-tiers">
                    ${t.thresholds
                      .map(
                        (th, i) =>
                          `<li><span class="tier-th">${th} 人</span><span class="tier-desc">${esc(t.desc[i] ?? '')}</span></li>`
                      )
                      .join('')}
                  </ul>
                </article>`
              )
              .join('')}
          </div>
        </section>`;
      })
      .join('')}
    <div class="codex-note">仅对拥有该羁绊的上阵武将生效，同名武将只计 1 次；达到人数门槛激活最高档位。</div>
  </div>`;
}

/** 图鉴·奇遇效果页：列出全部奇遇事件 */
export function eventsCodexHtml(): string {
  return `<div class="codex-events">
    <h3 class="codex-section-title">奇遇事件</h3>
    <div class="event-codex-grid">
      ${EVENT_DEFS.map(
        (ev) => `<article class="event-codex-card">
          <img class="event-codex-art" src="${cardUrl(ev.id)}" alt="" />
          <div class="event-codex-body">
            <b class="event-codex-name">${esc(ev.name)}</b>
            <p class="event-codex-desc">${esc(ev.desc)}</p>
          </div>
        </article>`
      ).join('')}
    </div>
    <div class="codex-note">奇遇事件每 5 回合（非强化回合）结算后触发三选一，选择一项立即生效。</div>
  </div>`;
}

export function unitCellTitle(defId: string, star: number): string {
  return `${UNIT_MAP[defId]?.name ?? defId} ${'★'.repeat(star)}`;
}

export function sellHintText(unit: UnitInstance | null): string {
  if (!unit) return '';
  const def = UNIT_MAP[unit.defId];
  const mult = unit.star === 1 ? 1 : unit.star === 2 ? 3 : 9;
  return `出售 ${def.name}（+${def.cost * mult} 金）`;
}

// ---------- 新一轮玩法扩展的 UI 片段 ----------

/** 准备阶段的对手预告：显示本轮对手与其场上阵容 */
export function upcomingOpponentHtml(state: GameState): string {
  const pairs = state.upcomingPairs;
  if (!pairs) return '';
  const pair = pairs.find((p) => p.a === 0 || p.b === 0);
  if (!pair) return '';
  if (pair.b === -1) {
    return `<div class="upcoming-card bye"><span class="up-label">本轮轮空</span><small>不战而胜：不计败场并 +1 胜场金</small></div>`;
  }
  const oppId = pair.a === 0 ? pair.b : pair.a;
  const opp = state.players[oppId];
  if (!opp) return '';
  const units = opp.board.filter((u): u is UnitInstance => !!u);
  const list = units
    .map((u) => {
      const def = UNIT_MAP[u.defId];
      if (!def) return '';
      return `<span class="up-chip" style="--fc:${FACTION_COLORS[def.faction]}">${esc(def.name)}${
        u.star > 1 ? '★'.repeat(u.star) : ''
      }</span>`;
    })
    .join('');
  return `<div class="upcoming-card">
    <span class="up-label">本轮对手</span>
    <b class="up-name">${esc(opp.name)}</b>
    <small>${opp.hp} HP · 场上 ${units.length} 人</small>
    <div class="up-units">${list || '<span class="dim">空场</span>'}</div>
  </div>`;
}

/** 战后统计：我方最高输出 / 最高承伤 */
export function battleStatsHtml(battle: BattleResult | null): string {
  if (!battle || !battle.events.length) return '';
  const dealt = new Map<number, number>();
  const taken = new Map<number, number>();
  for (const e of battle.events) {
    if (e.type !== 'damage') continue;
    const v = e.value ?? 0;
    if (e.srcUid !== undefined) dealt.set(e.srcUid, (dealt.get(e.srcUid) ?? 0) + v);
    if (e.dstUid !== undefined) taken.set(e.dstUid, (taken.get(e.dstUid) ?? 0) + v);
  }
  const info = new Map(battle.initial.map((u) => [u.uid, u]));
  const top = (map: Map<number, number>, team: 0 | 1) => {
    let bestUid = -1;
    let bestVal = 0;
    for (const [uid, v] of map) {
      const u = info.get(uid);
      if (!u || u.team !== team) continue;
      if (v > bestVal) {
        bestVal = v;
        bestUid = uid;
      }
    }
    if (bestUid < 0) return null;
    const u = info.get(bestUid)!;
    return { name: UNIT_MAP[u.defId]?.name ?? u.defId, val: Math.round(bestVal) };
  };
  const topDealt = top(dealt, 0);
  const topTaken = top(taken, 0);
  if (!topDealt && !topTaken) return '';
  return `<div class="battle-stats">
    ${topDealt ? `<span>最高输出 <b>${esc(topDealt.name)} ${topDealt.val}</b></span>` : ''}
    ${topTaken ? `<span>最高承伤 <b>${esc(topTaken.name)} ${topTaken.val}</b></span>` : ''}
  </div>`;
}

/** 起手三选一：2 费武将或强化 */
export function openingModalHtml(choices: OpeningChoice[]): string {
  return `<div class="modal augment-modal opening-modal">
    <h2>起手三选一</h2>
    <p class="modal-sub">选择你的开局：一名 2 费武将直接入队（进备战席），或获得一个强化</p>
    <div class="augment-cards">
      ${choices
        .map((c, idx) => {
          if (c.kind === 'augment') {
            const a = AUGMENT_MAP[c.id];
            if (!a) return '';
            return `<button class="augment-card rarity-${a.rarity}" data-opening="${idx}">
              <span class="rarity-bar" style="background:${AUGMENT_RARITY_COLORS[a.rarity]}"></span>
              <span class="rarity-label">${a.rarity === 'rare' ? '稀有强化' : '普通强化'}</span>
              <img class="aug-art" src="${cardUrl(a.id)}" alt="" />
              <strong class="aug-title">${esc(a.name)}</strong>
              <span class="aug-desc">${esc(a.desc)}</span>
            </button>`;
          }
          const def = UNIT_MAP[c.id];
          if (!def) return '';
          const fc = FACTION_COLORS[def.faction];
          const cc = COST_COLORS[def.cost];
          return `<button class="augment-card opening-unit" style="--fc:${fc};--cc:${cc}" data-opening="${idx}">
            <span class="rarity-bar" style="background:${cc}"></span>
            <span class="rarity-label" style="color:${fc}">${FACTION_NAMES[def.faction]} · ${CLASS_NAMES[def.class]} · ${def.cost} 费</span>
            <img class="aug-open-avatar" src="${avatarUrl(c.id)}" alt="" />
            <strong class="aug-title">${esc(def.name)}</strong>
            <span class="aug-desc"><b>${esc(def.skill.name)}</b>：${esc(def.skill.desc)}</span>
          </button>`;
        })
        .join('')}
    </div>
  </div>`;
}

/** 奇遇事件三选一 */
export function eventModalHtml(choices: string[]): string {
  return `<div class="modal augment-modal event-modal">
    <h2>奇遇 · 三选一</h2>
    <p class="modal-sub">每 5 回合的机缘：选择一项立即生效</p>
    <div class="augment-cards">
      ${choices
        .map((id) => {
          const ev = EVENT_MAP[id];
          if (!ev) return '';
          return `<button class="augment-card rarity-event" data-event="${id}">
            <span class="rarity-bar" style="background:#6fb7c9"></span>
            <span class="rarity-label" style="color:#6fb7c9">奇遇事件</span>
            <img class="aug-art" src="${cardUrl(id)}" alt="" />
            <strong class="aug-title">${esc(ev.name)}</strong>
            <span class="aug-desc">${esc(ev.desc)}</span>
          </button>`;
        })
        .join('')}
    </div>
  </div>`;
}

export const CODEX_TITLES: { need: number; title: string }[] = [
  { need: 0, title: '无名小卒' },
  { need: 5, title: '初识群英' },
  { need: 10, title: '博闻强识' },
  { need: 15, title: '胸有成竹' },
  { need: 20, title: '天下归心' },
];

export function codexTitle(unlocked: number): string {
  let title = CODEX_TITLES[0].title;
  for (const m of CODEX_TITLES) {
    if (unlocked >= m.need) title = m.title;
  }
  return title;
}

/** 图鉴奖励：每解锁 5 个武将，每局起始金币 +1（最多 +4） */
export function codexBonusGold(unlocked: number): number {
  return Math.min(4, Math.floor(unlocked / 5));
}

export interface PortraitScreenOpts {
  victory: boolean;
  rank: number;
  rounds: number;
  /** 对局中上场（棋盘上）的角色，按棋盘顺序 */
  units: { defId: string; star: number }[];
}

/**
 * 对局结束的立绘展示界面（先于结算数据界面出现，点击任意处继续）。
 * 立绘文件约定：public/assets/pixel/portraits/<defId>.png；缺图时自动回退为占位卡片。
 */
export function portraitScreenHtml(o: PortraitScreenOpts): string {
  const cards = o.units.length
    ? o.units
        .map((u, idx) => {
          const def = UNIT_MAP[u.defId];
          if (!def) return '';
          const fc = FACTION_COLORS[def.faction] ?? '#888';
          const cc = COST_COLORS[def.cost] ?? '#9aa7b5';
          const name = esc(def.name);
          const mark = name.slice(0, 1);
          return `<div class="portrait-card" style="--fc:${fc};--cc:${cc};--i:${idx}">
            <div class="portrait-frame">
              <div class="portrait-ph">
                <span class="portrait-ph-mark">${mark}</span>
                <span class="portrait-ph-sub">${FACTION_NAMES[def.faction] ?? ''} · ${CLASS_NAMES[def.class] ?? ''}</span>
                <span class="portrait-ph-tip">立绘待补</span>
              </div>
              <img class="portrait-img" src="${portraitUrl(def.id)}" alt="${name}" draggable="false" onerror="this.style.display='none'" />
              <span class="portrait-star">${'★'.repeat(u.star)}</span>
              <span class="portrait-cost">${def.cost}</span>
            </div>
            <div class="portrait-name">${name}</div>
          </div>`;
        })
        .join('')
    : `<div class="portrait-empty">场上无武将</div>`;
  return `<div class="screen portrait-screen ${o.victory ? 'victory' : 'defeat'}" id="portraitScreen" role="button" aria-label="点击任意处查看结算数据">
    <div class="portrait-head">
      <div class="portrait-verdict">${o.victory ? '胜 利' : '惜 败'}</div>
      <div class="portrait-sub">${
        o.victory ? '天下归一 · 吃鸡！' : `第 ${o.rank} 名 · 止步第 ${o.rounds} 回合`
      }</div>
    </div>
    <div class="portrait-row">${cards}</div>
    <div class="portrait-hint">点击任意处查看结算数据 ▸</div>
    <div id="tooltip" class="tooltip hidden"></div>
  </div>`;
}

export { REFRESH_COST };
