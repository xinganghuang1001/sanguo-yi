import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packDir = path.join(root, 'assets-pack');
const outDir = path.join(root, 'public', 'assets', 'pixel');
const fontDir = path.join(root, 'node_modules', '@fontsource', 'fusion-pixel-12px-proportional-sc');

const PACKS = ['avatars', 'portraits', 'scenes', 'emblems', 'cards', 'result', 'weapons', 'bonds'];

function readUInt16(buf, off) {
  return buf[off] | (buf[off + 1] << 8);
}
function readUInt32(buf, off) {
  return (buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16) | (buf[off + 3] << 24)) >>> 0;
}

/** 最小 zip 解压：只支持 stored(0) 与 deflate(8)，直接解压到目标目录，不依赖外部 unzip 工具 */
function extractZip(zipPath, destDir) {
  const buf = readFileSync(zipPath);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(`不是有效的 zip：${zipPath}`);
  const count = readUInt16(buf, eocd + 10);
  let ptr = readUInt32(buf, eocd + 16);
  let extracted = 0;
  for (let n = 0; n < count; n++) {
    if (readUInt32(buf, ptr) !== 0x02014b50) throw new Error(`zip 中央目录损坏：${zipPath}`);
    const method = readUInt16(buf, ptr + 10);
    const compSize = readUInt32(buf, ptr + 20);
    const nameLen = readUInt16(buf, ptr + 28);
    const extraLen = readUInt16(buf, ptr + 30);
    const commentLen = readUInt16(buf, ptr + 32);
    const localOff = readUInt32(buf, ptr + 42);
    const name = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    const localNameLen = readUInt16(buf, localOff + 26);
    const localExtraLen = readUInt16(buf, localOff + 28);
    const dataStart = localOff + 30 + localNameLen + localExtraLen;
    const comp = buf.subarray(dataStart, dataStart + compSize);

    let data;
    if (method === 0) data = Buffer.from(comp);
    else if (method === 8) data = zlib.inflateRawSync(comp);
    else throw new Error(`不支持的 zip 压缩方式 ${method}：${name}`);

    // 清理路径，禁止目录穿越
    const parts = name.replace(/\\/g, '/').split('/').filter((p) => p && p !== '..');
    if (!parts.length) continue;
    const outPath = path.join(destDir, ...parts);
    if (!outPath.startsWith(destDir)) throw new Error(`非法路径：${name}`);
    if (name.endsWith('/')) continue;
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, data);
    extracted++;
  }
  return extracted;
}

function main() {
  if (!existsSync(packDir)) {
    console.log('未找到 assets-pack/ 目录：本项目素材压缩包不在仓库中；跳过解压。');
    return;
  }
  let total = 0;
  for (const pack of PACKS) {
    const zipPath = path.join(packDir, `${pack}.zip`);
    if (!existsSync(zipPath)) {
      console.log(`[跳过] ${pack}.zip 不存在`);
      continue;
    }
    const dest = outDir;
    mkdirSync(dest, { recursive: true });
    const n = extractZip(zipPath, dest);
    total += n;
    console.log(`[解压] ${pack}.zip → public/assets/pixel/${pack}/（${n} 个文件）`);
  }
  console.log(`\n完成：共解压 ${total} 个素材文件到 public/assets/pixel/`);
  console.log('检查结果：');
  for (const pack of PACKS) {
    const dir = path.join(outDir, pack);
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.(png|jpg)$/i.test(f)).length : 0;
    console.log(`  ${pack.padEnd(10)} ${files} 个图片`);
  }
  if (!existsSync(fontDir)) {
    console.log('\n提示：字体由 npm 包提供，请先执行 npm install 后再启动游戏。');
  }
}

main();
