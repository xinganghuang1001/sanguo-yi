import './style.css';
import '@fontsource/fusion-pixel-12px-proportional-sc';
import { MAX_LEVEL, PREPARE_SECONDS, PREPARE_SECONDS_MAX, PREPARE_SECONDS_MIN, UNIT_LIST, UNIT_MAP, WEAPON_LIST } from './core/content';
import {
  autoEquipWeapons,
  describeShopSlot,
  equipWeaponAt,
  getOwnedWeapons,
  getWeaponById,
  idleOwnedWeapons,
  unequipWeaponAt,
} from './core/equipment';import { DIFFICULTY_ORDER, DIFFICULTY_PRESETS, normalizeDifficulty } from './core/difficulty';
import {
  INCOME_PER_ROUND_DEFAULT,
  INCOME_PER_ROUND_MAX,
  INCOME_PER_ROUND_MIN,
  INITIAL_GOLD_DEFAULT,
  INITIAL_GOLD_MAX,
  INITIAL_GOLD_MIN,
  XP_PER_ROUND_DEFAULT,
  XP_PER_ROUND_MAX,
  XP_PER_ROUND_MIN,
  clampLossBase,
  interestFor,
  resolvePlayerNumbers,
  streakBonusFor,
  xpNeeded,
} from './core/economy';
import {
  continueAfterSettle,
  createGame,
  finishPrepare,
  pickAugment,
  pickEvent,
  pickOpening,
} from './core/game';
import {
  autoDeploy,
  buyUnit,
  buyXp,
  moveUnit,
  refreshShop,
  sellUnit,
  toggleShopLock,
  starUpHint,
} from './core/shop';
import type { UnitLocation } from './core/shop';
import type { Difficulty, GameState, PlayerState, UnitInstance } from './core/types';
import { BattleReplay, BoardRenderer } from './render/board';
import { bindKeyboard, BoardInput } from './render/input';
import { bgm, setSfxEnabled, setSfxVolume, sfx } from './render/audio';
import { SCENE_URLS, avatarUrl, preloadImages, resultUrl, weaponArtUrl } from './render/assets';
import {
  DIFFICULTY_HINTS,
  DIFFICULTY_NAMES,
  augmentListHtml,
  augmentModalHtml,
  augmentTooltipHtml,
  codexBonusGold,
  codexHtml,
  codexTitle,
  compTokensHtml,
  equipmentModalHtml,
  esc,
  eventModalHtml,
  eventsCodexHtml,
  historyHtml,
  openingModalHtml,
  playerBoardUnits,
  portraitScreenHtml,
  resultRankText,
  sellHintText,
  settleOverlayHtml,
  shopCardHtml,
  standingsHtml,
  traitTooltipHtml,
  traitsCodexHtml,
  traitsPanelHtml,
  storyBondsCodexHtml,
  storyBondDetailModalHtml,
  storyBondsPanelHtml,
  storyBondTooltipHtml,
  unitStatsTooltipHtml,
  unitDetailModalHtml,
  upcomingOpponentHtml,
  weaponBagHtml,
  weaponsCodexHtml,
  weaponTooltipHtml,
} from './render/ui';
import {
  loadSave,
  recordBattleResult,
  recordPurchase,
  recordUnitStar,
  saveSave,
} from './save/storage';
import { TUTORIAL_STEPS } from './tutorial';
import type { TutorialPhase } from './tutorial';

const app = document.getElementById('app') as HTMLDivElement;

let save = loadSave();
let screen: 'title' | 'game' | 'codex' | 'history' = 'title';
let difficulty: Difficulty = normalizeDifficulty(save.settings.difficulty);
let titleSettingsOpen = false;
let titleNumbersOpen = false;
let numbersError = '';
let numbersSavedTip = '';
let numbersDraft: NumbersDraft | null = null;
let game: GameState | null = null;
let selected: UnitLocation | null = null;
let hover: UnitLocation | null = null;
const hoverClient = { x: 0, y: 0 };
let dragGhost: { defId: string; star: number; lx: number; ly: number } | null = null;
let boardRenderer: BoardRenderer | null = null;
let replay: BattleReplay | null = null;
let boardInput: BoardInput | null = null;
let prepareTimer: number | null = null;
let prepareDeadline = 0;
let settleTimer: number | null = null;
let toastTimer: number | null = null;
let xpHoldDelay: number | null = null;
let xpHoldRepeat: number | null = null;
let gameOverRecorded = false;
let overlayMode: 'none' | 'settle' | 'augment' | 'event' | 'settings' | 'opening' | 'equip' = 'none';
let equipLoc: UnitLocation | null = null;
let resultStage: 'portrait' | 'data' | null = null;
let settingsPausedReplay = false;
let pausedRemainingMs: number | null = null;
let startNotes: string[] = [];
let lastPointerType = 'mouse';
let codexTab: 'units' | 'traits' | 'events' | 'weapons' | 'bonds' = 'units';
let tutorialActive = false;
let tutorialStepIndex = 0;
let tutorialLayer: HTMLDivElement | null = null;
let tutorialTargetEls: HTMLElement[] = [];
let tutorialLayoutRaf: number | null = null;

