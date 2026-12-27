import { CLASS_NAMES, FACTION_COLORS, FACTION_NAMES, UNIT_MAP } from '../core/content';
import type { BattleEvent, BattleResult, Faction, UnitClass, UnitInstance } from '../core/types';
import type { UnitLocation } from '../core/shop';
import { sfx } from './audio';
import { SCENE_URLS, avatarUrl, drawImageCover, getLoadedImage } from './assets';
import { BattleFxManager } from './battleFx';
import {
  ATTACK_HIT_DELAY,
  SKILL_FX_COOLDOWN,
  selectAttackStartFx,
  selectNormalHitFx,
  selectSkillCastFx,
  selectSkillHitFx,
  type BattleFxRequest,
} from './battleFxRules';

export const COST_COLORS: Record<number, string> = {
  1: '#9aa7b5',
  2: '#5cc98f',
  3: '#4b9cf0',
  4: '#c06be8',
  5: '#f0b93a',
};

const FONT = '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif';

// ---------- 准备棋盘尺寸 ----------
const PREP_W = 460;
const PREP_H = 548;
const BX0 = 18;
const BY0 = 28;
const BCELL = 100;
const BGAP = 8;
const BENCH_X0 = 20;
const BENCH_Y0 = 470;
const BENCH_W = 49;
const BENCH_H = 62;
const BENCH_GAP = 4;

// ---------- 战斗回放尺寸 ----------
const BAT_W = 700;
const BAT_H = 384;
const BAT_CELL = 68;
const BAT_GAP = 6;
const BAT_X0 = Math.round((BAT_W - (8 * BAT_CELL + 7 * BAT_GAP)) / 2);
const BAT_Y0 = 46;

