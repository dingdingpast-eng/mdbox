/**
 * Right-click menu model.
 *
 * Kept pure and free of DOM access so the menu contents can be unit-tested: the
 * renderer turns these descriptors into buttons, nothing else.
 */

export const FONT_MIN = 12;
export const FONT_MAX = 24;
export const FONT_STEP = 1;
export const FONT_DEFAULT = 15;

const THEME_LABELS = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色',
};

export function themeLabel(theme) {
  return THEME_LABELS[theme] || THEME_LABELS.system;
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
 * @returns {Array<{type?: 'separator', id?: string, label?: string, shortcut?: string, disabled?: boolean}>}
 */
export function buildContextMenu(ctx = {}) {
  const mode = ctx.mode === 'preview' ? 'preview' : 'edit';
  const hasFile = Boolean(ctx.hasFile);
  const dirty = Boolean(ctx.dirty);
  const theme = ctx.theme || 'system';
  const fontSize = clampFontSize(ctx.fontSize);
  const tabCount = Number.isFinite(ctx.tabCount) ? ctx.tabCount : 1;

  const items = [];

  // Collapses repeated separators so the caller never has to think about it.
  const separator = () => {
    if (items.length === 0) return;
    if (items[items.length - 1].type === 'separator') return;
    items.push({ type: 'separator' });
  };

  if (mode === 'preview') {
    items.push({ id: 'mode-edit', label: '编辑此文件', shortcut: 'Ctrl+E' });
    if (hasFile) items.push({ id: 'reload', label: '重新载入' });
    separator();
    items.push({ id: 'copy-all', label: '复制全文' });
  } else {
    items.push({ id: 'mode-preview', label: '阅读模式', shortcut: 'Ctrl+E' });
    if (hasFile) {
      items.push({
        id: 'save',
        label: dirty ? '保存（有未保存修改）' : '保存',
        shortcut: 'Ctrl+S',
      });
    }
    separator();
    items.push({ id: 'cut', label: '剪切', shortcut: 'Ctrl+X' });
    items.push({ id: 'copy', label: '复制', shortcut: 'Ctrl+C' });
    items.push({ id: 'paste', label: '粘贴', shortcut: 'Ctrl+V' });
    items.push({ id: 'select-all', label: '全选', shortcut: 'Ctrl+A' });
  }

  separator();
  items.push({ id: 'open-file', label: '打开文件…', shortcut: 'Ctrl+O' });
  items.push({ id: 'open-folder', label: '打开文件夹…', shortcut: 'Ctrl+Shift+O' });

  separator();
  items.push({ id: 'font-dec', label: '缩小字号', disabled: fontSize <= FONT_MIN });
  items.push({ id: 'font-inc', label: '放大字号', disabled: fontSize >= FONT_MAX });
  items.push({ id: 'theme-cycle', label: `主题：${themeLabel(theme)}` });

  separator();
  if (tabCount > 1) items.push({ id: 'close-tab', label: '关闭当前标签页', shortcut: 'Ctrl+W' });
  items.push({ id: 'close-window', label: '关闭窗口' });

  separator();
  items.push({ id: 'about', label: '关于 mdbox' });

  return items;
}