// ---------- 通用小工具 ----------

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function setText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function toast(msg: string | undefined, variant: '' | 'fusion' = ''): void {
  if (!msg) return;
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show ${variant}`.trim();
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(
    () => {
      el.className = 'toast';
      toastTimer = null;
    },
    variant === 'fusion' ? 1900 : 1600
  );
}

function showTooltip(html: string, x: number, y: number): void {
  const tt = document.getElementById('tooltip');
  if (!tt) return;
  if (!html) {
    hideTooltip();
    return;
  }
  tt.innerHTML = html;
  const touch = lastPointerType === 'touch';
  tt.classList.toggle('touch', touch);
  tt.classList.remove('hidden');
  if (touch) {
    // 触摸端：固定在屏幕底部展示，由 CSS .tooltip.touch 控制位置，点任意处关闭
    tt.style.left = '';
    tt.style.top = '';
    return;
  }
  const rect = tt.getBoundingClientRect();
  let left = x + 16;
  let top = y + 16;
  if (left + rect.width > window.innerWidth - 8) left = Math.max(8, x - rect.width - 16);
  if (top + rect.height > window.innerHeight - 8) top = Math.max(8, y - rect.height - 16);
  tt.style.left = `${left}px`;
  tt.style.top = `${top}px`;
}

function positionTooltip(x: number, y: number): void {
  const tt = document.getElementById('tooltip');
  if (!tt || tt.classList.contains('hidden')) return;
  if (tt.classList.contains('touch')) return;
  const rect = tt.getBoundingClientRect();
  let left = x + 16;
  let top = y + 16;
  if (left + rect.width > window.innerWidth - 8) left = Math.max(8, x - rect.width - 16);
  if (top + rect.height > window.innerHeight - 8) top = Math.max(8, y - rect.height - 16);
  tt.style.left = `${left}px`;
  tt.style.top = `${top}px`;
}

function hideTooltip(): void {
  const tt = document.getElementById('tooltip');
  if (tt) tt.classList.add('hidden');
}

function boardTooltipHtml(u: UnitInstance): string {
  let html = unitStatsTooltipHtml(u.defId, u.star);
  const weapon = getWeaponById(u.weaponId);
  if (weapon) html += weaponTooltipHtml(weapon, u.defId);
  if (game) {
    const hint = starUpHint(game.players[0], u.defId);
    if (hint) html += `<div class="tt-note tt-hint">${esc(hint)}</div>`;
  }
  return html;
}

/** 商店卡片对应的武将 / 装备信息卡内容（桌面端悬停与手机端长按共用） */
function shopCardTooltipHtml(slot: string): string {
  const view = describeShopSlot(slot);
  if (view.kind === 'weapon') {
    return weaponTooltipHtml(view.weapon) + `<div class="tt-note tt-hint">售价 ${view.price} 金 · 每件限购 1 次，购买后进入装备背包</div>`;
  }
  if (view.kind !== 'unit') return '';
  const defId = view.defId;
  let html = unitStatsTooltipHtml(defId, 1);
  if (game && game.phase === 'prepare') {
    const hint = starUpHint(game.players[0], defId);
    if (hint) html += `<div class="tt-note tt-hint">${esc(hint)}</div>`;
  }
  return html;
}

// ---------- 计时器 ----------

function stopPrepareTimer(): void {
  if (prepareTimer !== null) {
    window.clearInterval(prepareTimer);
    prepareTimer = null;
  }
}

function stopXpHold(): void {
  if (xpHoldDelay !== null) {
    window.clearTimeout(xpHoldDelay);
    xpHoldDelay = null;
  }
  if (xpHoldRepeat !== null) {
    window.clearInterval(xpHoldRepeat);
    xpHoldRepeat = null;
  }
}

function clearSettleTimer(): void {
  if (settleTimer !== null) {
    window.clearTimeout(settleTimer);
    settleTimer = null;
  }
}

function stopAllTimers(): void {
  stopPrepareTimer();
  clearSettleTimer();
  stopXpHold();
}

function updateTimerText(): void {
  const el = document.getElementById('timer');
  if (!el) return;
  if (!game || game.phase !== 'prepare') {
    el.textContent = '';
    return;
  }
  // 弹窗暂停（设置 / 装备）期间计时器已停止，显示暂停时剩余时间，避免沿用旧截止时间继续倒数
  const remainingMs =
    prepareTimer === null && pausedRemainingMs !== null
      ? pausedRemainingMs
      : prepareDeadline - Date.now();
  const left = Math.max(0, Math.ceil(remainingMs / 1000));
  el.textContent = `${left}s`;
  el.classList.toggle('low', left <= 5);
}

function prepareMsFromSettings(): number {
  const raw = Number(save.settings.prepareSeconds);
  const sec = Number.isFinite(raw)
    ? Math.max(PREPARE_SECONDS_MIN, Math.min(PREPARE_SECONDS_MAX, Math.round(raw)))
    : PREPARE_SECONDS;
  return sec * 1000;
}

function startPrepareTimer(ms: number = PREPARE_SECONDS * 1000): void {
  stopPrepareTimer();
  prepareDeadline = Date.now() + ms;
  updateTimerText();
  prepareTimer = window.setInterval(() => {
    updateTimerText();
    if (Date.now() >= prepareDeadline) {
      stopPrepareTimer();
      if (game && game.phase === 'prepare') onReady();
    }
  }, 200);
}

function resumePrepareTimer(ms: number): void {
  startPrepareTimer(Math.max(1000, ms));
}

// ---------- 标题 / 设置 / 图鉴 / 战绩 ----------

function lossBaseHint(v: number): string {
  if (v <= 4) return '超长局，可能拖到 25 回合以上';
  if (v <= 7) return '偏慢节奏';
  if (v <= 11) return '标准节奏，约 18–22 回合';
  if (v <= 15) return '快节奏，约 16–18 回合';
  return '极快节奏，约 15 回合左右';
}

function settingsBodyHtml(): string {
  const s = save.settings;
  const lb = clampLossBase(s.lossBase);
  return `
    <div class="set-row static"><span>默认战斗速度</span><button class="set-toggle" data-set="speed"><b>${s.speed === 2 ? '2x' : '1x'}</b>（点击切换）</button></div>
    <div class="set-row static"><span>伤害飘字</span><button class="set-toggle" data-set="dmg"><b>${s.damageNumbers ? '开' : '关'}</b>（点击切换）</button></div>
    <div class="set-row static slider-row">
      <span>准备阶段时长<small class="set-sub">下一回合生效</small></span>
      <span class="slider-wrap">
        <input class="set-slider" type="range" min="${PREPARE_SECONDS_MIN}" max="${PREPARE_SECONDS_MAX}" step="1" value="${s.prepareSeconds}" data-range="prepareSeconds" aria-label="准备阶段时长（秒）" />
        <b class="range-val">${s.prepareSeconds} 秒</b>
      </span>
    </div>
    <div class="set-row static"><span>音效</span><button class="set-toggle" data-set="sound"><b>${s.sound ? '开' : '关'}</b>（点击切换）</button></div>
    <div class="set-row static slider-row">
      <span>音效音量</span>
      <span class="slider-wrap">
        <input class="set-slider" type="range" min="0" max="100" step="1" value="${s.sfxVolume}" data-range="sfxVolume" aria-label="音效音量" />
        <b class="range-val">${s.sfxVolume}</b>
      </span>
    </div>
    <div class="set-row static slider-row">
      <span>BGM 音量</span>
      <span class="slider-wrap">
        <input class="set-slider" type="range" min="0" max="100" step="1" value="${s.bgmVolume}" data-range="bgmVolume" aria-label="BGM 音量" />
        <b class="range-val">${s.bgmVolume}</b>
      </span>
    </div>
    <div class="set-row static"><span>BGM 静音</span><button class="set-toggle" data-set="bgmMuted"><b>${s.bgmMuted ? '已静音' : '未静音'}</b>（点击切换）</button></div>
    <div class="set-row static">
      <span>战败基础扣血<small class="set-sub">决定对局时长</small></span>
      <span class="stepper">
        <button class="step-btn" data-set="lossBase-" aria-label="减少基础扣血">−</button>
        <b class="step-val">${lb}</b>
        <button class="step-btn" data-set="lossBase+" aria-label="增加基础扣血">+</button>
      </span>
    </div>
    <div class="set-note">当前基础扣血 ${lb}：${lossBaseHint(lb)}（范围 2–20，数值越大对局越短）。<br>战败扣血 = 基础扣血 + 对手存活数 + 对手 2★以上数量。</div>
    <div class="set-note">准备阶段时长可调 10–${PREPARE_SECONDS_MAX} 秒（下一回合起生效）；拖动音量滑块即时生效，BGM 可在各界面平滑切换。</div>
    <div class="set-note">对局中途刷新页面视为弃局；图鉴 / 战绩 / 设置保存在浏览器本地。</div>`;
}

function renderSettingsPanel(): void {
  const panel = document.getElementById('settingsPanel');
  if (!panel) return;
  panel.innerHTML = settingsBodyHtml();
}

function applySettingChange(key: string): void {
  if (key === 'speed') save.settings.speed = save.settings.speed === 2 ? 1 : 2;
  else if (key === 'dmg') save.settings.damageNumbers = !save.settings.damageNumbers;
  else if (key === 'sound') {
    save.settings.sound = !save.settings.sound;
    setSfxEnabled(save.settings.sound);
  } else if (key === 'bgmMuted') {
    save.settings.bgmMuted = !save.settings.bgmMuted;
    bgm.setMuted(save.settings.bgmMuted);
  } else if (key === 'lossBase-') save.settings.lossBase = clampLossBase(save.settings.lossBase - 1);
  else if (key === 'lossBase+') save.settings.lossBase = clampLossBase(save.settings.lossBase + 1);
  else return;
  saveSave(save);
  sfx('click');
  // 对局内修改：立即对当前对局生效（从下一场战斗结算起按新值扣血）
  if (game && screen === 'game') game.lossBase = clampLossBase(save.settings.lossBase);
  const titlePanel = document.getElementById('settingsPanel');
  if (titlePanel && !titlePanel.classList.contains('hidden')) titlePanel.innerHTML = settingsBodyHtml();
  const gameBody = document.getElementById('gameSettingsBody');
  if (gameBody) gameBody.innerHTML = settingsBodyHtml();
}

/** 滑动条设置：拖动时即时生效并保存（不重渲染面板，避免打断拖动） */
function applyRangeSetting(key: string, rawValue: number, inputEl: HTMLInputElement): void {
  if (!Number.isFinite(rawValue)) return;
  const v = Math.round(rawValue);
  if (key === 'prepareSeconds') {
    save.settings.prepareSeconds = Math.max(PREPARE_SECONDS_MIN, Math.min(PREPARE_SECONDS_MAX, v));
  } else if (key === 'sfxVolume') {
    save.settings.sfxVolume = Math.max(0, Math.min(100, v));
    setSfxVolume(save.settings.sfxVolume);
  } else if (key === 'bgmVolume') {
    save.settings.bgmVolume = Math.max(0, Math.min(100, v));
    bgm.setVolume(save.settings.bgmVolume);
  } else {
    return;
  }
  const wrap = inputEl.closest('.slider-wrap');
  const valEl = wrap ? (wrap.querySelector('.range-val') as HTMLElement | null) : null;
  if (valEl) {
    if (key === 'prepareSeconds') valEl.textContent = `${save.settings.prepareSeconds} 秒`;
    else if (key === 'sfxVolume') valEl.textContent = String(save.settings.sfxVolume);
    else valEl.textContent = String(save.settings.bgmVolume);
  }
  saveSave(save);
}

function handleRangeEvent(e: Event): void {
  const el = e.target as HTMLElement | null;
  if (!el || typeof el.matches !== 'function' || !el.matches('input.set-slider')) return;
  const key = el.getAttribute('data-range') ?? '';
  const input = el as HTMLInputElement;
  if (e.type === 'input') {
    applyRangeSetting(key, Number(input.value), input);
  } else if (e.type === 'change' && key === 'sfxVolume') {
    // 松开滑块时试听一声（此时音量已生效）
    sfx('click');
  }
}

function openGameSettings(): void {
  if (!game || screen !== 'game' || overlayMode !== 'none') return;
  if (game.phase !== 'prepare' && game.phase !== 'battle') return;
  // 打开游戏设置即自动暂停当前对局（准备倒计时 / 战斗回放），关闭后继续
  settingsPausedReplay = false;
  if (game.phase === 'prepare') {
    pausedRemainingMs = Math.max(0, prepareDeadline - Date.now());
    stopPrepareTimer();
    stopXpHold();
  } else {
    pausedRemainingMs = null;
    if (replay && replay.isActive && !replay.isPaused) {
      replay.pause();
      settingsPausedReplay = true;
    }
  }
  overlayMode = 'settings';
  const overlay = document.getElementById('overlay');
  if (!overlay) return;
  overlay.innerHTML = `<div class="modal settings-modal">
    <h2>设置 · 已自动暂停</h2>
    <p class="modal-sub">${
      game.phase === 'prepare'
        ? '打开设置已自动暂停准备倒计时，关闭后继续；'
        : '打开设置已自动暂停战斗回放，关闭后继续；'
    }基础扣血下一场战斗结算起生效，准备阶段时长下一回合起生效</p>
    <div id="gameSettingsBody" class="settings-panel inline">${settingsBodyHtml()}</div>
    <div class="settings-actions">
      <button class="btn danger" id="btnBackToMenu" title="放弃当前对局并返回标题页（对局进度不保存）">返回菜单</button>
      <button class="btn primary" id="btnCloseSettings">继续游戏 <small>空格</small></button>
    </div>
  </div>`;
  overlay.classList.remove('hidden');
  updateAll();
  syncTutorial();
}

function closeGameSettings(): void {
  if (overlayMode !== 'settings') return;
  overlayMode = 'none';
  hideOverlay();
  if (settingsPausedReplay && replay && replay.isActive) {
    replay.resume();
  }
  settingsPausedReplay = false;
  if (game && game.phase === 'prepare') {
    const remain = pausedRemainingMs ?? PREPARE_SECONDS * 1000;
    pausedRemainingMs = null;
    resumePrepareTimer(remain);
  }
  syncTutorial();
}

// ---------- 返回菜单 ----------

function backToMenu(): void {
  overlayMode = 'none';
  resultStage = null;
  settingsPausedReplay = false;
  renderTitle();
}

function renderTitle(): void {
  stopAllTimers();
  if (replay) {
    replay.stop();
    replay = null;
  }
  if (boardInput) {
    boardInput.destroy();
    boardInput = null;
  }
  boardRenderer = null;
  game = null;
  selected = null;
  hover = null;
  dragGhost = null;
  equipLoc = null;
  overlayMode = 'none';
  resultStage = null;
  settingsPausedReplay = false;
  screen = 'title';
  bgm.setScene('title');
  const p = save.profile;
  const unlocked = p.unlockedUnitIds.length;
  const preset = DIFFICULTY_PRESETS[difficulty];
  const eff = effectivePlayerNumbers();
  app.innerHTML = `
  <div class="screen title-screen" style="background-image:linear-gradient(180deg, rgba(15, 12, 10, 0.55), rgba(15, 12, 10, 0.82)), url('${SCENE_URLS.title}');">
    <div class="title-hero">
      <div class="title-seal">弈</div>
      <h1>三国·弈</h1>
      <p class="tagline">用三国武将组一套 8 人阵容，在自动战斗里活到最后</p>
    </div>
    <div class="title-panel">
      <div class="diff-row">
        ${DIFFICULTY_ORDER.map(
          (d) =>
            `<button class="diff-btn ${d === difficulty ? 'on' : ''}" data-diff="${d}"><b>${DIFFICULTY_NAMES[d]}</b><small>${DIFFICULTY_HINTS[d]}</small></button>`
        ).join('')}
      </div>
      <div class="diff-summary">
        <span>本档预设：初始金币 <b>${preset.initialGold}</b> · 每回合金币 <b>+${preset.incomePerRound}</b> · 每回合经验 <b>+${preset.xpPerRound}</b> · AI 成长节奏 <b>${
          preset.aiShift === 0 ? '标准' : preset.aiShift < 0 ? `延后 ${-preset.aiShift} 回合` : `提前 ${preset.aiShift} 回合`
        }</b></span>
        <span class="diff-effective">${
          save.settings.customNumbersEnabled
            ? `玩家生效数值（自定义）：初始金币 <b>${eff.initialGold}</b> · 每回合金币 <b>+${eff.incomePerRound}</b> · 每回合经验 <b>+${eff.xpPerRound}</b>`
            : `玩家生效数值：初始金币 <b>${eff.initialGold}</b> · 每回合金币 <b>+${eff.incomePerRound}</b> · 每回合经验 <b>+${eff.xpPerRound}</b>（使用难度预设）`
        }</span>
      </div>
      <div class="title-actions">
        <button class="btn primary big" id="btnStart">开始游戏</button>
        <button class="btn big daily-btn" id="btnDaily" title="固定随机种子，每天同一起跑线">每日挑战<small>${todayStr()}</small></button>
        <button class="btn big tutorial-btn" id="btnTutorial" title="分步引导：了解核心玩法与操作">新手教程</button>
      </div>
      <div class="title-links">
        <button class="btn" id="btnCodex">图鉴</button>
        <button class="btn" id="btnHistory">战绩</button>
        <button class="btn ${titleNumbersOpen ? 'on' : ''}" id="btnNumbers">数值设置</button>
        <button class="btn" id="btnSettings">设置</button>
      </div>
      <div id="numbersPanel" class="settings-panel numbers-panel ${titleNumbersOpen ? '' : 'hidden'}"></div>
      <div id="settingsPanel" class="settings-panel ${titleSettingsOpen ? '' : 'hidden'}"></div>
    </div>
    <div class="title-profile">已对局 <b>${p.gamesPlayed}</b> 次 · 最佳名次 <b>第 ${p.bestRank} 名</b> · 图鉴 <b>${unlocked}/20</b> · 称号「<b>${codexTitle(unlocked)}</b>」</div>
    <div class="title-foot">BGM：Kevin MacLeod (incompetech.com) · CC BY 4.0 ｜ 图鉴奖励：每局起始金币 +${codexBonusGold(unlocked)}（每解锁 5 名武将 +1） · 单人 PvE 自走棋 · 本地存档</div>
    <div id="tooltip" class="tooltip hidden"></div>
  </div>`;

  app.querySelectorAll<HTMLButtonElement>('.diff-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      difficulty = normalizeDifficulty(btn.dataset.diff);
      save.settings.difficulty = difficulty;
      numbersDraft = null;
      numbersError = '';
      numbersSavedTip = '';
      saveSave(save);
      sfx('click');
      renderTitle();
    });
  });
  document.getElementById('btnStart')!.addEventListener('click', () => startNewGame(difficulty));
  document
    .getElementById('btnDaily')!
    .addEventListener('click', () => startNewGame(difficulty, `daily-${todayStr()}`));
  document.getElementById('btnTutorial')!.addEventListener('click', openTutorial);
  document.getElementById('btnCodex')!.addEventListener('click', renderCodex);
  document.getElementById('btnHistory')!.addEventListener('click', renderHistory);
  const btnSettings = document.getElementById('btnSettings')!;
  const panel = document.getElementById('settingsPanel')!;
  btnSettings.addEventListener('click', () => {
    titleSettingsOpen = !titleSettingsOpen;
    panel.classList.toggle('hidden', !titleSettingsOpen);
    if (titleSettingsOpen) renderSettingsPanel();
  });
  panel.addEventListener('click', (e) => {
    const row = (e.target as HTMLElement).closest('[data-set]');
    if (!row) return;
    applySettingChange(row.getAttribute('data-set') ?? '');
  });
  panel.addEventListener('input', handleRangeEvent);
  panel.addEventListener('change', handleRangeEvent);

  const btnNumbers = document.getElementById('btnNumbers')!;
  const numbersPanel = document.getElementById('numbersPanel')!;
  btnNumbers.addEventListener('click', () => {
    titleNumbersOpen = !titleNumbersOpen;
    numbersPanel.classList.toggle('hidden', !titleNumbersOpen);
    if (titleNumbersOpen) {
      resetNumbersDraft();
      numbersError = '';
      numbersSavedTip = '';
      renderNumbersPanel();
    }
  });
  numbersPanel.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const act = target.closest('[data-num-act]')?.getAttribute('data-num-act');
    if (!act) return;
    if (act === 'toggle') {
      const d = ensureNumbersDraft();
      d.enabled = !d.enabled;
      numbersError = '';
      numbersSavedTip = '';
      renderNumbersPanel();
    } else if (act === 'restore') {
      restoreNumbersDraft();
      numbersError = '';
      numbersSavedTip = '已恢复为当前难度的预设默认值，点击「保存并应用」生效';
      renderNumbersPanel();
    } else if (act === 'save') {
      saveNumbersFromDraft();
    }
  });
  numbersPanel.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement | null;
    if (!el || !el.matches('input.num-input')) return;
    const d = ensureNumbersDraft();
    const key = el.getAttribute('data-num') as 'initialGold' | 'incomePerRound' | 'xpPerRound' | null;
    if (!key) return;
    d[key] = el.value;
    numbersError = '';
    numbersSavedTip = '';
    updateNumbersPreview();
  });
  if (titleNumbersOpen) {
    if (!numbersDraft) resetNumbersDraft();
    renderNumbersPanel();
  }
  if (titleSettingsOpen) renderSettingsPanel();
  syncTutorial();
}

// ---------- 数值设置面板 ----------

interface NumbersDraft {
  enabled: boolean;
  initialGold: string;
  incomePerRound: string;
  xpPerRound: string;
}

function resetNumbersDraft(): void {
  // 打开面板时显示已保存的数值（首次为默认值）
  const preset = DIFFICULTY_PRESETS[difficulty];
  numbersDraft = {
    enabled: save.settings.customNumbersEnabled,
    initialGold: String(save.settings.customInitialGold ?? preset.initialGold),
    incomePerRound: String(save.settings.customIncomePerRound ?? preset.incomePerRound),
    xpPerRound: String(save.settings.customXpPerRound ?? preset.xpPerRound),
  };
}

/** 恢复默认值：回到当前难度预设，并关闭自定义覆盖 */
function restoreNumbersDraft(): void {
  const preset = DIFFICULTY_PRESETS[difficulty];
  numbersDraft = {
    enabled: false,
    initialGold: String(preset.initialGold),
    incomePerRound: String(preset.incomePerRound),
    xpPerRound: String(preset.xpPerRound),
  };
}

function ensureNumbersDraft(): NumbersDraft {
  if (!numbersDraft) resetNumbersDraft();
  return numbersDraft as NumbersDraft;
}

/** 保存后的玩家生效数值：自定义开启时覆盖预设，否则用难度预设 */
function effectivePlayerNumbers(): { initialGold: number; incomePerRound: number; xpPerRound: number } {
  const preset = DIFFICULTY_PRESETS[difficulty];
  return resolvePlayerNumbers(
    preset,
    save.settings.customNumbersEnabled
      ? {
          enabled: true,
          initialGold: save.settings.customInitialGold,
          incomePerRound: save.settings.customIncomePerRound,
          xpPerRound: save.settings.customXpPerRound,
        }
      : null
  );
}

function parseNumberField(
  raw: string,
  min: number,
  max: number,
  label: string
): { ok: true; value: number } | { ok: false; message: string } {
  const text = raw.trim();
  if (text === '') return { ok: false, message: `${label}不能为空` };
  if (!/^-?\d+$/.test(text)) return { ok: false, message: `${label}必须为整数` };
  const n = Number(text);
  if (!Number.isFinite(n)) return { ok: false, message: `${label}不是有效数字` };
  if (n < min || n > max) return { ok: false, message: `${label}需在 ${min}–${max} 之间（当前 ${n}）` };
  return { ok: true, value: n };
}

function numbersPanelHtml(): string {
  const d = ensureNumbersDraft();
  const preset = DIFFICULTY_PRESETS[difficulty];
  const diffName = DIFFICULTY_NAMES[difficulty];
  return `
    <div class="num-head">
      <b>数值设置 · 仅作用于玩家</b>
      <span class="num-sub">当前难度：${diffName}（预设：初始金币 ${preset.initialGold} / 每回合金币 +${preset.incomePerRound} / 每回合经验 +${preset.xpPerRound}）</span>
    </div>
    <div class="set-row static">
      <span>启用自定义数值<small class="set-sub">开启后覆盖当前难度预设的对应项；关闭则完全使用难度预设</small></span>
      <button class="set-toggle" data-num-act="toggle" type="button"><b>${d.enabled ? '已开启' : '未开启'}</b>（点击切换）</button>
    </div>
    <div class="num-grid ${d.enabled ? '' : 'num-disabled'}">
      <label class="num-row">
        <span>玩家初始金币<small class="num-range">范围 ${INITIAL_GOLD_MIN}–${INITIAL_GOLD_MAX}，难度预设 ${preset.initialGold}</small></span>
        <input class="num-input" type="number" inputmode="numeric" min="${INITIAL_GOLD_MIN}" max="${INITIAL_GOLD_MAX}" step="1" value="${esc(d.initialGold)}" data-num="initialGold" aria-label="玩家初始金币" />
      </label>
      <label class="num-row">
        <span>每回合基础金币增量<small class="num-range">范围 ${INCOME_PER_ROUND_MIN}–${INCOME_PER_ROUND_MAX}，难度预设 ${preset.incomePerRound}</small></span>
        <input class="num-input" type="number" inputmode="numeric" min="${INCOME_PER_ROUND_MIN}" max="${INCOME_PER_ROUND_MAX}" step="1" value="${esc(d.incomePerRound)}" data-num="incomePerRound" aria-label="每回合基础金币增量" />
      </label>
      <label class="num-row">
        <span>每回合经验增量<small class="num-range">范围 ${XP_PER_ROUND_MIN}–${XP_PER_ROUND_MAX}，难度预设 ${preset.xpPerRound}</small></span>
        <input class="num-input" type="number" inputmode="numeric" min="${XP_PER_ROUND_MIN}" max="${XP_PER_ROUND_MAX}" step="1" value="${esc(d.xpPerRound)}" data-num="xpPerRound" aria-label="每回合经验增量" />
      </label>
    </div>
    <div id="numbersPreview" class="set-note">${numbersPreviewText()}</div>
    ${numbersError ? `<div class="num-error" id="numbersError">${esc(numbersError)}</div>` : ''}
    ${numbersSavedTip ? `<div class="num-ok" id="numbersOk">${esc(numbersSavedTip)}</div>` : ''}
    <div class="num-actions">
      <button class="btn" type="button" data-num-act="restore">恢复默认值</button>
      <button class="btn primary" type="button" data-num-act="save">保存并应用</button>
    </div>
    <div class="set-note">规则：难度预设为基准；开启自定义后，自定义项<b>覆盖</b>对应预设项，未开启则使用难度预设。<br>自定义数值仅玩家生效，AI 始终采用当前难度预设。<br>设置保存后，在<b>开始新游戏或每日挑战</b>时生效；不会改动已有战绩、图鉴与存档中的历史记录。<br>图鉴奖励的起始金币加成会在最终初始金币上额外叠加。</div>`;
}

function numbersPreviewText(): string {
  const d = ensureNumbersDraft();
  const preset = DIFFICULTY_PRESETS[difficulty];
  if (!d.enabled) {
    return `当前将使用 <b>${DIFFICULTY_NAMES[difficulty]}</b> 难度预设：初始金币 <b>${preset.initialGold}</b> · 每回合基础金币 <b>+${preset.incomePerRound}</b> · 每回合经验 <b>+${preset.xpPerRound}</b>（自定义未开启，输入框内容不生效）`;
  }
  return `当前自定义预览：初始金币 <b>${esc(d.initialGold || '—')}</b> · 每回合基础金币 <b>+${esc(d.incomePerRound || '—')}</b> · 每回合经验 <b>+${esc(d.xpPerRound || '—')}</b>（将覆盖 ${DIFFICULTY_NAMES[difficulty]} 预设对应项，AI 仍用预设）`;
}

function renderNumbersPanel(): void {
  const panel = document.getElementById('numbersPanel');
  if (!panel) return;
  panel.innerHTML = numbersPanelHtml();
}

function updateNumbersPreview(): void {
  const preview = document.getElementById('numbersPreview');
  if (preview) preview.innerHTML = numbersPreviewText();
  const err = document.getElementById('numbersError');
  if (err) err.remove();
  const ok = document.getElementById('numbersOk');
  if (ok) ok.remove();
}

function saveNumbersFromDraft(): void {
  const d = ensureNumbersDraft();
  const vGold = parseNumberField(d.initialGold, INITIAL_GOLD_MIN, INITIAL_GOLD_MAX, '玩家初始金币');
  const vIncome = parseNumberField(
    d.incomePerRound,
    INCOME_PER_ROUND_MIN,
    INCOME_PER_ROUND_MAX,
    '每回合基础金币增量'
  );
  const vXp = parseNumberField(d.xpPerRound, XP_PER_ROUND_MIN, XP_PER_ROUND_MAX, '每回合经验增量');
  if (!vGold.ok) {
    numbersError = vGold.message;
    numbersSavedTip = '';
    renderNumbersPanel();
    sfx('error');
    return;
  }
  if (!vIncome.ok) {
    numbersError = vIncome.message;
    numbersSavedTip = '';
    renderNumbersPanel();
    sfx('error');
    return;
  }
  if (!vXp.ok) {
    numbersError = vXp.message;
    numbersSavedTip = '';
    renderNumbersPanel();
    sfx('error');
    return;
  }
  save.settings.customNumbersEnabled = d.enabled;
  save.settings.customInitialGold = vGold.value;
  save.settings.customIncomePerRound = vIncome.value;
  save.settings.customXpPerRound = vXp.value;
  save.settings.difficulty = difficulty;
  saveSave(save);
  numbersError = '';
  numbersSavedTip = d.enabled
    ? '已保存：自定义数值已开启，将在新开局生效'
    : '已保存：自定义未开启，新开局将使用当前难度预设';
  renderTitle();
}

function renderCodex(): void {
  screen = 'codex';
  bgm.setScene('title');
  const unlocked = save.profile.unlockedUnitIds.length;
  const tabs: { id: 'units' | 'traits' | 'events' | 'weapons' | 'bonds'; label: string }[] = [
    { id: 'units', label: `武将 ${unlocked}/20` },
    { id: 'traits', label: '羁绊效果' },
    { id: 'bonds', label: '典故羁绊' },
    { id: 'events', label: '奇遇效果' },
    { id: 'weapons', label: `装备 ${WEAPON_LIST.length}` },
  ];
  const heading =
    codexTab === 'units'
      ? '武将图鉴'
      : codexTab === 'traits'
        ? '羁绊图鉴'
        : codexTab === 'bonds'
          ? '典故羁绊图鉴'
          : codexTab === 'events'
            ? '奇遇图鉴'
            : '装备图鉴';
  const body =
    codexTab === 'units'
      ? `<div class="codex-grid">${codexHtml(save)}</div>`
      : codexTab === 'traits'
        ? traitsCodexHtml()
        : codexTab === 'bonds'
          ? storyBondsCodexHtml()
          : codexTab === 'events'
            ? eventsCodexHtml()
            : weaponsCodexHtml();
  app.innerHTML = `<div class="screen codex-screen">
    <header class="page-head">
      <button class="btn" id="btnBack">← 返回</button>
      <h2>${heading}</h2>
      <span class="page-sub">已解锁 ${unlocked}/20 · 称号「${codexTitle(unlocked)}」 · 每解锁 5 名每局起始金币 +1（当前 +${codexBonusGold(unlocked)}）</span>
    </header>
    <div class="codex-tabs" role="tablist">
      ${tabs
        .map(
          (t) =>
            `<button class="codex-tab ${codexTab === t.id ? 'on' : ''}" role="tab" aria-selected="${codexTab === t.id}" data-codex-tab="${t.id}">${t.label}</button>`
        )
        .join('')}
    </div>
    <div class="codex-body">${body}</div>
    <div id="codexDetail" class="codex-detail-root"></div>
    <div id="tooltip" class="tooltip hidden"></div>
  </div>`;
  document.getElementById('btnBack')!.addEventListener('click', renderTitle);
  app.querySelectorAll<HTMLButtonElement>('.codex-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-codex-tab') as
        | 'units'
        | 'traits'
        | 'events'
        | 'weapons'
        | 'bonds'
        | null;
      if (!tab || tab === codexTab) return;
      codexTab = tab;
      sfx('click');
      renderCodex();
    });
  });
  // 武将图鉴：点击立绘打开详情（全身立绘 + 专属装备立绘与效果）
  app.querySelectorAll<HTMLElement>('[data-unit-detail]').forEach((el) => {
    el.addEventListener('click', () => {
      const defId = el.getAttribute('data-unit-detail') ?? '';
      if (!defId) return;
      openCodexUnitDetail(defId);
    });
  });
  // 典故羁绊图鉴：点击卡片打开详情弹窗（大图立绘 + 效果说明 + 演义典故）
  app.querySelectorAll<HTMLElement>('[data-bond-detail]').forEach((el) => {
    el.addEventListener('click', () => {
      const bondId = el.getAttribute('data-bond-detail') ?? '';
      if (!bondId) return;
      openCodexBondDetail(bondId);
    });
  });
  const detailRoot = document.getElementById('codexDetail');
  if (detailRoot) {
    detailRoot.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-close-unit-detail]') || target.dataset.codexBackdrop === '1') {
        closeCodexUnitDetail();
      }
    });
  }
  syncTutorial();
}

function openCodexUnitDetail(defId: string): void {
  const root = document.getElementById('codexDetail');
  if (!root) return;
  root.innerHTML = unitDetailModalHtml(defId);
  sfx('click');
  const closeBtn = root.querySelector<HTMLButtonElement>('[data-close-unit-detail]');
  if (closeBtn) closeBtn.focus();
}

function openCodexBondDetail(bondId: string): void {
  const root = document.getElementById('codexDetail');
  if (!root) return;
  root.innerHTML = storyBondDetailModalHtml(bondId);
  sfx('click');
  const closeBtn = root.querySelector<HTMLButtonElement>('[data-close-unit-detail]');
  if (closeBtn) closeBtn.focus();
}

function closeCodexUnitDetail(): void {
  const root = document.getElementById('codexDetail');
  if (root) root.innerHTML = '';
}

function renderHistory(): void {
  screen = 'history';
  bgm.setScene('title');
  const p = save.profile;
  app.innerHTML = `<div class="screen history-screen">
    <header class="page-head">
      <button class="btn" id="btnBack">← 返回</button>
      <h2>战绩</h2>
      <span class="page-sub">已对局 ${p.gamesPlayed} 次 · 最佳名次 第 ${p.bestRank} 名 · 仅保留最近 20 条</span>
    </header>
    <div class="history-wrap">${historyHtml(save)}</div>
    <div id="tooltip" class="tooltip hidden"></div>
  </div>`;
  document.getElementById('btnBack')!.addEventListener('click', renderTitle);
  syncTutorial();
}

// ---------- 新手教程 ----------

const TUTORIAL_LAYER_ID = 'tutorialLayer';

type ActivePhase = TutorialPhase | 'other';

function currentTutorialPhase(): ActivePhase {
  if (screen === 'title') return 'title';
  if (screen !== 'game' || !game) return 'other';
  if (overlayMode === 'opening') return 'opening';
  if (overlayMode === 'settle') return 'settle';
  if (overlayMode === 'augment') return 'augment';
  if (overlayMode === 'event') return 'event';
  if (overlayMode === 'equip') return 'other';
  if (overlayMode === 'settings') return 'other';
  if (game.phase === 'prepare') return 'prepare';
  if (game.phase === 'battle' || (replay && replay.isActive)) return 'battle';
  if (game.phase === 'augment') return 'augment';
  if (game.phase === 'event') return 'event';
  return 'other';
}

function stepPhases(step: (typeof TUTORIAL_STEPS)[number]): TutorialPhase[] {
  return Array.isArray(step.phases) ? step.phases : [step.phases];
}

function stepMatchesPhase(step: (typeof TUTORIAL_STEPS)[number], phase: TutorialPhase): boolean {
  const phases = stepPhases(step);
  return phases.includes('any') || phases.includes(phase);
}

function teardownTutorialLayer(): void {
  document.getElementById(TUTORIAL_LAYER_ID)?.remove();
  tutorialLayer = null;
  tutorialTargetEls = [];
}

function ensureTutorialLayer(): HTMLDivElement {
  if (tutorialLayer && tutorialLayer.isConnected) return tutorialLayer;
  const el = document.createElement('div');
  el.id = TUTORIAL_LAYER_ID;
  el.className = 'tutorial-layer';
  document.body.appendChild(el);
  tutorialLayer = el;
  return el;
}

function openTutorial(): void {
  tutorialActive = true;
  tutorialStepIndex = 0;
  sfx('click');
  syncTutorial();
}

function closeTutorial(): void {
  tutorialActive = false;
  tutorialStepIndex = 0;
  teardownTutorialLayer();
}

/**
 * 按当前界面阶段同步教程：
 * 当前步骤不属于当前阶段时，向后寻找第一个匹配当前阶段的步骤（玩家已自行推进流程）并自动接上；
 * 找不到匹配步骤或界面不可引导时隐藏教程层，等待状态变化后再次同步。
 */
function syncTutorial(): void {
  if (!tutorialActive) {
    teardownTutorialLayer();
    return;
  }
  const phase = currentTutorialPhase();
  if (phase === 'other') {
    teardownTutorialLayer();
    return;
  }
  let idx = Math.min(tutorialStepIndex, TUTORIAL_STEPS.length - 1);
  if (!stepMatchesPhase(TUTORIAL_STEPS[idx], phase)) {
    let found = -1;
    for (let i = idx; i < TUTORIAL_STEPS.length; i++) {
      const phases = stepPhases(TUTORIAL_STEPS[i]);
      if (phases.includes('any')) continue; // 结束页只由玩家手动点到最后一步时展示
      if (phases.includes(phase)) {
        found = i;
        break;
      }
    }
    if (found < 0) {
      // 已走完所有内容步骤时收尾到「完成」页；否则隐藏等待玩家操作到对应界面
      const lastContentIdx = TUTORIAL_STEPS.reduce(
        (last, s, i) => (stepPhases(s).includes('any') ? last : i),
        -1
      );
      if (idx >= lastContentIdx) {
        tutorialStepIndex = TUTORIAL_STEPS.length - 1;
        renderTutorialStep();
        return;
      }
      teardownTutorialLayer();
      return;
    }
    idx = found;
    tutorialStepIndex = idx;
  }
  renderTutorialStep();
}

function renderTutorialStep(): void {
  const step = TUTORIAL_STEPS[tutorialStepIndex];
  if (!step) {
    closeTutorial();
    return;
  }
  const targets: HTMLElement[] = [];
  if (step.targets && step.targets.length > 0) {
    for (const sel of step.targets) {
      const el = document.querySelector<HTMLElement>(sel);
      if (el) targets.push(el);
    }
    if (targets.length === 0) {
      teardownTutorialLayer();
      return;
    }
  }
  // 目标不在视口内时先滚到可视区域
  for (const el of targets) {
    const r = el.getBoundingClientRect();
    if (r.top < 8 || r.bottom > window.innerHeight - 8) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }
  const layer = ensureTutorialLayer();
  const isLast = tutorialStepIndex === TUTORIAL_STEPS.length - 1;
  const total = TUTORIAL_STEPS.length;
  layer.innerHTML = `
    <div class="tutorial-spots"></div>
    <div class="tutorial-card" role="dialog" aria-label="新手教程">
      <div class="tutorial-card-head">
        <span class="tutorial-progress">新手教程 ${tutorialStepIndex + 1} / ${total}</span>
        <button class="tutorial-skip" type="button">跳过教程</button>
      </div>
      <h3 class="tutorial-title">${step.title}</h3>
      <p class="tutorial-body">${step.body}</p>
      <div class="tutorial-actions">
        <button class="btn tiny tutorial-prev" type="button" ${tutorialStepIndex <= 0 ? 'disabled' : ''}>上一步</button>
        <button class="btn primary tutorial-next" type="button">${isLast ? '完成教程' : '下一步'}</button>
      </div>
    </div>`;
  layer.querySelector('.tutorial-skip')!.addEventListener('click', () => {
    sfx('click');
    closeTutorial();
  });
  layer.querySelector('.tutorial-prev')!.addEventListener('click', () => {
    if (tutorialStepIndex <= 0) return;
    sfx('click');
    tutorialStepIndex -= 1;
    syncTutorial();
  });
  layer.querySelector('.tutorial-next')!.addEventListener('click', () => {
    sfx('click');
    if (isLast) {
      closeTutorial();
      return;
    }
    tutorialStepIndex += 1;
    syncTutorial();
  });
  layoutTutorial(targets);
}

function layoutTutorial(targets: HTMLElement[]): void {
  tutorialTargetEls = targets;
  const layer = tutorialLayer;
  if (!layer || !layer.isConnected) return;
  const spots = layer.querySelector<HTMLElement>('.tutorial-spots');
  if (!spots) return;
  spots.innerHTML = '';
  const pad = 5;
  for (const el of targets) {
    if (!el.isConnected) continue;
    const r = el.getBoundingClientRect();
    const left = Math.max(0, r.left - pad);
    const top = Math.max(0, r.top - pad);
    const width = Math.min(window.innerWidth - left, r.width + pad * 2);
    const height = r.height + pad * 2;
    if (width <= 0 || height <= 0) continue;
    const spot = document.createElement('div');
    spot.className = 'tutorial-spot';
    spot.style.left = `${left}px`;
    spot.style.top = `${top}px`;
    spot.style.width = `${width}px`;
    spot.style.height = `${height}px`;
    spots.appendChild(spot);
  }
  const card = layer.querySelector<HTMLElement>('.tutorial-card');
  if (card) {
    let minTop = Infinity;
    let maxBottom = -Infinity;
    for (const el of targets) {
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      minTop = Math.min(minTop, r.top);
      maxBottom = Math.max(maxBottom, r.bottom);
    }
    // 高亮目标位于视口下半部分时，卡片改放顶部，避免遮挡目标
    const cardAtTop = targets.length > 0 && maxBottom > window.innerHeight * 0.55 && minTop > 100;
    card.classList.toggle('at-top', cardAtTop);
  }
}

function scheduleTutorialLayout(): void {
  if (!tutorialActive || !tutorialLayer || !tutorialLayer.isConnected) return;
  if (tutorialLayoutRaf !== null) return;
  tutorialLayoutRaf = window.requestAnimationFrame(() => {
    tutorialLayoutRaf = null;
    if (!tutorialActive || !tutorialLayer || !tutorialLayer.isConnected) return;
    layoutTutorial(tutorialTargetEls);
  });
}

window.addEventListener('resize', scheduleTutorialLayout);
window.addEventListener('scroll', scheduleTutorialLayout, true);

// ---------- 对局页 ----------

function renderGamePage(): void {
  app.innerHTML = `
  <div class="screen game-screen">
    <header class="topbar">
      <div class="tb-left">
        <span class="tb-round">第 <b id="roundNum">1</b> 回合</span>
        <span class="tb-phase" id="phaseText">准备阶段</span>
        <span class="tb-timer" id="timer">30s</span>
        <span class="tb-streak" id="streakBadge"></span>
      </div>
      <div class="tb-mid">
        <button class="btn primary" id="btnReady">准备完毕 <small>空格</small></button>
      </div>
      <div class="tb-right">
        <span class="tb-stat gold">金币 <b id="goldVal">10</b><small id="interestHint" class="interest-hint"></small></span>
        <span class="tb-stat">等级 <b id="levelVal">3</b><small id="xpVal">(0/6)</small></span>
        <span class="tb-stat hp">生命 <b id="hpVal">100</b></span>
        <button class="btn tiny" id="btnGameSettings" title="对局节奏设置（修改基础扣血决定对局时长）">设置</button>
      </div>
    </header>
    <main class="game-main">
      <aside class="panel left-col">
        <h3>战况</h3>
        <ul id="standings" class="standings"></ul>
        <div id="upcomingOpponent"></div>
        <h3>装备背包</h3>
        <div id="weaponBag" class="weapon-bag"></div>
        <div class="left-hint">
          <p>操作提示</p>
          <ul>
            <li>点击棋子选中，再点目标格移动/交换</li>
            <li>也可按住拖拽；拖到商店栏可直接出售</li>
            <li>选中后点「出售」或按 S 卖出</li>
            <li>选中棋子后可点「装备武器」更换装备</li>
            <li>空格：准备完毕 / 继续</li>
            <li>打开「设置」自动暂停游戏（可修改节奏或返回菜单）</li>
            <li>D 刷新 · F 买经验（可长按）· 1-5 买卡</li>
          </ul>
        </div>
      </aside>
      <section class="center-col">
        <div class="battle-hud hidden" id="battleHud">
          <span id="battleTitle" class="battle-title">战斗中</span>
          <div class="hud-btns">
            <button class="btn tiny" id="btnSpeed1">1x</button>
            <button class="btn tiny" id="btnSpeed2">2x</button>
            <button class="btn tiny" id="btnSkip">跳过</button>
          </div>
        </div>
        <div class="board-wrap" id="boardWrap">
          <canvas id="boardCanvas"></canvas>
          <div class="toast" id="toast"></div>
        </div>
        <div class="shop-bar">
          <div class="shop-cards" id="shopCards"></div>
          <div class="shop-actions">
            <button class="btn" id="btnRefresh">刷新 2金 <small>D</small></button>
            <button class="btn" id="btnXp">买经验 4金 <small>F</small></button>
            <button class="btn" id="btnLock" title="花 1 金锁定：下回合保留当前商店并自动解锁">锁定 1金</button>
            <button class="btn" id="btnDeploy" title="把备战席单位按近战前排 / 远程后排自动上阵">一键上阵</button>
            <button class="btn" id="btnEquip" title="为选中的单位装备或更换武器">装备武器</button>
            <button class="btn" id="btnEquipAll" title="专属角色优先穿专属武器，其余空闲装备自动分配">智能穿戴</button>
            <button class="btn danger" id="btnSell" disabled>出售选中 <small>S</small></button>
          </div>
        </div>
      </section>
      <aside class="panel right-col">
        <h3>羁绊</h3>
        <div id="traitsPanel" class="traits-panel"></div>
        <h3>典故羁绊</h3>
        <div id="storyBondsPanel" class="bonds-panel"></div>
        <h3>奇谋</h3>
        <div id="augmentList" class="augment-list"></div>
      </aside>
    </main>
    <div id="overlay" class="overlay hidden"></div>
    <div id="tooltip" class="tooltip hidden"></div>
  </div>`;

  const canvas = document.getElementById('boardCanvas') as HTMLCanvasElement;
  boardRenderer = new BoardRenderer(canvas);
  replay = new BattleReplay(canvas);
  // 预加载像素素材（头像、场景底图与武器立绘），加载完成后重绘准备棋盘
  preloadImages(
    [
      ...UNIT_LIST.map((u) => avatarUrl(u.id)),
      ...WEAPON_LIST.map((w) => weaponArtUrl(w.artKey)),
      SCENE_URLS.board,
      SCENE_URLS.battle,
    ],
    () => {
      if (screen === 'game' && game && game.phase === 'prepare') refreshPrepView();
    }
  );
  boardInput = new BoardInput(canvas, boardRenderer, {
    getSelected: () => selected,
    hasUnit: (loc) => !!getUnitAt(loc),
    onSelect: (loc) => {
      selected = loc;
      updateAll();
      // 触摸端：点选棋盘棋子时同时展示技能/数值信息卡（桌面端仍由悬停触发）
      if (lastPointerType === 'touch') {
        const u = loc ? getUnitAt(loc) : null;
        if (u && game && game.phase === 'prepare') showTooltip(boardTooltipHtml(u), 0, 0);
        else hideTooltip();
      }
    },
    onMove: (from, to) => doMove(from, to),
    onHover: (loc, cx, cy) => {
      if (cx || cy) {
        hoverClient.x = cx;
        hoverClient.y = cy;
      }
      const changed = hover?.zone !== loc?.zone || hover?.index !== loc?.index;
      hover = loc;
      if (changed) refreshPrepView();
      updateBoardTooltip();
    },
    onDrag: (from, cx, cy) => {
      if (!from || !game) {
        if (dragGhost) {
          dragGhost = null;
          refreshPrepView();
        }
        return;
      }
      const u = getUnitAt(from);
      if (!u) return;
      const r = canvas.getBoundingClientRect();
      if (r.width <= 0) return;
      dragGhost = {
        defId: u.defId,
        star: u.star,
        lx: ((cx - r.left) * 460) / r.width,
        ly: ((cy - r.top) * 548) / r.height,
      };
      refreshPrepView();
    },
    onDropOutside: (from, cx, cy) => {
      const bar = document.querySelector('.shop-bar');
      if (!bar) return;
      const r = bar.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) {
        sellAt(from);
      }
    },
  });

  document.getElementById('btnReady')!.addEventListener('click', onReady);
  document.getElementById('btnRefresh')!.addEventListener('click', onRefresh);
  document.getElementById('btnSell')!.addEventListener('click', onSell);
  document.getElementById('btnLock')!.addEventListener('click', onToggleLock);
  document.getElementById('btnDeploy')!.addEventListener('click', onAutoDeploy);
  document.getElementById('btnEquip')!.addEventListener('click', openEquipModal);
  document.getElementById('btnEquipAll')!.addEventListener('click', onAutoEquipWeapons);
  document.getElementById('btnSpeed1')!.addEventListener('click', () => setBattleSpeed(1));
  document.getElementById('btnSpeed2')!.addEventListener('click', () => setBattleSpeed(2));
  document.getElementById('btnSkip')!.addEventListener('click', onSkipBattle);
  document.getElementById('btnGameSettings')!.addEventListener('click', openGameSettings);

  // 买经验：点击一次，长按连续购买
  const btnXpEl = document.getElementById('btnXp')!;
  btnXpEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (!onBuyXp()) return;
    stopXpHold();
    xpHoldDelay = window.setTimeout(() => {
      xpHoldDelay = null;
      xpHoldRepeat = window.setInterval(() => {
        if (!onBuyXp()) stopXpHold();
      }, 150);
    }, 380);
  });
  btnXpEl.addEventListener('pointerup', stopXpHold);
  btnXpEl.addEventListener('pointerleave', stopXpHold);
  btnXpEl.addEventListener('pointercancel', stopXpHold);

  const shopEl = document.getElementById('shopCards')!;
  // 触摸端：长按商店卡查看武将技能/数值，轻点仍为购买
  let shopPressTimer: number | null = null;
  let shopPressStart: { x: number; y: number } | null = null;
  let shopLongPressFired = false;
  const clearShopPress = (): void => {
    if (shopPressTimer !== null) {
      window.clearTimeout(shopPressTimer);
      shopPressTimer = null;
    }
    shopPressStart = null;
  };
  const showShopCardTooltip = (card: HTMLElement): void => {
    if (!game) return;
    const slot = card.getAttribute('data-slot');
    if (slot === null) return;
    const value = game.shop.slots[Number(slot)];
    if (value) showTooltip(shopCardTooltipHtml(value), 0, 0);
  };
  shopEl.addEventListener('click', (e) => {
    if (shopLongPressFired) {
      // 长按查看信息卡后抬起：抑制此次购买点击
      shopLongPressFired = false;
      return;
    }
    const card = (e.target as HTMLElement).closest('.shop-card') as HTMLElement | null;
    if (!card) return;
    const slot = card.getAttribute('data-slot');
    if (slot === null) return;
    onBuySlot(Number(slot));
  });
  shopEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !game || game.phase !== 'prepare') return;
    const card = (e.target as HTMLElement).closest('.shop-card') as HTMLElement | null;
    if (!card || card.classList.contains('empty')) return;
    clearShopPress();
    shopLongPressFired = false;
    shopPressStart = { x: e.clientX, y: e.clientY };
    shopPressTimer = window.setTimeout(() => {
      shopPressTimer = null;
      shopLongPressFired = true;
      showShopCardTooltip(card);
      sfx('click');
    }, 420);
  });
  shopEl.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch' || !shopPressStart) return;
    const dx = e.clientX - shopPressStart.x;
    const dy = e.clientY - shopPressStart.y;
    if (dx * dx + dy * dy > 100) clearShopPress();
  });
  shopEl.addEventListener('pointerup', clearShopPress);
  shopEl.addEventListener('pointercancel', clearShopPress);
  shopEl.addEventListener('mouseover', (e) => {
    if (lastPointerType === 'touch') return;
    const card = (e.target as HTMLElement).closest('.shop-card') as HTMLElement | null;
    if (!card || !game) {
      hideTooltip();
      return;
    }
    const slot = card.getAttribute('data-slot');
    if (slot === null) return;
    const value = game.shop.slots[Number(slot)];
    if (value) {
      showTooltip(shopCardTooltipHtml(value), e.clientX, e.clientY);
    } else hideTooltip();
  });
  shopEl.addEventListener('mousemove', (e) => {
    if (lastPointerType === 'touch') return;
    positionTooltip(e.clientX, e.clientY);
  });
  shopEl.addEventListener('mouseleave', hideTooltip);

  const traitsEl = document.getElementById('traitsPanel')!;
  traitsEl.addEventListener('mouseover', (e) => {
    if (lastPointerType === 'touch') return;
    const row = (e.target as HTMLElement).closest('.trait-row');
    if (!row) return;
    const id = row.getAttribute('data-trait');
    if (id) showTooltip(traitTooltipHtml(id), e.clientX, e.clientY);
  });
  traitsEl.addEventListener('mousemove', (e) => {
    if (lastPointerType === 'touch') return;
    positionTooltip(e.clientX, e.clientY);
  });
  traitsEl.addEventListener('mouseleave', hideTooltip);
  // 触摸端：点击羁绊条目查看说明
  traitsEl.addEventListener('click', (e) => {
    if (lastPointerType !== 'touch') return;
    const row = (e.target as HTMLElement).closest('.trait-row');
    if (!row) return;
    const id = row.getAttribute('data-trait');
    if (id) showTooltip(traitTooltipHtml(id), 0, 0);
  });

  const bondsEl = document.getElementById('storyBondsPanel')!;
  bondsEl.addEventListener('mouseover', (e) => {
    if (lastPointerType === 'touch') return;
    const row = (e.target as HTMLElement).closest('.bond-row');
    if (!row || !game) return;
    const id = row.getAttribute('data-bond');
    if (id) showTooltip(storyBondTooltipHtml(id, activeUnitDefIds(game.players[0])), e.clientX, e.clientY);
  });
  bondsEl.addEventListener('mousemove', (e) => {
    if (lastPointerType === 'touch') return;
    positionTooltip(e.clientX, e.clientY);
  });
  bondsEl.addEventListener('mouseleave', hideTooltip);
  bondsEl.addEventListener('click', (e) => {
    if (lastPointerType !== 'touch') return;
    const row = (e.target as HTMLElement).closest('.bond-row');
    if (!row || !game) return;
    const id = row.getAttribute('data-bond');
    if (id) showTooltip(storyBondTooltipHtml(id, activeUnitDefIds(game.players[0])), 0, 0);
  });

  const augEl = document.getElementById('augmentList')!;
  augEl.addEventListener('mouseover', (e) => {
    if (lastPointerType === 'touch') return;
    const chip = (e.target as HTMLElement).closest('.aug-chip');
    if (!chip) return;
    const id = chip.getAttribute('data-augment');
    if (id) showTooltip(augmentTooltipHtml(id), e.clientX, e.clientY);
  });
  augEl.addEventListener('mousemove', (e) => {
    if (lastPointerType === 'touch') return;
    positionTooltip(e.clientX, e.clientY);
  });
  augEl.addEventListener('mouseleave', hideTooltip);
  // 触摸端：点击奇谋条目查看说明
  augEl.addEventListener('click', (e) => {
    if (lastPointerType !== 'touch') return;
    const chip = (e.target as HTMLElement).closest('.aug-chip');
    if (!chip) return;
    const id = chip.getAttribute('data-augment');
    if (id) showTooltip(augmentTooltipHtml(id), 0, 0);
  });

  const overlay = document.getElementById('overlay')!;
  overlay.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (overlayMode === 'equip') {
      if (target.closest('[data-close-equip]')) {
        closeEquipModal();
        return;
      }
      if (target.closest('[data-unequip-weapon]')) {
        onUnequipWeapon();
        return;
      }
      if (target.closest('[data-auto-equip]')) {
        onAutoEquipWeapons();
        return;
      }
      const equipCard = target.closest('[data-equip-weapon]');
      if (equipCard) {
        onEquipWeapon(equipCard.getAttribute('data-equip-weapon') ?? '');
        return;
      }
    }
    if (target.closest('#btnContinue')) {
      continueFromSettle();
      return;
    }
    if (target.closest('#btnCloseSettings')) {
      closeGameSettings();
      return;
    }
    if (target.closest('#btnBackToMenu')) {
      backToMenu();
      return;
    }
    const setRow = target.closest('[data-set]');
    if (setRow && overlayMode === 'settings') {
      applySettingChange(setRow.getAttribute('data-set') ?? '');
      return;
    }
    const openingCard = target.closest('[data-opening]');
    if (openingCard) {
      chooseOpening(Number(openingCard.getAttribute('data-opening')));
      return;
    }
    const evCard = target.closest('[data-event]');
    if (evCard) {
      chooseEvent(evCard.getAttribute('data-event') ?? '');
      return;
    }
    const augCard = target.closest('[data-augment]');
    if (augCard) {
      chooseAugment(augCard.getAttribute('data-augment') ?? '');
    }
  });
  overlay.addEventListener('input', (e) => {
    if (overlayMode === 'settings') handleRangeEvent(e);
  });
  overlay.addEventListener('change', (e) => {
    if (overlayMode === 'settings') handleRangeEvent(e);
  });
  boardInput.setEnabled(true);
}

function startNewGame(diff: Difficulty, seedOverride?: string): void {
  stopAllTimers();
  if (replay) {
    replay.stop();
    replay = null;
  }
  if (boardInput) {
    boardInput.destroy();
    boardInput = null;
  }
  difficulty = normalizeDifficulty(diff);
  save.settings.difficulty = difficulty;
  saveSave(save);
  const seed =
    seedOverride ?? `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const bonusGold = codexBonusGold(save.profile.unlockedUnitIds.length);
  // 玩家生效数值：难度预设 + 可选自定义覆盖（仅玩家生效，AI 用当前难度预设）
  const playerNumbers = resolvePlayerNumbers(
    DIFFICULTY_PRESETS[difficulty],
    save.settings.customNumbersEnabled
      ? {
          enabled: true,
          initialGold: save.settings.customInitialGold,
          incomePerRound: save.settings.customIncomePerRound,
          xpPerRound: save.settings.customXpPerRound,
        }
      : null
  );
  game = createGame(seed, diff, save.settings.lossBase, bonusGold, playerNumbers);
  selected = null;
  hover = null;
  dragGhost = null;
  equipLoc = null;
  gameOverRecorded = false;
  overlayMode = 'none';
  resultStage = null;
  settingsPausedReplay = false;
  pausedRemainingMs = null;
  startNotes = [];
  if (seedOverride) startNotes.push('每日挑战（固定种子）');
  if (bonusGold > 0) startNotes.push(`图鉴奖励：起始金币 +${bonusGold}`);
  if (save.settings.customNumbersEnabled) startNotes.push('数值设置：已启用自定义数值');
  screen = 'game';
  renderGamePage();
  if (game.openingChoices && game.openingChoices.length > 0) {
    showOpeningModal();
  } else {
    enterPreparePhase();
  }
  syncTutorial();
}

