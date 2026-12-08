'use strict';

// Bundles the renderer. The renderer is written as ESM with real imports
// (CodeMirror 6 ships ESM only, so hand-vendoring UMD files is not an option).
// esbuild is a single prebuilt binary, so this adds no native toolchain
// requirement.

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const entry = path.join(root, 'renderer', 'app.js');
const outdir = path.join(root, 'renderer', 'dist');

function main() {
  let esbuild;
  try {
    esbuild = require('esbuild');
  } catch (err) {
    console.error('[build-renderer] esbuild is not installed. Run: pnpm install');
    process.exitCode = 1;
    return;
  }

  if (!fs.existsSync(entry)) {
    console.error('[build-renderer] renderer/app.js not found');
    process.exitCode = 1;
    return;
  }

  fs.mkdirSync(outdir, { recursive: true });

  const watch = process.argv.includes('--watch');
  const options = {
    entryPoints: [entry],
    outdir,
    entryNames: 'app.bundle',
    bundle: true,
    format: 'iife',
    platform: 'browser',
    // Matches the Chromium shipped with Electron 45.
    target: ['chrome138'],
    sourcemap: true,
    minify: false,
    logLevel: 'info',
    define: { 'process.env.NODE_ENV': '"production"' },
  };

  if (watch) {
    esbuild.context(options).then((ctx) => ctx.watch());
    return;
  }

  esbuild.buildSync(options);
  console.log('[build-renderer] wrote renderer/dist/app.bundle.js');
}

main();
