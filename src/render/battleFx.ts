import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js';
import * as fxArrow from './pixelfx/fx/projectiles/arrow.js';
import * as fxFireball from './pixelfx/fx/fire/fireball.js';
import * as fxFireRing from './pixelfx/fx/fire/fire-ring.js';
import * as fxCritHit from './pixelfx/fx/impacts/crit-hit.js';
import * as fxHitSpark from './pixelfx/fx/impacts/hit-spark.js';
import * as fxZapHit from './pixelfx/fx/lightning/zap-hit.js';
import * as fxHeavyCleave from './pixelfx/fx/melee/heavy-cleave.js';
import * as fxSwordSlash from './pixelfx/fx/melee/sword-slash.js';
import * as fxThrust from './pixelfx/fx/melee/thrust.js';
import * as fxWhip from './pixelfx/fx/melee/whip-crack.js';
import { ATTACK_HIT_DELAY, type BattleFxKey, type BattleFxRequest } from './battleFxRules';

interface PixelfxMeta {
  size: [number, number];
  origin: [number, number];
  duration: number;
  loop?: boolean;
}

interface PixelfxModule {
  meta: PixelfxMeta;
  create?: (opts: Record<string, unknown>) => unknown;
  draw?: (...args: unknown[]) => void;
}

interface PixelfxInstance {
  update(dt: number): void;
  draw(frame: unknown): void;
  done(): boolean;
}

const FX_MODULES: Record<BattleFxKey, PixelfxModule> = {
  slash: fxSwordSlash as unknown as PixelfxModule,
  thrust: fxThrust as unknown as PixelfxModule,
  whip: fxWhip as unknown as PixelfxModule,
  heavyCleave: fxHeavyCleave as unknown as PixelfxModule,
  hitSpark: fxHitSpark as unknown as PixelfxModule,
  critHit: fxCritHit as unknown as PixelfxModule,
  arrow: fxArrow as unknown as PixelfxModule,
  fireball: fxFireball as unknown as PixelfxModule,
  fireRing: fxFireRing as unknown as PixelfxModule,
  zapHit: fxZapHit as unknown as PixelfxModule,
};

export const MAX_ACTIVE_BATTLE_FX = 16;

interface Scratch {
  frame: unknown;
  imageData: ImageData;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

interface ActiveFx {
  req: BattleFxRequest;
  fx: PixelfxInstance;
  elapsed: number;
  ttl: number;
  order: number;
  layer: 'back' | 'front';
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  flip: boolean;
  angle: number;
  scale: number;
  priority: number;
}

export interface SpawnBattleFxOptions {
  x: number;
  y: number;
  toX?: number;
  toY?: number;
  flip?: boolean;
  seed?: number;
}

/**
 * 战斗回放特效层：只在有活跃特效时工作，内部使用小尺寸像素画布 + 复用缓冲，
 * 到期自动从列表移除；回放 stop/skip/finish 时统一清空。
 */
export class BattleFxManager {
  private active: ActiveFx[] = [];
  private scratches = new Map<BattleFxKey, Scratch>();
  private orderSeq = 0;

  get activeCount(): number {
    return this.active.length;
  }

  get hasActive(): boolean {
    return this.active.length > 0;
  }

  spawn(req: BattleFxRequest, opts: SpawnBattleFxOptions): void {
    const mod = FX_MODULES[req.effect];
    if (!mod || !mod.meta) return;
    const [w, h] = mod.meta.size;
    const [ox, oy] = mod.meta.origin;
    if (!w || !h) return;

    if (this.active.length >= MAX_ACTIVE_BATTLE_FX) {
      let dropIdx = -1;
      for (let i = 0; i < this.active.length; i++) {
        const cur = this.active[i];
        const worst = dropIdx >= 0 ? this.active[dropIdx] : null;
        if (
          !worst ||
          cur.priority < worst.priority ||
          (cur.priority === worst.priority && cur.order < worst.order)
        ) {
          dropIdx = i;
        }
      }
      const worst = dropIdx >= 0 ? this.active[dropIdx] : null;
      if (worst && req.priority < worst.priority) return;
      if (dropIdx >= 0) this.active.splice(dropIdx, 1);
    }

    const createOpts: Record<string, unknown> = { x: ox, y: oy };
    if (req.palette) createOpts.palette = req.palette;
    if (opts.seed !== undefined) createOpts.seed = opts.seed;
    const fx = createFx(mod as never, createOpts) as unknown as PixelfxInstance;

    const fromX = opts.x;
    const fromY = opts.y;
    const toX = opts.toX ?? opts.x;
    const toY = opts.toY ?? opts.y;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const isProjectile = !!req.projectile;
    const baseTtl = req.ttl ?? (isProjectile ? ATTACK_HIT_DELAY : mod.meta.duration / req.timeScale);
    const ttl = Math.max(0.05, baseTtl + (req.ttl === undefined ? 0.06 : 0));

    this.active.push({
      req,
      fx,
      elapsed: 0,
      ttl,
      order: this.orderSeq++,
      layer: req.layer,
      x: fromX,
      y: fromY,
      fromX,
      fromY,
      toX,
      toY,
      flip: isProjectile ? false : !!opts.flip,
      angle: isProjectile ? Math.atan2(dy, dx) : 0,
      scale: req.scale,
      priority: req.priority,
    });
  }

  update(dt: number): void {
    if (!this.active.length || dt <= 0) return;
    for (const e of this.active) {
      e.elapsed += dt;
      e.fx.update(dt * e.req.timeScale);
      if (e.req.projectile) {
        const k = Math.min(1, e.elapsed / e.ttl);
        e.x = e.fromX + (e.toX - e.fromX) * k;
        e.y = e.fromY + (e.toY - e.fromY) * k;
      }
    }
    if (this.active.some((e) => e.elapsed >= e.ttl)) {
      this.active = this.active.filter((e) => e.elapsed < e.ttl);
    }
  }

  draw(ctx: CanvasRenderingContext2D, layer: 'back' | 'front'): void {
    if (!this.active.length) return;
    for (const e of this.active) {
      if (e.layer !== layer) continue;
      const scratch = this.getScratch(e.req.effect);
      if (!scratch) continue;
      clearFrame(scratch.frame);
      e.fx.draw(scratch.frame);
      composite(scratch.frame as never, scratch.imageData.data, null);
      scratch.ctx.putImageData(scratch.imageData, 0, 0);

      const meta = FX_MODULES[e.req.effect].meta;
      const [ox, oy] = meta.origin;
      const fadeWindow = Math.min(0.08, e.ttl * 0.3);
      const fade = Math.max(0, Math.min(1, (e.ttl - e.elapsed) / fadeWindow));
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.imageSmoothingEnabled = false;
      ctx.translate(e.x, e.y);
      if (e.angle) ctx.rotate(e.angle);
      ctx.scale(e.flip ? -e.scale : e.scale, e.scale);
      ctx.drawImage(scratch.canvas, -ox, -oy);
      ctx.restore();
    }
  }

  clear(): void {
    this.active.length = 0;
  }

  /** 供测试/调试读取当前活跃数量 */
  private getScratch(key: BattleFxKey): Scratch | null {
    const cached = this.scratches.get(key);
    if (cached) return cached;
    if (typeof document === 'undefined') return null;
    const mod = FX_MODULES[key];
    if (!mod) return null;
    const [w, h] = mod.meta.size;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const scratch: Scratch = {
      frame: createFrame(w, h),
      imageData: ctx.createImageData(w, h),
      canvas,
      ctx,
    };
    this.scratches.set(key, scratch);
    return scratch;
  }
}