function activeUnitDefIds(me: PlayerState): string[] {
  const ids: string[] = [];
  for (const u of me.board) if (u) ids.push(u.defId);
  return ids;
}

function getUnitAt(loc: UnitLocation): UnitInstance | null {
  if (!game) return null;
  const me = game.players[0];
  const arr = loc.zone === 'board' ? me.board : me.bench;
  return arr[loc.index] ?? null;
}

function refreshPrepView(): void {
  if (!game || !boardRenderer) return;
  if (game.phase !== 'prepare') return;
  const me = game.players[0];
  boardRenderer.draw({ board: me.board, bench: me.bench, selected, hover, dragGhost });
}

function updateBoardTooltip(): void {
  if (lastPointerType === 'touch') return;
  if (!game || screen !== 'game' || game.phase !== 'prepare') {
    hideTooltip();
    return;
  }
  const u = hover ? getUnitAt(hover) : null;
  if (u) showTooltip(boardTooltipHtml(u), hoverClient.x, hoverClient.y);
  else hideTooltip();
}

function updateAll(): void {
  if (!game || screen !== 'game') return;
  const g = game;
  const me = g.players[0];
  const roundEl = document.getElementById('roundNum');
  if (!roundEl) return;
  setText('roundNum', String(g.round));
  setText('goldVal', String(me.gold));
  setText('levelVal', String(me.level));
  setText('xpVal', me.level >= MAX_LEVEL ? '（满级）' : `(${me.xp}/${xpNeeded(me.level)})`);
  setText('hpVal', String(me.hp));
  const phaseNames: Record<string, string> = {
    prepare: '准备阶段',
    battle: '战斗阶段',
    settle: '结算',
    augment: '奇谋',
    event: '奇遇',
    over: '对局结束',
  };
  const displayPhase =
    overlayMode === 'opening'
      ? '起手选择'
      : overlayMode === 'settle'
        ? '结算'
        : (phaseNames[g.phase] ?? '');
  setText('phaseText', displayPhase);
  const btnReady = document.getElementById('btnReady') as HTMLButtonElement | null;
  if (btnReady) {
    const prep = g.phase === 'prepare';
    btnReady.disabled = !prep;
    btnReady.style.visibility = prep ? 'visible' : 'hidden';
  }
  const btnGs = document.getElementById('btnGameSettings') as HTMLButtonElement | null;
  if (btnGs) btnGs.disabled = g.phase !== 'prepare' && g.phase !== 'battle';
  // 利息提示
  const cap = me.augments.includes('compound') ? 7 : 5;
  const curInterest = interestFor(me.gold, cap);
  let interestText = `利息 +${curInterest}`;
  if (curInterest < cap) {
    const nextAt = (curInterest + 1) * 10;
    interestText += ` · 距 +${curInterest + 1} 还差 ${nextAt - me.gold} 金`;
  } else {
    interestText += '（上限）';
  }
  setText('interestHint', interestText);
  // 连胜 / 连败提示
  const sbEl = document.getElementById('streakBadge');
  if (sbEl) {
    const stk = me.streak;
    if (stk === 0) {
      sbEl.textContent = '';
      sbEl.className = 'tb-streak';
    } else {
      const bonus = streakBonusFor(stk);
      const next = streakBonusFor(stk > 0 ? stk + 1 : stk - 1);
      let txt = stk > 0 ? `连胜 ${stk}（+${bonus}）` : `连败 ${-stk}（+${bonus}，含保底）`;
      if (next > bonus) txt += ` · 再${stk > 0 ? '胜' : '败'} 1 场 +${next}`;
      sbEl.textContent = txt;
      sbEl.className = `tb-streak ${stk > 0 ? 'win' : 'lose'}`;
    }
  }
  const st = document.getElementById('standings');
  if (st) st.innerHTML = standingsHtml(g);
  const up = document.getElementById('upcomingOpponent');
  if (up) up.innerHTML = upcomingOpponentHtml(g);
  const tr = document.getElementById('traitsPanel');
  if (tr) tr.innerHTML = traitsPanelHtml(activeUnitDefIds(me));
  const sbp = document.getElementById('storyBondsPanel');
  if (sbp) sbp.innerHTML = storyBondsPanelHtml(activeUnitDefIds(me));
  const ag = document.getElementById('augmentList');
  if (ag) ag.innerHTML = augmentListHtml(me.augments);
  const wb = document.getElementById('weaponBag');
  if (wb) wb.innerHTML = weaponBagHtml(g);
  const sc = document.getElementById('shopCards');
  if (sc) sc.innerHTML = [0, 1, 2, 3, 4].map((i) => shopCardHtml(g, i, false)).join('');
  const shopBar = document.querySelector('.shop-bar');
  if (shopBar) shopBar.classList.toggle('locked', !!g.shop.locked);
  const btnRefresh = document.getElementById('btnRefresh');
  if (btnRefresh) {
    btnRefresh.innerHTML =
      g.refreshCost > 0 ? `刷新 ${g.refreshCost}金 <small>D</small>` : `刷新 免费 <small>D</small>`;
  }
  const btnLock = document.getElementById('btnLock');
  if (btnLock) {
    btnLock.innerHTML = g.shop.locked ? '已锁定 · 解锁' : '锁定 1金';
    btnLock.classList.toggle('on', !!g.shop.locked);
  }
  const btnXp = document.getElementById('btnXp');
  if (btnXp) btnXp.innerHTML = `买经验 ${me.xpBuyCost}金 <small>F</small>`;
  const btnEquip = document.getElementById('btnEquip') as HTMLButtonElement | null;
  if (btnEquip) {
    const equipUnit = selected ? getUnitAt(selected) : null;
    const ownedCount = me.ownedWeapons.length;
    const idleCount = idleOwnedWeapons(me).length;
    btnEquip.disabled = !equipUnit || g.phase !== 'prepare' || ownedCount === 0;
    btnEquip.textContent =
      ownedCount === 0
        ? '装备武器（先买装备）'
        : idleCount > 0
          ? `装备武器(${idleCount})`
          : equipUnit && equipUnit.weaponId
            ? '更换装备'
            : '装备武器';
  }
  const btnEquipAll = document.getElementById('btnEquipAll') as HTMLButtonElement | null;
  if (btnEquipAll) {
    const idleCount = idleOwnedWeapons(me).length;
    btnEquipAll.disabled = idleCount === 0 || g.phase !== 'prepare';
    btnEquipAll.textContent = idleCount > 0 ? `智能穿戴(${idleCount})` : '智能穿戴';
  }  const btnSell = document.getElementById('btnSell') as HTMLButtonElement | null;
  if (btnSell) {
    const selUnit = selected ? getUnitAt(selected) : null;
    btnSell.innerHTML = selUnit
      ? `${esc(sellHintText(selUnit))} <small>S</small>`
      : '出售选中 <small>S</small>';
    btnSell.disabled = !selUnit;
  }
  if (g.phase === 'prepare') refreshPrepView();
  updateTimerText();
}

