// 像素美术资源：路径映射与图片缓存（public/assets/pixel/...）
// 部署在 GitHub Pages 时，素材改由 jsDelivr CDN 加速（GitHub Pages 在部分网络下极慢）；
// 本地开发/预览仍使用相对路径 './assets/pixel'。
// CDN 仓库属主从 GitHub Pages 域名（<user>.github.io）推断，源码不写死账号。
const GH_PAGES_USER = (typeof location !== 'undefined' ? location.hostname || '' : '').split('.')[0];
const GH_PAGES_PIXEL_CDN = `https://gcore.jsdelivr.net/gh/${GH_PAGES_USER}/sanguo-yi@gh-pages/assets/pixel`;
const IS_GH_PAGES =
  typeof location !== 'undefined' && /\.github\.io$/i.test(location.hostname || '');
const BASE = IS_GH_PAGES ? GH_PAGES_PIXEL_CDN : './assets/pixel';

/** 头像扩展名例外表：caocao 为 .png，其余为 .jpg */
const AVATAR_EXT: Record<string, string> = { caocao: 'png' };

export function avatarUrl(defId: string): string {
  const ext = AVATAR_EXT[defId] ?? 'jpg';
  return `${BASE}/avatars/${defId}.${ext}`;
}

export function emblemUrl(id: string): string {
  return `${BASE}/emblems/${id}.jpg`;
}

export function cardUrl(id: string): string {
  return `${BASE}/cards/${id}.jpg`;
}

export const SCENE_URLS = {
  battle: `${BASE}/scenes/battle-bg.jpg`,
  board: `${BASE}/scenes/board-bg.png`,
  title: `${BASE}/scenes/title-bg.png`,
} as const;

export function resultUrl(kind: 'victory' | 'defeat'): string {
  return `${BASE}/result/${kind}.png`;
}

/**
 * 角色立绘（对局结束的胜利/失败展示界面用）。
 * 约定：public/assets/pixel/portraits/<defId>.png（3:4 竖图，如 300×400 或 450×600）。
 * 文件不存在时界面自动回退为程序化占位（剪影 + 名字 + 星级），补图后无需改代码即可生效。
 */
export function portraitUrl(defId: string): string {
  return `${BASE}/portraits/${defId}.png`;
}

/**
 * 武器立绘：约定 public/assets/pixel/weapons/<artKey>.png（推荐 1:1 像素图）。
 * 当前版本 artStatus 均为 pending，界面以文字卡占位；素材到位后把配置改为 ready 即可接入。
 */
export function weaponArtUrl(artKey: string): string {
  return `${BASE}/weapons/${artKey}.png`;
}

const cache = new Map<string, HTMLImageElement>();

/** 获取已加载完成的图片；未加载或加载失败返回 null（调用方回退到程序化绘制） */
export function getLoadedImage(url: string): HTMLImageElement | null {
  const img = cache.get(url);
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}

/** 确保图片已开始加载；onLoad 在加载完成时触发一次（若已加载完成则立即不触发） */
export function ensureImage(url: string, onLoad?: () => void): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = cache.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    cache.set(url, img);
  }
  if (onLoad && !(img.complete && img.naturalWidth > 0)) {
    img.addEventListener('load', onLoad, { once: true });
  }
  return img;
}

/** 批量预加载图片，每张加载完成时回调 onLoad(url) */
export function preloadImages(urls: string[], onLoad?: (url: string) => void): void {
  for (const url of urls) {
    ensureImage(url, onLoad ? () => onLoad(url) : undefined);
  }
}

/** 将图片按 cover 方式绘制到目标矩形（保持宽高比，裁切溢出部分） */
export function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  if (iw <= 0 || ih <= 0) return;
  const scale = Math.max(dw / iw, dh / ih);
  const sw = dw / scale;
  const sh = dh / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}
