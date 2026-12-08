'use strict';

// Electron 45 no longer ships a postinstall hook, so the binary has to be
// fetched explicitly. This runs after every install and only acts when the
// dist folder is missing, which keeps normal installs offline-fast.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const electronDir = path.join(root, 'node_modules', 'electron');

function binaryPath() {
  if (process.platform === 'win32') return path.join(electronDir, 'dist', 'electron.exe');
  if (process.platform === 'darwin') return path.join(electronDir, 'dist', 'Electron.app');
  return path.join(electronDir, 'dist', 'electron');
}

function main() {
  if (!fs.existsSync(electronDir)) {
    console.log('[ensure-electron] electron package not installed yet, skipping');
    return;
  }

  if (fs.existsSync(binaryPath())) {
    return;
  }

  const installScript = path.join(electronDir, 'install.js');
  if (!fs.existsSync(installScript)) {
    console.error('[ensure-electron] node_modules/electron/install.js is missing');
    process.exitCode = 1;
    return;
  }

  console.log('[ensure-electron] electron binary missing, downloading...');

  // Honour an existing cache when one is configured (CI images and users with a
  // slow link often pre-seed it); otherwise keep the download inside the project.
  const cacheDir = process.env.electron_config_cache || path.join(root, '.cache', 'electron');

  const result = spawnSync(process.execPath, ['install.js'], {
    cwd: electronDir,
    stdio: 'inherit',
    env: Object.assign({}, process.env, { electron_config_cache: cacheDir }),
  });

  if (result.status !== 0) {
    console.error('[ensure-electron] download failed');
    console.error('[ensure-electron] retry manually: cd node_modules/electron && node install.js');
    process.exitCode = 1;
    return;
  }

  if (!fs.existsSync(binaryPath())) {
    console.error('[ensure-electron] install finished but the binary is still missing');
    process.exitCode = 1;
  }
}

main();