function enterPreparePhase(): void {
  if (!game) return;
  overlayMode = 'none';
  pausedRemainingMs = null;
  dragGhost = null;
  hideOverlay();
  hideBattleHud();
  selected = null;
  hover = null;
  bgm.setScene('prepare');
  startPrepareTimer(prepareMsFromSettings());
  updateAll();
  if (startNotes.length > 0) {
    const msg = startNotes.join(' · ');
    startNotes = [];
    toast(msg);
  }
  syncTutorial();
}

function hideOverlay(): void {
  const o = document.getElementById('overlay');
  if (o) {
    o.classList.add('hidden');
    o.innerHTML = '';
  }
}

function hideBattleHud(): void {
  document.getElementById('battleHud')?.classList.add('hidden');
}

// ---------- 弹窗：起手 / 强化 / 奇遇 ----------

function showOpeningModal(): void {
  if (!game || !game.openingChoices) return;
  overlayMode = 'opening';
  bgm.setScene('prepare');
  if (boardInput) boardInput.setEnabled(false);
  const overlay = document.getElementById('overlay');
  if (!overlay) return;
  overlay.innerHTML = openingModalHtml(game.openingChoices);
  overlay.classList.remove('hidden');
  updateAll();
  syncTutorial();
}

function chooseOpening(index: number): void {
  if (!game || overlayMode !== 'opening' || !game.openingChoices) return;
  const choice = game.openingChoices[index];
  if (!choice) return;
  const ok = pickOpening(game, index);
  if (!ok) return;
  if (choice.kind === 'unit') {
    recordPurchase(save, choice.id, 1);
    saveSave(save);
    sfx('buy');
  } else {
    sfx('augment');
  }
  overlayMode = 'none';
  hideOverlay();
  if (boardInput) boardInput.setEnabled(true);
  enterPreparePhase();
}

