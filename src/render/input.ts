import type { UnitLocation } from '../core/shop';
import type { BoardRenderer } from './board';

export interface BoardInputCallbacks {
  getSelected(): UnitLocation | null;
  hasUnit(loc: UnitLocation): boolean;
  onSelect(loc: UnitLocation | null): void;
  onMove(from: UnitLocation, to: UnitLocation): void;
  onHover(loc: UnitLocation | null, clientX: number, clientY: number): void;
  /** 拖拽中（from 为被拖拽单位位置；结束/取消时传 null） */
  onDrag?(from: UnitLocation | null, clientX: number, clientY: number): void;
  /** 拖出画布外释放（用于拖到商店区出售） */
  onDropOutside?(from: UnitLocation, clientX: number, clientY: number): void;
}

function sameLoc(a: UnitLocation | null, b: UnitLocation | null): boolean {
  if (!a || !b) return false;
  return a.zone === b.zone && a.index === b.index;
}

/** 棋盘 canvas 的点击/拖拽交互：主流程为「先选中，再点目标格」；同时支持按住拖拽 */
export class BoardInput {
  private canvas: HTMLCanvasElement;
  private renderer: BoardRenderer;
  private cb: BoardInputCallbacks;
  private enabled = true;
  private drag: { from: UnitLocation; startX: number; startY: number; dragging: boolean } | null =
    null;
  private lastHover: UnitLocation | null = null;
  /** 触摸轻点：延迟到 pointerup 再执行选中/移动，避免纵向滑动页面时误操作 */
  private touchStart: { hit: UnitLocation | null } | null = null;

