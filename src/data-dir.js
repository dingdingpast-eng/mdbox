'use strict';
/**
 * Resolves the directory holding settings.json and Chromium's user data.
 *
 * The app directory is preferred over AppData because some Windows profiles
 * refuse to let Chromium create its cache there, and the symptom is a window
 * that flashes and disappears.
 */

const fs = require('node:fs');
const path = require('node:path');

/**
 * @param {object} [opts]
 * @param {string} [opts.appDir] directory of the app
 * @param {string} [opts.envVar] env var to read first (defaults to MDBOX_USER_DATA)
 * @param {string} [opts.subdir] subdirectory under .cache (defaults to "userdata")
 * @param {(dir: string) => void} [opts.setPath]
 * @returns {string} a writable directory
 */
function resolveDataDir({
  appDir = path.join(__dirname, '..'),
  envVar = 'MDBOX_USER_DATA',
  subdir = 'userdata',
  setPath,
} = {}) {
  const candidates = [
    process.env[envVar],
    path.join(appDir, '.cache', subdir),
  ].filter(Boolean);

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      if (setPath) setPath(dir);
      return dir;
    } catch {
      /* try the next candidate */
    }
  }

  const fallback = candidates[0];
  if (setPath) setPath(fallback);
  return fallback;
}

module.exports = { resolveDataDir };