function showAugmentModal(): void {
  if (!game || !game.augmentChoices) return;
  overlayMode = 'augment';
  hideBattleHud();
  const overlay = document.getElementById('overlay');
  if (!overlay) return;
  overlay.innerHTML = augmentModalHtml(game.augmentChoices);
  overlay.classList.remove('hidden');
  sfx('augment');
  updateAll();
  syncTutorial();
}

function chooseAugment(id: string): void {
  if (!game || overlayMode !== 'augment') return;
  const ok = pickAugment(game, id);
  if (!ok) return;
  overlayMode = 'none';
  hideOverlay();
  if (boardInput) boardInput.setEnabled(true);
  enterPreparePhase();
}

function showEventModal(): void {
  if (!game || !game.eventChoices) return;
  overlayMode = 'event';
  hideBattleHud();
  const overlay = document.getElementById('overlay');
  if (!overlay) return;
  overlay.innerHTML = eventModalHtml(game.eventChoices);
  overlay.classList.remove('hidden');
  sfx('event');
  updateAll();
  syncTutorial();
}

function chooseEvent(id: string): void {
  if (!game || overlayMode !== 'event') return;
  const ok = pickEvent(game, id);
  if (!ok) return;
  overlayMode = 'none';
  hideOverlay();
  if (boardInput) boardInput.setEnabled(true);
  enterPreparePhase();
}

