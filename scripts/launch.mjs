// 一键启动脚本：安装依赖（首次）→ 选可用端口启动 Vite → 就绪后自动打开浏览器
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const isWin = process.platform === 'win32';

function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => srv.close(() => resolve(true)));
    srv.listen(port, '127.0.0.1');
  });
}

async function pickPort(start = 5173) {
  for (let p = start; p < start + 20; p++) {
    if (await portFree(p)) return p;
  }
  return start;
}

function probe(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(true);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(800, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await probe(url)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  try {
    if (isWin) {
      spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
    }
  } catch {
    /* 打不开浏览器时不影响服务器运行，用户可手动打开地址 */
  }
}

// 1) 依赖检查与安装
if (!existsSync(path.join(root, 'node_modules', 'vite', 'package.json'))) {
  console.log('[1/3] 首次运行：正在安装依赖（npm install）...');
  const r = spawnSync(isWin ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], {
    stdio: 'inherit',
    cwd: root,
    shell: isWin,
  });
  if (r.status !== 0) {
    console.error('依赖安装失败，请检查网络连接与 Node.js 版本（需 18+）。');
    process.exit(1);
  }
} else {
  console.log('[1/3] 依赖已安装。');
}

// 2) 选空闲端口并启动开发服务器
const port = await pickPort(5173);
const url = `http://localhost:${port}/`;
console.log(`[2/3] 启动本地服务器：${url}`);

const child = spawn(
  isWin ? 'npm.cmd' : 'npm',
  ['run', 'dev', '--', '--port', String(port), '--strictPort'],
  { stdio: 'inherit', cwd: root, shell: isWin }
);

let exiting = false;
child.on('exit', (code) => {
  if (exiting) return;
  exiting = true;
  process.exit(code ?? 0);
});
process.on('SIGINT', () => {
  exiting = true;
  try {
    child.kill();
  } catch {
    /* 忽略 */
  }
  process.exit(0);
});

// 3) 等待服务器就绪后打开浏览器
const ready = await waitForServer(url);
if (ready) {
  console.log(`[3/3] 已就绪，正在打开浏览器：${url}`);
  console.log('      关闭本窗口或按 Ctrl+C 结束游戏服务。');
  openBrowser(url);
} else {
  console.log(`[3/3] 服务器启动较慢，请在浏览器手动打开：${url}`);
}
