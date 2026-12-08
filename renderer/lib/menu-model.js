/**
 * Right-click menu model.
 *
 * Kept pure and free of DOM access so the menu contents can be unit-tested: the
 * renderer turns these descriptors into buttons, nothing else. Labels come out
 * already translated for ctx.locale, because the model is the only place that
 * knows which items exist.
 */

import { t, resolveLocale, languageLabel } from '../../src/i18n.js';

export const FONT_MIN = 12;
export const FONT_MAX = 24;
export const FONT_STEP = 1;
export const FONT_DEFAULT = 15;

/**
 * @param {string} theme
 * @param {string} [locale]
 * @returns {string} translated name of the theme
 */
export function themeLabel(theme, locale) {
  if (theme === 'light') return t('theme.light', locale);
  if (theme === 'dark') return t('theme.dark', locale);
  return t('theme.system', locale);
}

export function clampFontSize(size) {
  const value = Number(size);
  if (!Number.isFinite(value)) return FONT_DEFAULT;
  return Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(value)));
}

/**
 * @param {object} ctx
 * @param {'preview'|'edit'} [ctx.mode]
 * @param {boolean} [ctx.hasFile] current tab is backed by a file on disk
 * @param {boolean} [ctx.dirty] current tab has unsaved edits
 * @param {string} [ctx.theme]
 * @param {number} [ctx.fontSize]
 * @param {number} [ctx.tabCount]
 * @param {string} [ctx.locale] UI locale; unknown values fall back to the default
 * @param {null|string} [ctx.language] settings.language, drives the language item
 * @returns {Array<{type?: 'separator', id?: string, label?: string, shortcut?: string, disabled?: boolean}>}
 */
export function buildContextMenu(ctx = {}) {
  const locale = resolveLocale(ctx.locale);
  const mode = ctx.mode === 'preview' ? 'preview' : 'edit';
  const hasFile = Boolean(ctx.hasFile);
  const dirty = Boolean(ctx.dirty);
  const theme = ctx.theme || 'system';
  const fontSize = clampFontSize(ctx.fontSize);
  const tabCount = Number.isFinite(ctx.tabCount) ? ctx.tabCount : 1;
  const language = ctx.language == null ? null : ctx.language;

  const items = [];

  // Collapses repeated separators so the caller never has to think about it.
  const separator = () => {
    if (items.length === 0) return;
    if (items[items.length - 1].type === 'separator') return;
    items.push({ type: 'separator' });
  };

  if (mode === 'preview') {
    items.push({ id: 'mode-edit', label: t('menu.context.editThisFile', locale), shortcut: 'Ctrl+E' });
    if (hasFile) items.push({ id: 'reload', label: t('menu.context.reload', locale) });
    separator();
    items.push({ id: 'copy-all', label: t('menu.context.copyAll', locale) });
  } else {
    items.push({ id: 'mode-preview', label: t('menu.context.readingMode', locale), shortcut: 'Ctrl+E' });
    if (hasFile) {
      // Both keys are spelled out so the wiring test can verify them.
      const saveLabel = dirty ? t('menu.context.saveDirty', locale) : t('menu.context.save', locale);
      items.push({ id: 'save', label: saveLabel, shortcut: 'Ctrl+S' });
    }
    separator();
    items.push({ id: 'cut', label: t('menu.context.cut', locale), shortcut: 'Ctrl+X' });
    items.push({ id: 'copy', label: t('menu.context.copy', locale), shortcut: 'Ctrl+C' });
    items.push({ id: 'paste', label: t('menu.context.paste', locale), shortcut: 'Ctrl+V' });
    items.push({ id: 'select-all', label: t('menu.context.selectAll', locale), shortcut: 'Ctrl+A' });
  }

  separator();
  items.push({ id: 'open-file', label: t('menu.context.openFile', locale), shortcut: 'Ctrl+O' });
  items.push({ id: 'open-folder', label: t('menu.context.openFolder', locale), shortcut: 'Ctrl+Shift+O' });

  separator();
  items.push({
    id: 'font-dec',
    label: t('menu.context.fontDecrease', locale),
    disabled: fontSize <= FONT_MIN,
  });
  items.push({
    id: 'font-inc',
    label: t('menu.context.fontIncrease', locale),
    disabled: fontSize >= FONT_MAX,
  });
  items.push({
    id: 'theme-cycle',
    label: t('menu.context.theme', locale, { theme: themeLabel(theme, locale) }),
  });
  // Cycles follow system -> Chinese -> English, matching the native View menu.
  items.push({
    id: 'language',
    label: t('menu.context.language', locale, { language: languageLabel(language, locale) }),
  });

  separator();
  if (tabCount > 1) {
    items.push({ id: 'close-tab', label: t('menu.context.closeTab', locale), shortcut: 'Ctrl+W' });
  }
  items.push({ id: 'close-window', label: t('menu.context.closeWindow', locale) });

  separator();
  items.push({ id: 'about', label: t('menu.context.about', locale) });

  return items;
}