// ---------- 装备弹窗 ----------

function renderEquipModal(): void {
  if (!game || overlayMode !== 'equip' || !equipLoc) return;
  const unit = getUnitAt(equipLoc);
  if (!unit) {
    closeEquipModal();
    return;
  }
  const overlay = document.getElementById('overlay');
  if (!overlay) return;
  const prevGrid = overlay.querySelector('.equip-grid') as HTMLElement | null;
  const scrollTop = prevGrid?.scrollTop ?? 0;
  // 只展示已购买的装备（装备背包）
  overlay.innerHTML = equipmentModalHtml(unit, getOwnedWeapons(game.players[0]), game);
  const nextGrid = overlay.querySelector('.equip-grid') as HTMLElement | null;
  if (nextGrid && scrollTop > 0) nextGrid.scrollTop = scrollTop;
  overlay.classList.remove('hidden');
}

function openEquipModal(): void {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return;
  if (overlayMode !== 'none') return;
  if (!selected) {
    toast('先选中一个单位');
    sfx('error');
    return;
  }
  const unit = getUnitAt(selected);
  if (!unit) {
    toast('先选中一个单位');
    sfx('error');
    return;
  }
  equipLoc = { zone: selected.zone, index: selected.index };
  pausedRemainingMs = Math.max(0, prepareDeadline - Date.now());
  stopPrepareTimer();
  stopXpHold();
  overlayMode = 'equip';
  if (boardInput) boardInput.setEnabled(false);
  hideTooltip();
  renderEquipModal();
  sfx('click');
  updateAll();
  syncTutorial();
}