export interface TokenOpts {
  defId?: string;
  name: string;
  cost: number;
  faction: string;
  cls: string;
  star: number;
  selected?: boolean;
  dim?: boolean;
  /** 已装备武器：左上/右上角绘制小菱形标记 */
  weapon?: boolean;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function drawToken(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  o: TokenOpts
): void {
  const costColor = COST_COLORS[o.cost] ?? '#9aa7b5';
  const factionColor = FACTION_COLORS[o.faction] ?? '#888';
  const cx = x + w / 2;
  const cy = y + h / 2;
  const avatar = o.defId ? getLoadedImage(avatarUrl(o.defId)) : null;
  ctx.save();
  if (o.dim) ctx.globalAlpha = 0.4;

  // 底座
  roundRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = '#1c1714';
  ctx.fill();

  if (avatar) {
    // 像素头像：铺满内侧圆角区域（关闭平滑保持像素块锐利）
    ctx.save();
    roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 8);
    ctx.clip();
    const prevSmooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    drawImageCover(ctx, avatar, x + 4, y + 4, w - 8, h - 8);
    ctx.imageSmoothingEnabled = prevSmooth;
    ctx.restore();
    // 底部名字条
    const barH = Math.max(15, Math.round(h * 0.24));
    ctx.fillStyle = 'rgba(10, 8, 7, 0.82)';
    ctx.fillRect(x + 4, y + h - 4 - barH, w - 8, barH);
  } else {
    // 阵营色面板（无头像时的程序化回退）
    ctx.save();
    roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 8);
    ctx.clip();
    ctx.fillStyle = factionColor;
    ctx.globalAlpha *= 0.32;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = o.dim ? 0.4 : 1;
    // 对角高光
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(255,255,255,0.10)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    // 职业形状装饰
    ctx.save();
    ctx.strokeStyle = factionColor;
    ctx.globalAlpha *= 0.9;
    ctx.lineWidth = 2;
    if (o.cls === 'strategist') {
      ctx.beginPath();
      ctx.arc(cx, cy - h * 0.06, w * 0.3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (o.cls === 'archer') {
      const r = w * 0.3;
      ctx.beginPath();
      ctx.moveTo(cx, cy - h * 0.06 - r);
      ctx.lineTo(cx + r, cy - h * 0.06);
      ctx.lineTo(cx, cy - h * 0.06 + r);
      ctx.lineTo(cx - r, cy - h * 0.06);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.strokeRect(x + w * 0.22, cy - h * 0.06 - w * 0.26, w * 0.56, w * 0.52);
    }
    ctx.restore();
  }

  // 星级
  ctx.fillStyle = '#ffd166';
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★'.repeat(Math.min(3, o.star)), cx, y + 13);

  // 已装备武器标记
  if (o.weapon) {
    const wx = x + w - 15;
    const wy = y + 6;
    ctx.beginPath();
    ctx.moveTo(wx + 4, wy);
    ctx.lineTo(wx + 8, wy + 4);
    ctx.lineTo(wx + 4, wy + 8);
    ctx.lineTo(wx, wy + 4);
    ctx.closePath();
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0e0a1c';
    ctx.stroke();
  }

  // 名字
  const nameSize = avatar
    ? Math.max(10, Math.min(16, Math.round(Math.min(w, h) * 0.16)))
    : o.name.length >= 3
      ? 19
      : 24;
  ctx.font = `bold ${nameSize}px ${FONT}`;
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  const nameY = avatar ? y + h - Math.round(Math.max(15, h * 0.24) / 2) - 2 : cy - 2;
  ctx.strokeText(o.name, cx, nameY);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(o.name, cx, nameY);

  // 职业小字（仅在无头像回退时显示）
  if (!avatar) {
    ctx.font = `10px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillText(`${FACTION_NAMES[o.faction] ?? ''}·${CLASS_NAMES[o.cls] ?? ''}`, cx, y + h - 13);
  }

  // 边框（费用色）
  roundRect(ctx, x + 1, y + 1, w - 2, h - 2, 9);
  ctx.lineWidth = o.star >= 2 ? 3 : 2;
  ctx.strokeStyle = costColor;
  ctx.stroke();

  if (o.selected) {
    roundRect(ctx, x - 3, y - 3, w + 6, h + 6, 12);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffe08a';
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

function setupCanvas(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
  const dpr = Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D 不可用');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function prepBoardCellRect(i: number): { x: number; y: number } {
  const r = Math.floor(i / 4);
  const c = i % 4;
  return { x: BX0 + c * (BCELL + BGAP), y: BY0 + r * (BCELL + BGAP) };
}

function prepBenchCellRect(i: number): { x: number; y: number } {
  return { x: BENCH_X0 + i * (BENCH_W + BENCH_GAP), y: BENCH_Y0 };
}

export interface BoardViewState {
  board: (UnitInstance | null)[];
  bench: (UnitInstance | null)[];
  selected: UnitLocation | null;
  hover: UnitLocation | null;
  dragGhost?: { defId: string; star: number; lx: number; ly: number } | null;
}

export class BoardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = setupCanvas(canvas, PREP_W, PREP_H);
  }

  draw(state: BoardViewState): void {
    const dpr = Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (
      this.canvas.width !== Math.round(PREP_W * dpr) ||
      this.canvas.height !== Math.round(PREP_H * dpr)
    ) {
      this.ctx = setupCanvas(this.canvas, PREP_W, PREP_H);
    }
    this.canvas.dataset.mode = 'prepare';
    const ctx = this.ctx;
    ctx.clearRect(0, 0, PREP_W, PREP_H);
    // 背景（像素棋盘底图 + 暗色遮罩保证可读性；未加载时回退纯色）
    const bg = getLoadedImage(SCENE_URLS.board);
    if (bg) {
      ctx.save();
      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      drawImageCover(ctx, bg, 0, 0, PREP_W, PREP_H);
      ctx.imageSmoothingEnabled = prevSmooth;
      ctx.fillStyle = 'rgba(20, 17, 15, 0.7)';
      ctx.fillRect(0, 0, PREP_W, PREP_H);
      ctx.restore();
    } else {
      ctx.fillStyle = '#14110f';
      ctx.fillRect(0, 0, PREP_W, PREP_H);
    }

    // 后排/前排提示
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('← 后排', BX0 + 2, 13);
    ctx.textAlign = 'right';
    ctx.fillText('前排 →（紧邻对手）', BX0 + 4 * BCELL + 3 * BGAP - 2, 13);
    ctx.textAlign = 'left';
    ctx.fillText('备战席（不参战、不计羁绊）', BENCH_X0, 459);

    // 棋盘格
    for (let i = 0; i < 16; i++) {
      const { x, y } = prepBoardCellRect(i);
      const isHover = state.hover && state.hover.zone === 'board' && state.hover.index === i;
      roundRect(ctx, x, y, BCELL, BCELL, 10);
      ctx.fillStyle = isHover ? 'rgba(255,209,102,0.10)' : 'rgba(255,255,255,0.035)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = isHover ? 'rgba(255,209,102,0.5)' : 'rgba(255,255,255,0.07)';
      ctx.stroke();
    }
    // 备战席格
    for (let i = 0; i < 8; i++) {
      const { x, y } = prepBenchCellRect(i);
      const isHover = state.hover && state.hover.zone === 'bench' && state.hover.index === i;
      roundRect(ctx, x, y, BENCH_W, BENCH_H, 8);
      ctx.fillStyle = isHover ? 'rgba(255,209,102,0.12)' : 'rgba(255,255,255,0.03)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = isHover ? 'rgba(255,209,102,0.5)' : 'rgba(255,255,255,0.06)';
      ctx.stroke();
    }

    // 棋盘单位
    state.board.forEach((u, i) => {
      if (!u) return;
      const def = UNIT_MAP[u.defId];
      if (!def) return;
      const { x, y } = prepBoardCellRect(i);
      const selected =
        state.selected?.zone === 'board' && state.selected.index === i;
      drawToken(ctx, x, y, BCELL, BCELL, {
        defId: def.id,
        name: def.name,
        cost: def.cost,
        faction: def.faction,
        cls: def.class,
        star: u.star,
        selected: !!selected,
        weapon: !!u.weaponId,
      });
    });
    // 备战席单位
    state.bench.forEach((u, i) => {
      if (!u) return;
      const def = UNIT_MAP[u.defId];
      if (!def) return;
      const { x, y } = prepBenchCellRect(i);
      const selected =
        state.selected?.zone === 'bench' && state.selected.index === i;
      drawToken(ctx, x, y, BENCH_W, BENCH_H, {
        defId: def.id,
        name: def.name,
        cost: def.cost,
        faction: def.faction,
        cls: def.class,
        star: u.star,
        selected: !!selected,
        weapon: !!u.weaponId,
      });
    });

    // 拖拽影子
    if (state.dragGhost) {
      const def = UNIT_MAP[state.dragGhost.defId];
      if (def) {
        ctx.save();
        ctx.globalAlpha = 0.82;
        drawToken(ctx, state.dragGhost.lx - 34, state.dragGhost.ly - 34, 68, 68, {
          defId: state.dragGhost.defId,
          name: def.name,
          cost: def.cost,
          faction: def.faction,
          cls: def.class,
          star: state.dragGhost.star,
        });
        ctx.restore();
      }
    }
  }

  /** 客户端坐标 → 逻辑坐标命中（棋盘/备战席格子，含空格） */
  hitTest(clientX: number, clientY: number): UnitLocation | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const lx = ((clientX - rect.left) * PREP_W) / rect.width;
    const ly = ((clientY - rect.top) * PREP_H) / rect.height;
    // 棋盘
    if (lx >= BX0 && ly >= BY0) {
      const c = Math.floor((lx - BX0) / (BCELL + BGAP));
      const r = Math.floor((ly - BY0) / (BCELL + BGAP));
      if (r >= 0 && r < 4 && c >= 0 && c < 4) {
        const x = BX0 + c * (BCELL + BGAP);
        const y = BY0 + r * (BCELL + BGAP);
        if (lx <= x + BCELL && ly <= y + BCELL) {
          return { zone: 'board', index: r * 4 + c };
        }
      }
    }
    // 备战席
    if (ly >= BENCH_Y0 && ly <= BENCH_Y0 + BENCH_H && lx >= BENCH_X0) {
      const i = Math.floor((lx - BENCH_X0) / (BENCH_W + BENCH_GAP));
      if (i >= 0 && i < 8) {
        const x = BENCH_X0 + i * (BENCH_W + BENCH_GAP);
        if (lx <= x + BENCH_W) return { zone: 'bench', index: i };
      }
    }
    return null;
  }
}

// ============================================================
// 战斗回放
// ============================================================

interface ReplayUnit {
  uid: number;
  defId: string;
  name: string;
  star: number;
  team: 0 | 1;
  cost: number;
  faction: Faction;
  cls: UnitClass;
  gx: number; // 网格列 0..7
  gy: number; // 网格行 0..3
  animFromX: number | null;
  animFromY: number | null;
  animStart: number;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  shield: number;
  alive: boolean;
  diedAt: number;
  flashUntil: number;
  attackUntil: number;
  attackTargetUid: number | null;
  castUntil: number;
  castText: string;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  born: number;
  dur: number;
}

const EFFECT_LABELS: Record<string, string> = {
  stun: '眩晕',
  taunt: '嘲讽',
  slow: '减速',
  asMod: '攻速↑',
  sunder: '破甲',
  vulnerable: '易伤',
  silence: '沉默',
  atkMod: '攻击变化',
  dmgUp: '增伤',
  dmgReduce: '减伤',
  burn: '',
};

function battleCellCenterX(c: number): number {
  return BAT_X0 + c * (BAT_CELL + BAT_GAP) + BAT_CELL / 2;
}
function battleCellCenterY(r: number): number {
  return BAT_Y0 + r * (BAT_CELL + BAT_GAP) + BAT_CELL / 2;
}

export interface ReplayOptions {
  speed: 1 | 2;
  damageNumbers: boolean;
  sound?: boolean;
}

export class BattleReplay {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null = null;
  private units: ReplayUnit[] = [];
  private map = new Map<number, ReplayUnit>();
  private events: BattleEvent[] = [];
  private idx = 0;
  private time = 0;
  private lastEventT = 0;
  private speed: 1 | 2 = 1;
  private active = false;
  private finished = false;
  private floatTexts: FloatText[] = [];
  private damageNumbers = true;
  private soundEnabled = true;
  private lastHitSfx = -1;
  private raf = 0;
  private lastFrame = 0;
  private paused = false;
  private onFinish: (() => void) | null = null;
  private floatSeq = 0;
  private fx = new BattleFxManager();
  private pendingHits: { at: number; ev: BattleEvent; dstUid: number }[] = [];
  private skillFxAt = new Map<string, number>();
  private skipping = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  get isActive(): boolean {
    return this.active;
  }

  get isPaused(): boolean {
    return this.active && this.paused;
  }

  /** 暂停回放（保留当前进度），再次调用 resume() 继续 */
  pause(): void {
    if (!this.active || this.paused) return;
    this.paused = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  resume(): void {
    if (!this.active || !this.paused) return;
    this.paused = false;
    this.lastFrame = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  start(battle: BattleResult, onFinish: () => void, opts: ReplayOptions): void {
    this.stop();
    this.ctx = setupCanvas(this.canvas, BAT_W, BAT_H);
    this.canvas.dataset.mode = 'battle';
    this.speed = opts.speed;
    this.damageNumbers = opts.damageNumbers;
    this.soundEnabled = opts.sound !== false;
    this.lastHitSfx = -1;
    this.onFinish = onFinish;
    this.events = battle.events;
    this.idx = 0;
    this.time = 0;
    this.floatTexts = [];
    this.finished = false;
    this.paused = false;
    this.floatSeq = 0;
    this.pendingHits = [];
    this.skillFxAt.clear();
    this.fx.clear();
    this.lastEventT = this.events.length ? this.events[this.events.length - 1].t : 0;
    this.units = battle.initial.map((u) => {
      const def = UNIT_MAP[u.defId];
      return {
        uid: u.uid,
        defId: u.defId,
        name: def?.name ?? u.defId,
        star: u.star,
        team: u.team,
        cost: def?.cost ?? 1,
        faction: def?.faction ?? 'qun',
        cls: def?.class ?? 'vanguard',
        gx: u.c,
        gy: u.r,
        animFromX: null,
        animFromY: null,
        animStart: 0,
        hp: u.hp,
        maxHp: u.maxHp,
        mana: u.mana,
        maxMana: u.maxMana,
        shield: u.shield,
        alive: u.alive,
        diedAt: -999,
        flashUntil: -1,
        attackUntil: -1,
        attackTargetUid: null,
        castUntil: -1,
        castText: '',
      };
    });
    this.map = new Map(this.units.map((u) => [u.uid, u]));
    this.active = true;
    this.lastFrame = 0;
    this.render();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.active = false;
    this.paused = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.fx.clear();
    this.pendingHits = [];
  }

  setSpeed(speed: 1 | 2): void {
    this.speed = speed;
  }

  skip(): void {
    if (!this.active) return;
    this.skipping = true;
    while (this.idx < this.events.length) {
      this.applyEvent(this.events[this.idx]);
      this.idx++;
    }
    this.skipping = false;
    this.pendingHits = [];
    this.fx.clear();
    this.time = this.lastEventT;
    this.floatTexts = [];
    for (const u of this.units) {
      u.attackUntil = -1;
      u.castUntil = -1;
      u.flashUntil = -1;
      u.animFromX = null;
    }
    this.render();
    this.finish();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.active = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.pendingHits = [];
    this.fx.clear();
    const cb = this.onFinish;
    this.onFinish = null;
    if (cb) cb();
  }

  private frame = (ts: number): void => {
    if (!this.active) return;
    if (!this.lastFrame) this.lastFrame = ts;
    const dt = Math.min(0.1, Math.max(0, (ts - this.lastFrame) / 1000));
    this.lastFrame = ts;
    this.update(dt);
    if (!this.active) return;
    this.render();
    this.raf = requestAnimationFrame(this.frame);
  };

  private update(dt: number): void {
    const battleDt = dt * this.speed;
    this.fx.update(battleDt);
    this.time += battleDt;
    while (this.idx < this.events.length && this.events[this.idx].t <= this.time + 1e-9) {
      this.applyEvent(this.events[this.idx]);
      this.idx++;
    }
    if (this.pendingHits.length) {
      const due: { at: number; ev: BattleEvent; dstUid: number }[] = [];
      const rest: { at: number; ev: BattleEvent; dstUid: number }[] = [];
      for (const p of this.pendingHits) {
        if (p.at <= this.time + 1e-9) due.push(p);
        else rest.push(p);
      }
      if (due.length) {
        this.pendingHits = rest;
        due.sort((a, b) => a.at - b.at);
        for (const p of due) {
          const dst = this.map.get(p.dstUid);
          if (dst) this.applyHitFeedback(p.ev, dst);
        }
      }
    }
    if (this.floatTexts.length) {
      this.floatTexts = this.floatTexts.filter((f) => this.time - f.born < f.dur);
    }
    const tailDone = this.time >= this.lastEventT + 0.9;
    const pendingDone = this.pendingHits.length === 0;
    const fxDone = !this.fx.hasActive || this.time >= this.lastEventT + 2.0;
    if (this.idx >= this.events.length && tailDone && pendingDone && fxDone) {
      this.finish();
    }
  }

  private pushFloat(uid: number | undefined, text: string, color: string, size: number, dur = 0.85): void {
    if (!this.damageNumbers) return;
    const u = uid !== undefined ? this.map.get(uid) : undefined;
    if (!u) return;
    const baseX = battleCellCenterX(u.gx) + ((u.uid % 3) - 1) * 9;
    let baseY = battleCellCenterY(u.gy) - 30;
    // 同位置短时间内已有飘字时向上错开，避免数字重叠
    const overlapping = this.floatTexts.filter(
      (f) => Math.abs(f.x - baseX) < 34 && this.time - f.born < 0.26
    ).length;
    baseY -= overlapping * 14;
    this.floatSeq++;
    this.floatTexts.push({
      x: baseX,
      y: baseY,
      text,
      color,
      size,
      born: this.time,
      dur,
    });
  }

  private spawnFxAt(
    req: BattleFxRequest,
    anchor: ReplayUnit,
    src: ReplayUnit | undefined,
    dst: ReplayUnit | null
  ): void {
    const groundOffset = req.effect === 'fireRing' || req.effect === 'heavyCleave' ? 10 : 0;
    const x = battleCellCenterX(anchor.gx);
    const y = battleCellCenterY(anchor.gy) + groundOffset;
    const flip = !!(src && dst && battleCellCenterX(dst.gx) < battleCellCenterX(src.gx));
    this.fx.spawn(req, { x, y, flip });
  }

  private applyHitFeedback(ev: BattleEvent, dst: ReplayUnit): void {
    dst.flashUntil = this.time + 0.14;
    if (ev.crit && this.soundEnabled) sfx('crit');
    const value = ev.value ?? 0;
    const self = ev.srcUid !== undefined && ev.srcUid === ev.dstUid;
    const color =
      ev.dmgType === 'magic' ? '#c9a0ff' : ev.dmgType === 'true' ? '#f2f2f2' : '#ffc266';
    if (ev.text) {
      this.pushFloat(dst.uid, `${ev.text} -${value}`, '#ff9d9d', 12, 0.8);
    } else if (value > 0) {
      const crit = !!ev.crit;
      this.pushFloat(
        dst.uid,
        `${self ? '-' : ''}${value}${crit ? ' 暴击' : ''}`,
        color,
        crit ? 19 : 15
      );
    }

    const src = ev.srcUid !== undefined ? this.map.get(ev.srcUid) : undefined;
    if (ev.attack) {
      const req = selectNormalHitFx(!!ev.crit);
      this.spawnFxAt(req, dst, src, dst);
      return;
    }
    if (ev.dot || ev.burn || ev.extra) return;
    const req = selectSkillHitFx(ev.skillId);
    if (!req) return;
    if (req.oncePerCast) {
      const key = `${ev.srcUid ?? -1}:${ev.skillId ?? ''}`;
      const last = this.skillFxAt.get(key);
      if (last !== undefined && this.time - last < SKILL_FX_COOLDOWN) return;
      this.skillFxAt.set(key, this.time);
    }
    const anchor = req.anchor === 'self' ? src ?? dst : dst;
    this.spawnFxAt(req, anchor, src, dst);
  }

  private applyEvent(ev: BattleEvent): void {
    switch (ev.type) {
      case 'move': {
        const u = ev.srcUid !== undefined ? this.map.get(ev.srcUid) : undefined;
        if (!u || !ev.from || !ev.to) return;
        u.animFromX = battleCellCenterX(ev.from[1]);
        u.animFromY = battleCellCenterY(ev.from[0]);
        u.animStart = this.time;
        u.gx = ev.to[1];
        u.gy = ev.to[0];
        return;
      }
      case 'attack': {
        const u = ev.srcUid !== undefined ? this.map.get(ev.srcUid) : undefined;
        if (!u) return;
        u.attackUntil = this.time + 0.22;
        u.attackTargetUid = ev.dstUid ?? null;
        if (u.maxMana > 0) u.mana = Math.min(u.maxMana, u.mana + 10);
        const tgt = ev.dstUid !== undefined ? this.map.get(ev.dstUid) : undefined;
        if (tgt && !this.skipping) {
          const req = selectAttackStartFx({ defId: u.defId, cls: u.cls, faction: u.faction });
          const sx = battleCellCenterX(u.gx);
          const sy = battleCellCenterY(u.gy);
          const tx = battleCellCenterX(tgt.gx);
          const ty = battleCellCenterY(tgt.gy);
          this.fx.spawn(req, { x: sx, y: sy, toX: tx, toY: ty, flip: tx < sx });
        }
        if (this.soundEnabled && this.time - this.lastHitSfx >= 0.07) {
          this.lastHitSfx = this.time;
          sfx('hit');
        }
        return;
      }
      case 'cast': {
        const u = ev.srcUid !== undefined ? this.map.get(ev.srcUid) : undefined;
        if (!u) return;
        u.mana = 0;
        u.castUntil = this.time + 1.0;
        u.castText = ev.text ?? '';
        if (ev.hpAfter !== undefined) u.hp = ev.hpAfter;
        if (ev.shieldAfter !== undefined) u.shield = ev.shieldAfter;
        const castReq = selectSkillCastFx(ev.skillId);
        if (castReq && !this.skipping) this.spawnFxAt(castReq, u, u, null);
        if (this.soundEnabled) sfx('cast');
        return;
      }
      case 'damage': {
        const dst = ev.dstUid !== undefined ? this.map.get(ev.dstUid) : undefined;
        if (!dst) return;
        if (ev.hpAfter !== undefined) dst.hp = ev.hpAfter;
        if (ev.shieldAfter !== undefined) dst.shield = ev.shieldAfter;
        if (ev.manaAfter !== undefined) dst.mana = ev.manaAfter;
        if (ev.attack && !this.skipping) {
          this.pendingHits.push({ at: this.time + ATTACK_HIT_DELAY, ev, dstUid: dst.uid });
          return;
        }
        if (!this.skipping) this.applyHitFeedback(ev, dst);
        return;
      }
      case 'heal': {
        const dst = ev.dstUid !== undefined ? this.map.get(ev.dstUid) : undefined;
        if (!dst) return;
        if (ev.hpAfter !== undefined) dst.hp = ev.hpAfter;
        if (ev.shieldAfter !== undefined) dst.shield = ev.shieldAfter;
        if (ev.manaAfter !== undefined) dst.mana = ev.manaAfter;
        const v = ev.value ?? 0;
        if (v > 0) this.pushFloat(dst.uid, `+${v}`, '#7ce38b', 14);
        return;
      }
      case 'shield': {
        const dst = ev.dstUid !== undefined ? this.map.get(ev.dstUid) : undefined;
        if (!dst) return;
        if (ev.hpAfter !== undefined) dst.hp = ev.hpAfter;
        if (ev.shieldAfter !== undefined) dst.shield = ev.shieldAfter;
        const v = ev.value ?? 0;
        if (this.soundEnabled && v >= 100) sfx('shield');
        if (v > 0) this.pushFloat(dst.uid, `护盾 +${v}`, '#7fd4ff', 13);
        return;
      }
      case 'effect': {
        const dst = ev.dstUid !== undefined ? this.map.get(ev.dstUid) : undefined;
        if (!dst) return;
        if (ev.text === 'burn') return; // 灼烧每 tick 有伤害数字，不重复提示
        const label = EFFECT_LABELS[ev.text ?? ''] ?? ev.text ?? '';
        if (!label) return;
        this.pushFloat(dst.uid, label, '#b9a8d6', 11, 0.7);
        return;
      }
      case 'death': {
        const u = ev.dstUid !== undefined ? this.map.get(ev.dstUid) : undefined;
        if (!u) return;
        u.alive = false;
        u.diedAt = this.time;
        u.hp = 0;
        u.shield = 0;
        if (this.soundEnabled) sfx('death');
        return;
      }
      case 'tickEnd':
        return;
      default:
        return;
    }
  }

  private render(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, BAT_W, BAT_H);
    // 背景（像素战场底图 + 暗色遮罩；未加载时回退纯色）
    const bg = getLoadedImage(SCENE_URLS.battle);
    if (bg) {
      ctx.save();
      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      drawImageCover(ctx, bg, 0, 0, BAT_W, BAT_H);
      ctx.imageSmoothingEnabled = prevSmooth;
      ctx.fillStyle = 'rgba(20, 17, 15, 0.62)';
      ctx.fillRect(0, 0, BAT_W, BAT_H);
      ctx.restore();
    } else {
      ctx.fillStyle = '#14110f';
      ctx.fillRect(0, 0, BAT_W, BAT_H);
    }

    // 战场格
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 8; c++) {
        const x = BAT_X0 + c * (BAT_CELL + BAT_GAP);
        const y = BAT_Y0 + r * (BAT_CELL + BAT_GAP);
        roundRect(ctx, x, y, BAT_CELL, BAT_CELL, 8);
        ctx.fillStyle = c < 4 ? 'rgba(90,140,220,0.06)' : 'rgba(220,90,80,0.06)';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.stroke();
      }
    }
    // 中线
    const midX = BAT_X0 + 4 * (BAT_CELL + BAT_GAP) - BAT_GAP / 2;
    ctx.strokeStyle = 'rgba(255,209,102,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(midX, BAT_Y0 - 6);
    ctx.lineTo(midX, BAT_Y0 + 4 * BAT_CELL + 3 * BAT_GAP + 6);
    ctx.stroke();

    // 队伍标签
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(120,200,140,0.85)';
    ctx.fillText('我方（左）', BAT_X0, 20);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(235,130,120,0.85)';
    ctx.fillText('对手（右）', BAT_X0 + 8 * BAT_CELL + 7 * BAT_GAP, 20);

    // 地面/背层特效（火环等）绘制在单位下方
    this.fx.draw(ctx, 'back');

    for (const u of this.units) {
      if (!u.alive && this.time - u.diedAt > 0.35) continue;
      const tx = battleCellCenterX(u.gx);
      const ty = battleCellCenterY(u.gy);
      let x = tx;
      let y = ty;
      if (u.animFromX !== null && u.animFromY !== null) {
        const k = (this.time - u.animStart) / 0.25;
        if (k < 1) {
          const e = Math.max(0, k);
          x = u.animFromX + (tx - u.animFromX) * e;
          y = u.animFromY + (ty - u.animFromY) * e;
        } else {
          u.animFromX = null;
          u.animFromY = null;
        }
      }
      // 攻击前冲
      if (u.attackUntil > this.time && u.attackTargetUid !== null) {
        const tgt = this.map.get(u.attackTargetUid);
        if (tgt) {
          const dx = battleCellCenterX(tgt.gx) - tx;
          const dy = battleCellCenterY(tgt.gy) - ty;
          const len = Math.hypot(dx, dy) || 1;
          const k = Math.sin(((u.attackUntil - this.time) / 0.22) * Math.PI);
          x += (dx / len) * 8 * k;
          y += (dy / len) * 8 * k;
        }
      }

      const size = 58;
      const left = x - size / 2;
      const top = y - size / 2;
      const alpha = u.alive ? 1 : Math.max(0, 1 - (this.time - u.diedAt) / 0.35);
      ctx.save();
      ctx.globalAlpha = alpha;
      const costColor = COST_COLORS[u.cost] ?? '#9aa7b5';
      const factionColor = FACTION_COLORS[u.faction] ?? '#888';

      // 底座
      roundRect(ctx, left, top, size, size, 9);
      ctx.fillStyle = '#1c1714';
      ctx.fill();
      const avatar = getLoadedImage(avatarUrl(u.defId));
      if (avatar) {
        // 像素头像
        ctx.save();
        roundRect(ctx, left + 3, top + 3, size - 6, size - 6, 7);
        ctx.clip();
        const prevSmooth = ctx.imageSmoothingEnabled;
        ctx.imageSmoothingEnabled = false;
        drawImageCover(ctx, avatar, left + 3, top + 3, size - 6, size - 6);
        ctx.imageSmoothingEnabled = prevSmooth;
        ctx.restore();
      } else {
        roundRect(ctx, left + 3, top + 3, size - 6, size - 6, 7);
        ctx.fillStyle = factionColor;
        ctx.globalAlpha = alpha * 0.34;
        ctx.fill();
        ctx.globalAlpha = alpha;
      }

      // 施法光环（像素风直角方框）
      if (u.castUntil > this.time) {
        const k = Math.min(1, (u.castUntil - this.time) / 1.0);
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(255,214,102,${0.35 + 0.55 * k})`;
        ctx.strokeRect(left - 4, top - 4, size + 8, size + 8);
      }
      // 受击闪白
      if (u.flashUntil > this.time) {
        roundRect(ctx, left, top, size, size, 9);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fill();
      }

      // 名字
      ctx.font = `bold ${u.name.length >= 3 ? 11 : 13}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.strokeText(u.name, x, y - 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(u.name, x, y - 4);

      // 星级
      if (u.star > 1) {
        ctx.font = `bold 8px ${FONT}`;
        ctx.fillStyle = '#ffd166';
        ctx.fillText('★'.repeat(u.star), x, top + 9);
      }

      // 边框
      roundRect(ctx, left + 1, top + 1, size - 2, size - 2, 8);
      ctx.lineWidth = u.star >= 2 ? 2.5 : 1.8;
      ctx.strokeStyle = costColor;
      ctx.stroke();

      // 血条
      const barW = 54;
      const bx = x - barW / 2;
      const by = y + size / 2 - 14;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, 7);
      ctx.fillStyle = u.team === 0 ? '#4fd47a' : '#e2584f';
      ctx.fillRect(bx, by, barW * Math.max(0, Math.min(1, u.hp / u.maxHp)), 5);
      // 护盾条
      if (u.shield > 0 && u.alive) {
        const sw = barW * Math.min(1, u.shield / u.maxHp);
        ctx.fillStyle = '#8fd8ff';
        ctx.fillRect(bx, by - 3, sw, 2.5);
      }
      // 蓝条
      if (u.maxMana > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(bx, by + 7, barW, 3.5);
        ctx.fillStyle = '#4a9eff';
        ctx.fillRect(bx, by + 7, barW * Math.max(0, Math.min(1, u.mana / u.maxMana)), 3.5);
      }
      ctx.restore();

      // 技能名
      if (u.castUntil > this.time && u.castText) {
        ctx.save();
        ctx.font = `bold 13px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.strokeText(u.castText, x, top - 12);
        ctx.fillStyle = '#ffd166';
        ctx.fillText(u.castText, x, top - 12);
        ctx.restore();
      }
    }

    // 前景特效（斩击、命中、暴击、投射物等）绘制在单位上方、伤害飘字下方
    this.fx.draw(ctx, 'front');

    // 飘字
    for (const f of this.floatTexts) {
      const age = this.time - f.born;
      const k = Math.max(0, Math.min(1, age / f.dur));
      const y = f.y - 28 * (1 - (1 - k) * (1 - k));
      ctx.save();
      ctx.globalAlpha = 1 - k * k;
      ctx.font = `bold ${f.size}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.strokeText(f.text, f.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, y);
      ctx.restore();
    }
  }
}
