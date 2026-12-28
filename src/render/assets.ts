// 像素美术资源：路径映射与图片缓存（public/assets/pixel/...）
// 部署在 GitHub Pages 时，素材改由 jsDelivr CDN 加速（GitHub Pages 在部分网络下极慢）；
// 本地开发/预览仍使用相对路径 './assets/pixel'。
// 注意：
// 1) 素材文件位于 gh-pages 分支（main 不提交散图），因此不能引用 main 的版本 tag；
// 2) 使用固定的素材版本 tag（而非可变的 @gh-pages 分支）避免 jsDelivr 长期缓存旧图；
// 3) 所有 URL 统一追加 ?v=<版本号>，强制浏览器与 CDN 在每次发版后拉取新素材。
const GH_PAGES_USER = (typeof location !== 'undefined' ? location.hostname || '' : '').split('.')[0];
const ASSET_VERSION = '1.3.1';
const ASSET_CDN_TAG = 'v1.3.1-assets';
const GH_PAGES_PIXEL_CDN = `https://gcore.jsdelivr.net/gh/${GH_PAGES_USER}/sanguo-yi@${ASSET_CDN_TAG}/assets/pixel`;
const IS_GH_PAGES =
  typeof location !== 'undefined' && /\.github\.io$/i.test(location.hostname || '');
const BASE = IS_GH_PAGES ? GH_PAGES_PIXEL_CDN : './assets/pixel';

function withVersion(path: string): string {
  return `${path}${path.includes('?') ? '&' : '?'}v=${ASSET_VERSION}`;
}

/** 头像扩展名例外表：caocao 为 .png，其余为 .jpg */
const AVATAR_EXT: Record<string, string> = { caocao: 'png' };

export function avatarUrl(defId: string): string {
  const ext = AVATAR_EXT[defId] ?? 'jpg';
  return withVersion(`${BASE}/avatars/${defId}.${ext}`);
}

export function emblemUrl(id: string): string {
  return withVersion(`${BASE}/emblems/${id}.jpg`);
}

export function cardUrl(id: string): string {
  return withVersion(`${BASE}/cards/${id}.jpg`);
}

export const SCENE_URLS = {
  battle: withVersion(`${BASE}/scenes/battle-bg.jpg`),
  board: withVersion(`${BASE}/scenes/board-bg.png`),
  title: withVersion(`${BASE}/scenes/title-bg.png`),
} as const;

export function resultUrl(kind: 'victory' | 'defeat'): string {
  return withVersion(`${BASE}/result/${kind}.png`);
}

/**
 * 角色立绘（对局结束的胜利/失败展示界面用）。
 * 约定：public/assets/pixel/portraits/<defId>.png（3:4 竖图，如 300×400 或 450×600）。
 * 文件不存在时界面自动回退为程序化占位（剪影 + 名字 + 星级），补图后无需改代码即可生效。
 */
export function portraitUrl(defId: string): string {
  return withVersion(`${BASE}/portraits/${defId}.png`);
}

/**
 * 武器立绘：约定 public/assets/pixel/weapons/<artKey>.png（1:1 像素图）。
 * 20 张立绘已就位（artStatus: "ready"），缺图时界面自动回退文字占位。
 */
export function weaponArtUrl(artKey: string): string {
  return withVersion(`${BASE}/weapons/${artKey}.png`);
}

/**
 * 典故羁绊立绘：约定 public/assets/pixel/bonds/<artKey>.png（1:1 像素图）。
 * 14 组立绘已就位（storyBonds.json 中 artStatus: "ready"）；加载失败时界面自动回退文字占位。
 */
export function storyBondArtUrl(artKey: string): string {
  return withVersion(`${BASE}/bonds/${artKey}.png`);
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
