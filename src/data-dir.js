'use strict';
/**
 * Resolves the directory holding settings.json and Chromium's user data.
 *
 * Two very different situations have to work:
 *
 *  - A development checkout (or the .cmd/.vbs launchers). The app directory is
 *    preferred over AppData because some Windows profiles refuse to let Chromium
 *    create its cache under AppData, and the symptom is a window that flashes and
 *    disappears.
 *
 *  - An installed build. The app lives under Program Files, which is read-only
 *    for a normal user, so writing next to the executable fails outright. There
 *    the platform default (AppData\Roaming\mdbox) is the only correct answer.
 *
 * MDBOX_USER_DATA always wins, so tests and multi-profile setups can redirect it.
 */

const fs = require('node:fs');
const path = require('node:path');

/**
 * @param {object} [opts]
 * @param {string} [opts.appDir] directory of the app (dev checkout)
 * @param {string} [opts.defaultDir] platform default, used when packaged
 * @param {boolean} [opts.preferAppDir] write next to the app when possible
 * @param {string} [opts.envVar] env var to read first (defaults to MDBOX_USER_DATA)
 * @param {string} [opts.subdir] subdirectory under .cache (defaults to "userdata")
 * @param {(dir: string) => void} [opts.setPath]
 * @returns {string} a writable directory
 */
function resolveDataDir({
  appDir = path.join(__dirname, '..'),
  defaultDir,
  preferAppDir = true,
  envVar = 'MDBOX_USER_DATA',
  subdir = 'userdata',
  setPath,
} = {}) {
  const appDirCandidate = preferAppDir ? path.join(appDir, '.cache', subdir) : null;

  const candidates = [process.env[envVar], appDirCandidate, defaultDir].filter(Boolean);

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

  // Nothing was writable; hand back the last candidate so the caller can still
  // report a meaningful path instead of crashing during startup.
  const fallback = candidates[candidates.length - 1] || appDir;
  if (setPath) setPath(fallback);
  return fallback;
}

module.exports = { resolveDataDir };