function closeEquipModal(): void {
  if (overlayMode !== 'equip') return;
  overlayMode = 'none';
  equipLoc = null;
  hideOverlay();
  if (boardInput) boardInput.setEnabled(true);
  if (game && game.phase === 'prepare') {
    const remain = pausedRemainingMs ?? PREPARE_SECONDS * 1000;
    pausedRemainingMs = null;
    resumePrepareTimer(remain);
  }
  updateAll();
  syncTutorial();
}

function onEquipWeapon(weaponId: string): void {
  if (!game || overlayMode !== 'equip' || !equipLoc) return;
  const res = equipWeaponAt(game, equipLoc, weaponId);
  if (!res.ok) {
    toast(res.message);
    sfx('error');
    return;
  }
  const unit = getUnitAt(equipLoc);
  const weapon = res.weapon;
  if (unit && weapon) {
    const exclusive = weapon.exclusiveUnitId === unit.defId;
    toast(`已装备 ${weapon.name}${exclusive ? '（专属效果生效）' : '（仅基础属性）'}`);
  }
  sfx('click');
  renderEquipModal();
  updateAll();
}

function onUnequipWeapon(): void {
  if (!game || overlayMode !== 'equip' || !equipLoc) return;
  const res = unequipWeaponAt(game, equipLoc);
  if (!res.ok) {
    toast(res.message);
    sfx('error');
    return;
  }
  toast('已卸下武器');
  sfx('click');
  renderEquipModal();
  updateAll();
}

function onAutoEquipWeapons(): void {
  if (!game) return;
  const res = autoEquipWeapons(game);
  if (!res.ok) {
    toast(res.message);
    sfx('error');
    return;
  }
  toast(res.message);
  sfx('click');
  if (overlayMode === 'equip') renderEquipModal();
  updateAll();
}

