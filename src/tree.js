'use strict';
/**
 * Directory listing for the sidebar file tree.
 *
 * Only one level is read per call; the renderer expands folders lazily. Walking
 * a whole tree eagerly is what makes markdown apps stall on a large checkout.
 */

const fs = require('node:fs');
const path = require('node:path');
const { isSupported } = require('./formats');

// Hidden and build directories are noise in a markdown tree.
const SKIP_DIRS = new Set(['node_modules', '.git', '.svn', '.hg', '.cache', 'dist', 'build', '__pycache__']);

/**
 * @param {string} dirPath
 * @returns {{name: string, path: string, type: 'dir'|'file'}[]}
 */
function listDirectory(dirPath) {
  const target = path.resolve(dirPath);
  const entries = fs.readdirSync(target, { withFileTypes: true });

  const dirs = [];
  const files = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;

    let type = null;
    if (entry.isDirectory()) type = 'dir';
    else if (entry.isFile()) type = 'file';
    else if (entry.isSymbolicLink()) {
      // A symlink to a directory would let the tree recurse forever.
      try {
        type = fs.statSync(path.join(target, entry.name)).isDirectory() ? 'dir' : 'file';
      } catch {
        continue;
      }
    } else {
      continue;
    }

    if (type === 'dir') {
      if (SKIP_DIRS.has(entry.name)) continue;
      dirs.push({ name: entry.name, path: path.join(target, entry.name), type: 'dir' });
    } else if (isSupported(entry.name)) {
      files.push({ name: entry.name, path: path.join(target, entry.name), type: 'file' });
    }
  }

  const byName = (a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true });
  dirs.sort(byName);
  files.sort(byName);

  return dirs.concat(files);
}

module.exports = { listDirectory, SKIP_DIRS };
