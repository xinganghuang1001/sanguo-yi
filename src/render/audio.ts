// 音频模块：WebAudio 合成音效（零资源） + HTMLAudio 双轨 BGM（淡入淡出交叉切换）
let ctx: AudioContext | null = null;
let enabled = true;
let sfxGain = 0.7; // 0..1，来自设置里的音效音量

export type SfxName =
  | 'click'
  | 'buy'
  | 'refresh'
  | 'xp'
  | 'merge'
  | 'sell'
  | 'ready'
  | 'hit'
  | 'crit'
  | 'cast'
  | 'death'
  | 'shield'
  | 'win'
  | 'lose'
  | 'augment'
  | 'event'
  | 'error';

export function setSfxEnabled(v: boolean): void {
  enabled = v;
}

/** 音效音量：0–100 */
export function setSfxVolume(volume0to100: number): void {
  if (typeof volume0to100 !== 'number' || !Number.isFinite(volume0to100)) return;
  sfxGain = Math.max(0, Math.min(1, volume0to100 / 100));
}

function getCtx(): AudioContext | null {
  if (!enabled || sfxGain <= 0.001) return null;
  try {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(
  ac: AudioContext,
  freq: number,
  dur: number,
  type: OscillatorType,
  gain: number,
  delay = 0,
  slideTo?: number
): void {
  try {
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t + delay);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + delay + dur);
    const scaled = Math.max(0.0002, gain * sfxGain);
    g.gain.setValueAtTime(0.0001, t + delay);
    g.gain.exponentialRampToValueAtTime(scaled, t + delay + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
    osc.connect(g).connect(ac.destination);
    osc.start(t + delay);
    osc.stop(t + delay + dur + 0.03);
  } catch {
    /* 忽略音频错误 */
  }
}

export function sfx(name: SfxName): void {
  const ac = getCtx();
  if (!ac) return;
  switch (name) {
    case 'click':
      tone(ac, 520, 0.06, 'triangle', 0.035);
      break;
    case 'buy':
      tone(ac, 440, 0.08, 'triangle', 0.05);
      tone(ac, 660, 0.1, 'triangle', 0.05, 0.06);
      break;
    case 'refresh':
      tone(ac, 700, 0.05, 'sine', 0.035);
      tone(ac, 900, 0.06, 'sine', 0.03, 0.05);
      break;
    case 'xp':
      tone(ac, 520, 0.08, 'triangle', 0.04, 0, 740);
      break;
    case 'merge':
      tone(ac, 440, 0.1, 'triangle', 0.055);
      tone(ac, 660, 0.12, 'triangle', 0.055, 0.08);
      tone(ac, 880, 0.2, 'triangle', 0.055, 0.17);
      break;
    case 'sell':
      tone(ac, 600, 0.08, 'sine', 0.035, 0, 380);
      break;
    case 'ready':
      tone(ac, 330, 0.1, 'triangle', 0.04);
      tone(ac, 440, 0.14, 'triangle', 0.04, 0.1);
      break;
    case 'hit':
      tone(ac, 190, 0.045, 'square', 0.018, 0, 130);
      break;
    case 'crit':
      tone(ac, 160, 0.08, 'square', 0.035, 0, 90);
      tone(ac, 520, 0.06, 'triangle', 0.025, 0.02);
      break;
    case 'cast':
      tone(ac, 520, 0.12, 'sine', 0.03, 0, 780);
      break;
    case 'shield':
      tone(ac, 300, 0.12, 'sine', 0.03, 0, 430);
      break;
    case 'death':
      tone(ac, 150, 0.22, 'sawtooth', 0.03, 0, 60);
      break;
    case 'win':
      tone(ac, 523, 0.12, 'triangle', 0.05);
      tone(ac, 659, 0.12, 'triangle', 0.05, 0.1);
      tone(ac, 784, 0.22, 'triangle', 0.05, 0.2);
      break;
    case 'lose':
      tone(ac, 300, 0.16, 'triangle', 0.04, 0, 200);
      tone(ac, 200, 0.26, 'triangle', 0.04, 0.14, 130);
      break;
    case 'augment':
      tone(ac, 660, 0.1, 'triangle', 0.045);
      tone(ac, 880, 0.16, 'triangle', 0.045, 0.09);
      break;
    case 'event':
      tone(ac, 392, 0.1, 'sine', 0.045);
      tone(ac, 494, 0.1, 'sine', 0.045, 0.09);
      tone(ac, 587, 0.18, 'sine', 0.045, 0.18);
      break;
    case 'error':
      tone(ac, 170, 0.1, 'square', 0.025, 0, 130);
      break;
    default:
      break;
  }
}

// ============================================================
// BGM：按界面/阶段切换曲目，双轨淡入淡出交叉过渡
// 曲目来源见 public/audio/CREDITS.md（Kevin MacLeod, CC BY 4.0）
// ============================================================

export type BgmScene = 'title' | 'prepare' | 'battle' | 'result';

// GitHub Pages 部署时音频改走 jsDelivr CDN（GitHub Pages 在部分网络下极慢）；本地仍用相对路径
// CDN 仓库属主从 GitHub Pages 域名（<user>.github.io）推断，源码不写死账号
const GH_PAGES_USER = (typeof location !== 'undefined' ? location.hostname || '' : '').split('.')[0];
const AUDIO_CDN_BASE =
  typeof location !== 'undefined' && /\.github\.io$/i.test(location.hostname || '')
    ? `https://gcore.jsdelivr.net/gh/${GH_PAGES_USER}/sanguo-yi@gh-pages/`
    : '';

const BGM_SRC: Record<BgmScene, string> = {
  title: `${AUDIO_CDN_BASE}audio/title.mp3`,
  prepare: `${AUDIO_CDN_BASE}audio/prepare.mp3`,
  battle: `${AUDIO_CDN_BASE}audio/battle.mp3`,
  result: `${AUDIO_CDN_BASE}audio/result.mp3`,
};

const FADE_OUT_MS = 900;
const FADE_IN_MS = 1200;

const bgmAudios = new Map<BgmScene, HTMLAudioElement>();
const bgmFades = new Map<HTMLAudioElement, number>();
let bgmVolume = 0.5; // 0..1
let bgmMuted = false;
let currentScene: BgmScene | null = null;
let pendingScene: BgmScene | null = null;

function bgmTargetVolume(): number {
  return bgmMuted ? 0 : bgmVolume;
}

function getBgmAudio(scene: BgmScene): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  let audio = bgmAudios.get(scene);
  if (!audio) {
    audio = new Audio(BGM_SRC[scene]);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    bgmAudios.set(scene, audio);
  }
  return audio;
}