// ---------- 准备阶段操作 ----------

function onBuySlot(i: number): void {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return;
  const slotValue = game.shop.slots[i];
  const res = buyUnit(game, i);
  if (!res.ok) {
    toast(res.message);
    sfx('error');
    return;
  }
  if (res.weaponId) {
    const weapon = getWeaponById(res.weaponId);
    toast(`已购买 ${weapon?.name ?? '装备'}，可点击「装备武器」给角色装备`);
    sfx('buy');
    updateAll();
    return;
  }
  if (slotValue && !slotValue.startsWith('weapon:')) {
    recordPurchase(save, slotValue, 1);
    if (res.merged) {
      for (const m of res.merged) recordUnitStar(save, m.defId, m.star);
    }
    saveSave(save);
  }
  if (res.merged && res.merged.length) {
    const last = res.merged[res.merged.length - 1];
    const def = UNIT_MAP[last.defId];
    toast(`合成！${def?.name ?? ''} 升至 ${last.star}★`, 'fusion');
    sfx('merge');
  } else {
    sfx('buy');
  }
  updateAll();
}

function onRefresh(): void {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return;
  const res = refreshShop(game);
  if (!res.ok) {
    toast(res.message);
    sfx('error');
    return;
  }
  selected = null;
  hideTooltip();
  sfx('refresh');
  updateAll();
}

function onBuyXp(): boolean {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return false;
  const res = buyXp(game);
  if (!res.ok) {
    toast(res.message);
    return false;
  }
  sfx('xp');
  if (res.leveled && res.leveled > 0) toast(`升级！当前等级 ${res.level}`);
  updateAll();
  return true;
}

function sellAt(loc: UnitLocation): void {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return;
  const res = sellUnit(game, loc);
  if (!res.ok) {
    toast(res.message);
    sfx('error');
    return;
  }
  toast(res.message);
  sfx('sell');
  if (selected && selected.zone === loc.zone && selected.index === loc.index) selected = null;
  dragGhost = null;
  hideTooltip();
  updateAll();
}

function onSell(): void {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return;
  if (!selected) {
    toast('先选中一个单位');
    return;
  }
  sellAt(selected);
}

function onToggleLock(): void {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return;
  const res = toggleShopLock(game);
  toast(res.message);
  sfx(res.ok ? 'click' : 'error');
  updateAll();
}

function onAutoDeploy(): void {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return;
  const res = autoDeploy(game);
  toast(res.message);
  sfx(res.ok ? 'click' : 'error');
  selected = null;
  dragGhost = null;
  updateAll();
}

function doMove(from: UnitLocation, to: UnitLocation): void {
  if (!game || screen !== 'game' || game.phase !== 'prepare') return;
  const res = moveUnit(game, from, to);
  if (!res.ok) {
    toast(res.message);
    sfx('error');
  }
  selected = null;
  dragGhost = null;
  hideTooltip();
  updateAll();
}

// ---------- 战斗回放与结算 ----------

function updateSpeedButtons(): void {
  const b1 = document.getElementById('btnSpeed1');
  const b2 = document.getElementById('btnSpeed2');
  if (b1) b1.classList.toggle('on', save.settings.speed === 1);
  if (b2) b2.classList.toggle('on', save.settings.speed === 2);
}

function setBattleSpeed(speed: 1 | 2): void {
  save.settings.speed = speed;
  saveSave(save);
  replay?.setSpeed(speed);
  updateSpeedButtons();
}

function onSkipBattle(): void {
  if (replay && replay.isActive) replay.skip();
}

function showBattleHud(opponentName: string): void {
  const hud = document.getElementById('battleHud');
  const title = document.getElementById('battleTitle');
  if (hud) hud.classList.remove('hidden');
  if (title) title.textContent = `战斗：你 vs ${opponentName}`;
  updateSpeedButtons();
}

function onReady(): void {
  if (!game || game.phase !== 'prepare') return;
  stopPrepareTimer();
  stopXpHold();
  selected = null;
  hover = null;
  dragGhost = null;
  hideTooltip();
  if (boardInput) boardInput.setEnabled(false);
  sfx('ready');
  bgm.setScene('battle');
  const report = finishPrepare(game);
  if (report.playerBattle) {
    showBattleHud(report.playerOpponentName ?? '对手');
    replay!.start(report.playerBattle, onBattleFinished, {
      speed: save.settings.speed,
      damageNumbers: save.settings.damageNumbers,
      sound: save.settings.sound,
    });
    updateAll();
  } else {
    updateAll();
    onBattleFinished();
  }
  syncTutorial();
}

function onBattleFinished(): void {
  if (!game || !game.report) return;
  hideBattleHud();
  showSettleOverlay();
}

function showSettleOverlay(): void {
  if (!game || !game.report) return;
  const overlay = document.getElementById('overlay');
  if (!overlay) return;
  overlayMode = 'settle';
  overlay.innerHTML = settleOverlayHtml(game, game.report);
  overlay.classList.remove('hidden');
  sfx(game.report.playerResult === 'lose' ? 'lose' : 'win');
  clearSettleTimer();
  settleTimer = window.setTimeout(() => {
    settleTimer = null;
    continueFromSettle();
  }, 3000);
  updateAll();
  syncTutorial();
}

function continueFromSettle(): void {
  if (!game || overlayMode !== 'settle' || !game.report) return;
  clearSettleTimer();
  overlayMode = 'none';
  hideOverlay();
  continueAfterSettle(game);
  afterContinue();
}

function afterContinue(): void {
  if (!game) return;
  if (game.phase === 'over') {
    showResult();
    return;
  }
  if (game.phase === 'augment' && game.augmentChoices) {
    showAugmentModal();
    return;
  }
  if (game.phase === 'event' && game.eventChoices) {
    showEventModal();
    return;
  }
  if (game.phase === 'prepare') {
    if (boardInput) boardInput.setEnabled(true);
    enterPreparePhase();
  }
}

function showResult(): void {
  if (!game) return;
  bgm.setScene('result');
  const g = game;
  if (!gameOverRecorded) {
    gameOverRecorded = true;
    const comp = playerBoardUnits(g).map((u) => u.defId);
    recordBattleResult(save, {
      difficulty: g.difficulty,
      rank: g.finalRank ?? 8,
      rounds: g.finalRound ?? g.round,
      comp,
    });
    saveSave(save);
  }
  overlayMode = 'none';
  hideOverlay();
  hideBattleHud();
  stopAllTimers();
  hideTooltip();
  if (boardInput) boardInput.setEnabled(false);
  const rank = g.finalRank ?? 8;
  const rounds = g.finalRound ?? g.round;
  const comp = playerBoardUnits(g);
  // 先展示角色立绘界面（点击任意处进入结算数据界面）
  resultStage = 'portrait';
  app.innerHTML = portraitScreenHtml({ victory: rank === 1, rank, rounds, units: comp });
  document.getElementById('portraitScreen')?.addEventListener('click', () => showResultData());
  syncTutorial();
}

function showResultData(): void {
  if (!game || resultStage !== 'portrait') return;
  resultStage = 'data';
  const g = game;
  const rank = g.finalRank ?? 8;
  const rounds = g.finalRound ?? g.round;
  const comp = playerBoardUnits(g);
  const ranking = [...g.players].sort((a, b) => {
    const pa = a.placement ?? 99;
    const pb = b.placement ?? 99;
    if (pa !== pb) return pa - pb;
    return b.hp - a.hp || a.id - b.id;
  });
  app.innerHTML = `<div class="screen result-screen">
    <div class="result-card">
      <img class="result-banner" src="${resultUrl(rank === 1 ? 'victory' : 'defeat')}" alt="" />
      <div class="result-badge ${rank === 1 ? 'first' : ''}">第 ${rank} 名</div>
      <h2 class="result-title">${resultRankText(rank)}</h2>
      <p class="result-sub">到达第 ${rounds} 回合 · 难度 ${DIFFICULTY_NAMES[g.difficulty]}</p>
      <h3>终局阵容</h3>
      <div class="comp-row">${compTokensHtml(comp, 8)}</div>
      <div class="result-cols">
        <div class="result-box">
          <h3>名次一览</h3>
          <ol class="rank-list">
            ${ranking
              .map((p) => {
                const rk = p.placement !== null ? String(p.placement) : '—';
                const rp =
                  p.placement !== null
                    ? p.isHuman
                      ? '你'
                      : `第 ${p.placement} 名`
                    : `存活 · ${p.hp} HP`;
                return `<li class="${p.isHuman ? 'me' : ''}"><span class="rk">${rk}</span><span class="rn">${esc(p.name)}</span><span class="rp">${rp}</span></li>`;
              })
              .join('')}
          </ol>
        </div>
        <div class="result-box">
          <h3>终局武将</h3>
          <div class="used-units">${
            comp.length
              ? comp
                  .map(
                    (u) =>
                      `<span class="used-chip">${esc(UNIT_MAP[u.defId]?.name ?? u.defId)} ${'★'.repeat(u.star)}</span>`
                  )
                  .join('')
              : '<span class="dim">场上无武将</span>'
          }</div>
        </div>
      </div>
      <div class="result-actions">
        <button class="btn primary big" id="btnAgain">再来一局</button>
        <button class="btn" id="btnToTitle">返回标题</button>
      </div>
    </div>
    <div id="tooltip" class="tooltip hidden"></div>
  </div>`;
  document.getElementById('btnAgain')!.addEventListener('click', () => startNewGame(g.difficulty));
  document.getElementById('btnToTitle')!.addEventListener('click', renderTitle);
}

// ---------- 键盘 ----------

function onSpace(): void {
  if (screen === 'codex') return;
  if (screen !== 'game' || !game) return;
  if (resultStage === 'portrait') {
    showResultData();
    return;
  }
  if (overlayMode === 'settings') {
    closeGameSettings();
    return;
  }
  if (overlayMode === 'opening' || overlayMode === 'augment' || overlayMode === 'event' || overlayMode === 'equip') return;
  if (game.phase === 'prepare') {
    onReady();
    return;
  }
  if (game.phase === 'battle') {
    if (overlayMode === 'settle') {
      continueFromSettle();
      return;
    }
    if (replay && replay.isActive) replay.skip();
  }
}

function unlockAudio(): void {
  bgm.unlock();
}

// 记录最近一次指针类型：触摸设备不展示悬停 tooltip，避免移动端点按后残留
window.addEventListener(
  'pointerdown',
  (e) => {
    lastPointerType = e.pointerType || 'mouse';
    if (e.pointerType === 'touch') hideTooltip();
  },
  true
);

setSfxEnabled(save.settings.sound);
setSfxVolume(save.settings.sfxVolume);
bgm.setVolume(save.settings.bgmVolume);
bgm.setMuted(save.settings.bgmMuted);
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && screen === 'codex') {
    const root = document.getElementById('codexDetail');
    if (root && root.innerHTML.trim()) {
      e.preventDefault();
      closeCodexUnitDetail();
      sfx('click');
    }
  }
});
bindKeyboard({
  onSpace,
  onRefresh,
  onBuyXp: () => {
    onBuyXp();
  },
  onSell,
  onBuySlot: onBuySlot,
});

renderTitle();
