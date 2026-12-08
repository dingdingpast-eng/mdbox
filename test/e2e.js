'use strict';

// End-to-end check: launches the real app in --e2e mode, which drives the
// preload bridge against a temp directory, then reads the verdict from
// .cache/boot.log. This is the only test that exercises renderer -> IPC ->
// filesystem in the actual Electron process.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const bootLog = path.join(root, '.cache', 'boot.log');

function electronBinary() {
  const base = path.join(root, 'node_modules', 'electron', 'dist');
  if (process.platform === 'win32') return path.join(base, 'electron.exe');
  if (process.platform === 'darwin') return path.join(base, 'Electron.app', 'Contents', 'MacOS', 'Electron');
  return path.join(base, 'electron');
}

function main() {
  const exe = electronBinary();
  if (!fs.existsSync(exe)) {
    console.error('找不到 Electron 二进制，先跑 pnpm install / node scripts/ensure-electron.js');
    process.exit(1);
  }

  const bundle = path.join(root, 'renderer', 'dist', 'app.bundle.js');
  if (!fs.existsSync(bundle)) {
    console.error('渲染包不存在，先跑 pnpm build');
    process.exit(1);
  }

  const env = { ...process.env };
  // A stale ELECTRON_RUN_AS_NODE turns electron.exe into plain node.
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_ENABLE_LOGGING;

  const result = spawnSync(exe, ['.', '--e2e'], {
    cwd: root,
    env,
    timeout: 120000,
    encoding: 'utf8',
  });

  let checks = null;
  try {
    const lines = fs.readFileSync(bootLog, 'utf8').split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const marker = lines[i].indexOf('] e2e ');
      if (marker !== -1) {
        checks = JSON.parse(lines[i].slice(marker + 5));
        break;
      }
    }
  } catch {
    /* reported below */
  }

  if (!checks) {
    console.error('没有从 boot.log 里读到 e2e 结果');
    console.error(`electron 退出码: ${result.status}`);
    if (result.stderr) console.error(result.stderr.trim());
    process.exit(1);
  }

  let failed = 0;
  for (const item of checks) {
    if (item.ok) {
      console.log(`  ✓ ${item.label}`);
    } else {
      failed += 1;
      console.log(`  ✗ ${item.label}`);
    }
  }

  if (result.status !== 0 || failed > 0) {
    console.error(`端到端测试失败（electron 退出码 ${result.status}，失败项 ${failed}）`);
    process.exit(1);
  }

  console.log('');
  console.log('端到端测试通过 ✅');
}

main();
