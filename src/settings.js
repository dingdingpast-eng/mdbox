'use strict';
/**
 * Persistent app settings (theme, window geometry, recent files).
 *
 * Writes go through the same temp-then-rename dance as documents: a settings
 * file truncated by a crash would otherwise reset the user's theme on next boot.
 */

const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  theme: 'system',
  // null means "follow the system locale"; 'zh-CN' and 'en' pin it.
  language: null,
  sidebarWidth: 260,
  sidebarVisible: true,
  previewVisible: true,
  previewFontSize: 15,
  recentFiles: [],
  lastFolder: null,
  windowBounds: null,
};

function settingsPath(dir) {
  return path.join(dir, 'settings.json');
}

function loadSettings(dir) {
  const file = settingsPath(dir);
  try {
    // A BOM is not valid JSON. Windows editors (Notepad especially) happily add
    // one when the user edits settings.json by hand, so strip it before parsing.
    const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULTS };
    return { ...DEFAULTS, ...parsed };
  } catch {
    // Missing or corrupt settings must never block startup.
    return { ...DEFAULTS };
  }
}

function saveSettings(dir, settings) {
  const file = settingsPath(dir);
  const tmp = `${file}.${process.pid}.tmp`;
  const body = JSON.stringify(settings, null, 2);

  fs.mkdirSync(dir, { recursive: true });
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, body);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* best effort */
    }
    throw err;
  }

  return settings;
}

module.exports = { loadSettings, saveSettings, DEFAULTS, settingsPath };