function fadeBgmVolume(
  audio: HTMLAudioElement,
  target: number,
  ms: number,
  onDone?: () => void
): void {
  const old = bgmFades.get(audio);
  if (old !== undefined) window.clearInterval(old);
  if (ms <= 0) {
    try {
      audio.volume = Math.max(0, Math.min(1, target));
    } catch {
      /* 忽略 */
    }
    if (target <= 0.001 && onDone) onDone();
    return;
  }
  const startVol = audio.volume;
  const startAt = performance.now();
  const id = window.setInterval(() => {
    const k = Math.min(1, (performance.now() - startAt) / ms);
    const v = Math.max(0, Math.min(1, startVol + (target - startVol) * k));
    try {
      audio.volume = v;
    } catch {
      /* 忽略 */
    }
    if (k >= 1) {
      window.clearInterval(id);
      bgmFades.delete(audio);
      if (target <= 0.001 && onDone) onDone();
    }
  }, 50);
  bgmFades.set(audio, id);
}

function tryPlayBgm(scene: BgmScene, audio: HTMLAudioElement): void {
  try {
    audio.play()?.then(
      () => {
        if (currentScene === scene) {
          pendingScene = null;
          fadeBgmVolume(audio, bgmTargetVolume(), FADE_IN_MS);
        }
      },
      () => {
        // 自动播放被浏览器拦截：保留 pendingScene，等首次用户交互后 unlock()
        if (currentScene === scene) pendingScene = scene;
      }
    );
  } catch {
    /* 忽略 */
  }
}

export const bgm = {
  current(): BgmScene | null {
    return currentScene;
  },

  /** 切换场景曲目：新曲淡入、旧曲淡出；同一场景重复调用不会打断 */
  setScene(scene: BgmScene): void {
    if (scene === currentScene) return;
    const prevScene = currentScene;
    currentScene = scene;
    pendingScene = scene;
    if (prevScene) {
      const prev = bgmAudios.get(prevScene);
      if (prev) {
        fadeBgmVolume(prev, 0, FADE_OUT_MS, () => {
          try {
            prev.pause();
            prev.currentTime = 0;
          } catch {
            /* 忽略 */
          }
        });
      }
    }
    const next = getBgmAudio(scene);
    if (!next) return;
    try {
      next.volume = 0;
      next.currentTime = 0;
    } catch {
      /* 忽略 */
    }
    tryPlayBgm(scene, next);
  },

  /** BGM 音量：0–100 */
  setVolume(volume0to100: number): void {
    if (typeof volume0to100 !== 'number' || !Number.isFinite(volume0to100)) return;
    bgmVolume = Math.max(0, Math.min(1, volume0to100 / 100));
    if (currentScene) {
      const audio = bgmAudios.get(currentScene);
      if (audio) fadeBgmVolume(audio, bgmTargetVolume(), 160);
    }
  },

  setMuted(muted: boolean): void {
    bgmMuted = muted;
    if (!currentScene) return;
    const audio = bgmAudios.get(currentScene);
    if (!audio) return;
    if (bgmMuted) {
      fadeBgmVolume(audio, 0, 280);
    } else {
      if (audio.paused) tryPlayBgm(currentScene, audio);
      else fadeBgmVolume(audio, bgmTargetVolume(), 380);
    }
  },

  /** 首次用户交互后调用：恢复被浏览器自动播放策略拦截的曲目 */
  unlock(): void {
    const scene = pendingScene ?? (currentScene && bgmAudios.get(currentScene)?.paused ? currentScene : null);
    if (!scene) return;
    const audio = bgmAudios.get(scene);
    if (!audio) return;
    if (audio.paused) {
      tryPlayBgm(scene, audio);
    } else {
      pendingScene = null;
      fadeBgmVolume(audio, bgmTargetVolume(), 600);
    }
  },

  stop(): void {
    for (const [audio, id] of bgmFades) {
      window.clearInterval(id);
      bgmFades.delete(audio);
      try {
        audio.pause();
      } catch {
        /* 忽略 */
      }
    }
    currentScene = null;
    pendingScene = null;
  },
};