  constructor(canvas: HTMLCanvasElement, renderer: BoardRenderer, cb: BoardInputCallbacks) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.cb = cb;
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onCancel);
    this.canvas.addEventListener('pointerleave', this.onLeave);
    this.canvas.addEventListener('contextmenu', this.onContext);
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    if (!v) {
      this.drag = null;
      this.touchStart = null;
      this.setHover(null);
    }
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onCancel);
    this.canvas.removeEventListener('pointerleave', this.onLeave);
    this.canvas.removeEventListener('contextmenu', this.onContext);
  }

  private setHover(loc: UnitLocation | null): void {
    if (sameLoc(this.lastHover, loc)) return;
    this.lastHover = loc;
    this.cb.onHover(loc, 0, 0);
  }

  private onContext = (e: Event): void => {
    e.preventDefault();
    this.cb.onSelect(null);
  };

  private onDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (e.button !== 0) return;
    if (e.pointerType === 'touch') {
      // 触摸：先记录落点，真正的选中/移动延迟到 pointerup；纵向滑动交还浏览器滚动页面
      const hit = this.renderer.hitTest(e.clientX, e.clientY);
      this.touchStart = { hit };
      this.drag = null;
      const sel = this.cb.getSelected();
      if (hit && !sel && this.cb.hasUnit(hit)) {
        this.drag = { from: hit, startX: e.clientX, startY: e.clientY, dragging: false };
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* 忽略 */
        }
      }
      return;
    }
    const hit = this.renderer.hitTest(e.clientX, e.clientY);
    if (!hit) {
      this.cb.onSelect(null);
      return;
    }
    const sel = this.cb.getSelected();
    if (sel && !sameLoc(sel, hit)) {
      // 已选中单位时点击目标格：直接移动 / 交换
      this.cb.onMove(sel, hit);
      this.drag = null;
      return;
    }
    if (sel && sameLoc(sel, hit)) {
      // 再次点击选中格：取消选中
      this.cb.onSelect(null);
      this.drag = null;
      return;
    }
    if (this.cb.hasUnit(hit)) {
      this.cb.onSelect(hit);
      this.drag = { from: hit, startX: e.clientX, startY: e.clientY, dragging: false };
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        /* 忽略 */
      }
    } else {
      this.drag = null;
    }
  };

  /** 触摸轻点抬起时执行与桌面端按下时相同的选中/移动逻辑 */
  private performTouchTap(): void {
    const hit = this.touchStart?.hit ?? null;
    if (!hit) {
      this.cb.onSelect(null);
      return;
    }
    const sel = this.cb.getSelected();
    if (sel && !sameLoc(sel, hit)) {
      this.cb.onMove(sel, hit);
      return;
    }
    if (sel && sameLoc(sel, hit)) {
      this.cb.onSelect(null);
      return;
    }
    if (this.cb.hasUnit(hit)) {
      this.cb.onSelect(hit);
    }
  }

  private onMove = (e: PointerEvent): void => {
    if (!this.enabled) {
      return;
    }
    if (e.pointerType !== 'touch') {
      const hit = this.renderer.hitTest(e.clientX, e.clientY);
      this.setHover(hit);
      this.cb.onHover(hit, e.clientX, e.clientY);
    }
    if (this.drag) {
      const dx = e.clientX - this.drag.startX;
      const dy = e.clientY - this.drag.startY;
      if (!this.drag.dragging && dx * dx + dy * dy > 64) {
        this.drag.dragging = true;
      }
      if (this.drag.dragging) {
        this.cb.onDrag?.(this.drag.from, e.clientX, e.clientY);
      }
    }
  };

  private onUp = (e: PointerEvent): void => {
    if (!this.enabled) {
      this.drag = null;
      this.touchStart = null;
      this.cb.onDrag?.(null, 0, 0);
      return;
    }
    const touch = e.pointerType === 'touch';
    if (this.drag) {
      const { from, dragging } = this.drag;
      this.drag = null;
      this.cb.onDrag?.(null, 0, 0);
      if (dragging) {
        const hit = this.renderer.hitTest(e.clientX, e.clientY);
        if (hit && !sameLoc(hit, from)) {
          this.cb.onSelect(null);
          this.cb.onMove(from, hit);
        } else if (!hit) {
          this.cb.onDropOutside?.(from, e.clientX, e.clientY);
        }
      } else if (touch) {
        // 触摸未拖动即抬起：视为轻点棋子 → 选中
        this.cb.onSelect(from);
      }
    } else if (touch && this.touchStart) {
      this.performTouchTap();
    }
    this.touchStart = null;
    if (touch) {
      // 触摸没有悬停态：抬起后清空高亮与提示，避免残留
      this.lastHover = null;
      this.cb.onHover(null, 0, 0);
    }
  };

  /** 触摸被系统手势打断（滚动页面 / 通知栏下拉 / 来电）时取消拖拽与轻点，不执行任何操作 */
  private onCancel = (e: PointerEvent): void => {
    this.drag = null;
    this.touchStart = null;
    this.cb.onDrag?.(null, 0, 0);
    if (e.pointerType === 'touch') {
      this.lastHover = null;
      this.cb.onHover(null, 0, 0);
    }
  };

  private onLeave = (): void => {
    this.lastHover = null;
    this.cb.onDrag?.(null, 0, 0);
    this.cb.onHover(null, 0, 0);
  };
}

export interface KeyCallbacks {
  onSpace(): void;
  onRefresh(): void;
  onBuyXp(): void;
  onSell(): void;
  onBuySlot(index: number): void;
}

export function bindKeyboard(cb: KeyCallbacks): () => void {
  const handler = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    switch (e.key) {
      case ' ':
        e.preventDefault();
        cb.onSpace();
        return;
      case 'd':
      case 'D':
        cb.onRefresh();
        return;
      case 'f':
      case 'F':
        cb.onBuyXp();
        return;
      case 's':
      case 'S':
        cb.onSell();
        return;
      case '1':
      case '2':
      case '3':
      case '4':
      case '5':
        cb.onBuySlot(parseInt(e.key, 10) - 1);
        return;
      default:
        return;
    }
  };
  window.addEventListener('keydown', handler);
  return () => window.removeEventListener('keydown', handler);
}
