/**
 * Renderer entry point.
 *
 * Owns all UI state: tabs, the folder tree, the preview, and the save/conflict
 * flows. Filesystem access goes exclusively through window.mdbox (preload).
 */

import { createMarkdown, renderCodeBlock, renderPlainText } from './lib/markdown.js';
import { createEditor } from './lib/editor.js';
import { basename, dirname } from './lib/paths.js';
import { formatFor, isSupported, KIND_MARKDOWN, KIND_TEXT } from '../src/formats.js';
import {
  buildContextMenu,
  clampFontSize,
  themeLabel,
  FONT_STEP,
  FONT_DEFAULT,
} from './lib/menu-model.js';

const api = window.mdbox;

const WELCOME = `# 欢迎使用 mdbox

一个本地 Markdown 预览与编辑器。

## 用法

- \`Ctrl+O\` 打开文件，\`Ctrl+Shift+O\` 打开文件夹
- \`Ctrl+S\` 保存，\`Ctrl+Shift+S\` 另存为
- \`Ctrl+B\` 切换侧栏，\`Ctrl+E\` 切换预览，\`Ctrl+Shift+T\` 切换主题
- \`Ctrl+F\` 查找，\`Ctrl+W\` 关闭标签页

## 支持

- 标题、粗体、斜体、~~删除线~~、引用、分隔线
- 表格、任务列表、代码高亮
- 本地图片（相对路径自动解析）

| 功能 | 状态 |
| --- | --- |
| 分屏实时预览 | 已支持 |
| 外部修改检测 | 已支持 |
| 深色 / 浅色主题 | 已支持 |

- [x] 打开本地文件
- [x] 编辑并保存
- [ ] 数学公式（未实现）
`;

const state = {
  settings: {
    theme: 'system',
    sidebarWidth: 260,
    sidebarVisible: true,
    previewVisible: true,
    previewFontSize: FONT_DEFAULT,
  },
  // 'preview' is the reading view: rendered markdown only, no chrome at all.
  // 'edit' is the split editor. A file opened from outside starts in preview.
  mode: 'edit',
  tabs: [],
  activeId: null,
  folderRoot: null,
  treeCache: new Map(),
  expanded: new Set(),
  nextTabId: 1,
  pendingConflict: null,
};

let editor = null;
let markdown = null;
let previewTimer = null;
let cursorInfo = { line: 1, col: 1, selected: 0 };

const el = {
  app: document.getElementById('app'),
  sidebar: document.getElementById('sidebar'),
  tree: document.getElementById('tree'),
  folderLabel: document.getElementById('folder-label'),
  tabbar: document.getElementById('tabbar'),
  editorPane: document.getElementById('editor-pane'),
  previewPane: document.getElementById('preview-pane'),
  preview: document.getElementById('preview'),
  splitter: document.getElementById('splitter'),
  docTitle: document.getElementById('doc-title'),
  banner: document.getElementById('banner'),
  bannerText: document.getElementById('banner-text'),
  bannerPrimary: document.getElementById('banner-primary'),
  bannerSecondary: document.getElementById('banner-secondary'),
  statusPath: document.getElementById('status-path'),
  statusEncoding: document.getElementById('status-encoding'),
  statusCursor: document.getElementById('status-cursor'),
  statusWords: document.getElementById('status-words'),
  toastContainer: document.getElementById('toast-container'),
  modalBackdrop: document.getElementById('modal-backdrop'),
  modalTitle: document.getElementById('modal-title'),
  modalMessage: document.getElementById('modal-message'),
  modalActions: document.getElementById('modal-actions'),
  btnSidebar: document.getElementById('btn-sidebar'),
  btnTheme: document.getElementById('btn-theme'),
};

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function activeTab() {
  return state.tabs.find((tab) => tab.id === state.activeId) || null;
}

function toast(message, kind = 'info') {
  const node = document.createElement('div');
  node.className = `toast${kind === 'error' ? ' error' : ''}`;
  node.textContent = message;
  el.toastContainer.appendChild(node);

  requestAnimationFrame(() => node.classList.add('show'));
  setTimeout(() => {
    node.classList.remove('show');
    setTimeout(() => node.remove(), 250);
  }, kind === 'error' ? 4200 : 2400);
}

function showModal({ title, message, buttons }) {
  return new Promise((resolve) => {
    el.modalTitle.textContent = title;
    el.modalMessage.textContent = message || '';
    el.modalActions.textContent = '';

    const close = (value) => {
      el.modalBackdrop.classList.add('hidden');
      document.removeEventListener('keydown', onKey);
      resolve(value);
    };

    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close('cancel');
      }
    };

    for (const button of buttons) {
      const node = document.createElement('button');
      node.className = button.primary ? 'text-button' : 'text-button';
      node.textContent = button.label;
      node.addEventListener('click', () => close(button.value));
      el.modalActions.appendChild(node);
    }

    document.addEventListener('keydown', onKey);
    el.modalBackdrop.classList.remove('hidden');
  });
}

function countWords(text) {
  const cjk = text.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g) || [];
  const latin = text
    .replace(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g, ' ')
    .split(/\s+/)
    .filter((part) => /[a-zA-Z0-9_]/.test(part)).length;
  return { words: cjk.length + latin, chars: text.length };
}

/* ------------------------------------------------------------------ */
/* theme                                                               */
/* ------------------------------------------------------------------ */

const media = window.matchMedia('(prefers-color-scheme: dark)');

function resolvedTheme(mode) {
  if (mode === 'light' || mode === 'dark') return mode;
  return media.matches ? 'dark' : 'light';
}

function applyTheme(mode) {
  document.documentElement.dataset.theme = resolvedTheme(mode);
  el.btnTheme.title = `主题：${mode === 'system' ? '跟随系统' : mode === 'light' ? '浅色' : '深色'}`;
}

async function setTheme(mode) {
  state.settings.theme = mode;
  applyTheme(mode);
  await api.setSettings({ theme: mode });
}

function cycleTheme() {
  const order = ['system', 'light', 'dark'];
  const next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
  setTheme(next);
}

media.addEventListener('change', () => {
  if (state.settings.theme === 'system') applyTheme('system');
});

/* ------------------------------------------------------------------ */
/* reading mode                                                        */
/* ------------------------------------------------------------------ */

function applyMode(mode) {
  state.mode = mode === 'preview' ? 'preview' : 'edit';
  el.app.dataset.mode = state.mode;
  el.btnTheme.title = `主题：${themeLabel(state.settings.theme)}`;

  if (state.mode === 'preview') {
    // The preview pane is what the reading view shows, so it must not stay
    // hidden from a previous toggle in edit mode.
    el.previewPane.classList.remove('hidden');
    closeContextMenu();
  } else {
    if (state.settings.previewVisible === false) el.previewPane.classList.add('hidden');
    if (editor) editor.focus();
  }
}

function toggleMode() {
  applyMode(state.mode === 'preview' ? 'edit' : 'preview');
}

/* ------------------------------------------------------------------ */
/* font size                                                           */
/* ------------------------------------------------------------------ */

function applyFontSize(size) {
  const value = clampFontSize(size);
  state.settings.previewFontSize = value;
  document.documentElement.style.setProperty('--preview-font-size', `${value}px`);
}

async function setFontSize(size) {
  applyFontSize(size);
  await api.setSettings({ previewFontSize: state.settings.previewFontSize });
}

/* ------------------------------------------------------------------ */
/* context menu                                                        */
/* ------------------------------------------------------------------ */

let contextMenuEl = null;

function onDocumentMouseDown(event) {
  if (contextMenuEl && !contextMenuEl.contains(event.target)) closeContextMenu();
}

function onMenuKeyDown(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeContextMenu();
  }
}

function closeContextMenu() {
  if (!contextMenuEl) return;
  contextMenuEl.remove();
  contextMenuEl = null;
  document.removeEventListener('mousedown', onDocumentMouseDown, true);
  document.removeEventListener('keydown', onMenuKeyDown, true);
  window.removeEventListener('blur', closeContextMenu);
  window.removeEventListener('resize', closeContextMenu);
}

function showContextMenu(x, y) {
  closeContextMenu();

  const tab = activeTab();
  const items = buildContextMenu({
    mode: state.mode,
    hasFile: Boolean(tab && tab.path),
    dirty: Boolean(tab && tab.dirty),
    theme: state.settings.theme,
    fontSize: state.settings.previewFontSize,
    tabCount: state.tabs.length,
  });

  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');

  for (const item of items) {
    if (item.type === 'separator') {
      const line = document.createElement('div');
      line.className = 'context-menu-separator';
      menu.appendChild(line);
      continue;
    }

    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'context-menu-item';
    node.setAttribute('role', 'menuitem');
    node.disabled = Boolean(item.disabled);

    const label = document.createElement('span');
    label.className = 'context-menu-label';
    label.textContent = item.label;
    node.appendChild(label);

    if (item.shortcut) {
      const shortcut = document.createElement('span');
      shortcut.className = 'context-menu-shortcut';
      shortcut.textContent = item.shortcut;
      node.appendChild(shortcut);
    }

    node.addEventListener('click', () => {
      closeContextMenu();
      handleMenuAction({ action: item.id });
    });

    menu.appendChild(node);
  }

  document.body.appendChild(menu);
  contextMenuEl = menu;

  // Keep the menu inside the window even when right-clicking near an edge.
  const rect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
  const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  document.addEventListener('mousedown', onDocumentMouseDown, true);
  document.addEventListener('keydown', onMenuKeyDown, true);
  window.addEventListener('blur', closeContextMenu);
  window.addEventListener('resize', closeContextMenu);
}

/* ------------------------------------------------------------------ */
/* tabs                                                                */
/* ------------------------------------------------------------------ */

/** Untitled tabs have no extension, so they are treated as markdown. */
const UNTITLED_FORMAT = {
  ext: '.md',
  kind: KIND_MARKDOWN,
  label: 'Markdown',
  hljs: 'markdown',
  cm: 'markdown',
  associate: true,
};

function createTab({ path = null, doc = null, text = '' }) {
  const tab = {
    id: state.nextTabId++,
    path,
    title: path ? basename(path) : '未命名',
    text,
    savedText: text,
    format: (path && formatFor(path)) || UNTITLED_FORMAT,
    encoding: (doc && doc.encoding) || 'utf-8',
    hasBom: (doc && doc.hasBom) || false,
    newline: (doc && doc.newline) || 'lf',
    mtimeMs: (doc && doc.mtimeMs) || 0,
    dirty: false,
    missing: false,
  };
  state.tabs.push(tab);
  return tab;
}

function updateTabbar() {
  el.tabbar.textContent = '';

  for (const tab of state.tabs) {
    const node = document.createElement('div');
    node.className = `tab${tab.id === state.activeId ? ' active' : ''}`;
    node.dataset.tabId = String(tab.id);
    node.title = tab.path || tab.title;

    const label = document.createElement('span');
    label.className = 'tab-label';
    label.textContent = tab.title;

    const dot = document.createElement('span');
    dot.className = `tab-dirty${tab.dirty ? '' : ' hidden'}`;

    const close = document.createElement('button');
    close.className = 'tab-close';
    close.textContent = '×';
    close.title = '关闭';
    close.dataset.closeTab = String(tab.id);

    node.append(label, dot, close);
    el.tabbar.appendChild(node);
  }
}

function updateTitle() {
  const tab = activeTab();
  if (!tab) {
    el.docTitle.textContent = '未打开文件';
    document.title = 'mdbox';
    return;
  }
  el.docTitle.textContent = tab.path || `${tab.title}（未保存）`;
  document.title = `${tab.dirty ? '• ' : ''}${tab.title} — mdbox`;
}

async function activateTab(id) {
  const tab = state.tabs.find((item) => item.id === id);
  if (!tab) return;

  state.activeId = id;
  hideBanner();

  editor.setLanguage((tab.format || UNTITLED_FORMAT).cm);
  editor.setDoc(tab.text);
  updateTabbar();
  updateTitle();
  updateStatus();
  renderPreview();
  updateTreeActive();
}

/**
 * @param {string} filePath
 * @param {object} [options]
 * @param {boolean} [options.preview] switch to the reading view afterwards, used
 *   when the file arrives from outside the app (file association, command line,
 *   second instance) - that is a "show me this document" request, not an edit.
 */
async function openPath(filePath, { preview = false } = {}) {
  if (!isSupported(filePath)) {
    toast(`不支持的文件类型：${basename(filePath)}`, 'error');
    return;
  }

  const existing = state.tabs.find((tab) => tab.path === filePath);
  if (existing) {
    await activateTab(existing.id);
    if (preview) applyMode('preview');
    return;
  }

  try {
    const doc = await api.readFile(filePath);
    const tab = createTab({ path: doc.path, doc, text: doc.text });
    await activateTab(tab.id);
    if (preview) applyMode('preview');
  } catch (err) {
    toast(`打开失败：${err && err.message ? err.message : filePath}`, 'error');
  }
}
async function closeTab(id) {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  if (index === -1) return;

  const tab = state.tabs[index];
  if (tab.dirty) {
    const choice = await showModal({
      title: '未保存的修改',
      message: `「${tab.title}」有未保存的修改，确定关闭吗？`,
      buttons: [
        { label: '取消', value: 'cancel' },
        { label: '不保存', value: 'discard' },
        { label: '保存并关闭', value: 'save', primary: true },
      ],
    });

    if (choice === 'cancel') return;
    if (choice === 'save') {
      await activateTab(tab.id);
      const saved = await saveActive();
      if (!saved) return;
    }
  }

  if (tab.path) api.watchStop(tab.path).catch(() => {});

  state.tabs.splice(index, 1);

  if (state.activeId === id) {
    const next = state.tabs[Math.max(0, index - 1)];
    state.activeId = next ? next.id : null;
    if (next) await activateTab(next.id);
    else {
      editor.setDoc('');
      el.preview.textContent = '';
      updateTabbar();
      updateTitle();
      updateStatus();
      // Nothing left to read, so the empty editor is the only sensible view.
      applyMode('edit');
    }
  } else {
    updateTabbar();
  }
}

/* ------------------------------------------------------------------ */
/* preview                                                             */
/* ------------------------------------------------------------------ */

function renderPreview() {
  const tab = activeTab();
  if (!tab) {
    el.preview.textContent = '';
    return;
  }

  const format = tab.format || UNTITLED_FORMAT;
  const docPath = tab.path || '';

  let fragment;
  if (format.kind === KIND_TEXT) {
    fragment = renderPlainText(tab.text);
  } else if (format.kind === KIND_MARKDOWN) {
    fragment = markdown.render(tab.text, docPath);
  } else {
    fragment = renderCodeBlock(tab.text, format.hljs);
  }

  // Lets the stylesheet drop the prose typography for non-markdown files.
  el.preview.dataset.kind = format.kind;
  el.preview.replaceChildren(fragment);
}

function schedulePreview() {
  if (previewTimer) return;
  previewTimer = setTimeout(() => {
    previewTimer = null;
    renderPreview();
  }, 90);
}

/* ------------------------------------------------------------------ */
/* status bar                                                          */
/* ------------------------------------------------------------------ */

function updateStatus() {
  const tab = activeTab();
  if (!tab) {
    el.statusPath.textContent = '就绪';
    el.statusEncoding.textContent = '';
    el.statusCursor.textContent = '';
    el.statusWords.textContent = '';
    return;
  }

  el.statusPath.textContent = tab.path || '未保存的新文件';
  const newlineLabel = tab.newline === 'crlf' ? 'CRLF' : tab.newline === 'cr' ? 'CR' : 'LF';
  const formatLabel = (tab.format || UNTITLED_FORMAT).label;
  el.statusEncoding.textContent = `${formatLabel} · ${tab.encoding.toUpperCase()} · ${newlineLabel}${
    tab.missing ? ' · 文件已删除' : ''
  }`;

  const { words, chars } = countWords(tab.text);
  el.statusWords.textContent = `${words} 词 · ${chars} 字符`;
  el.statusCursor.textContent = `行 ${cursorInfo.line}，列 ${cursorInfo.col}${
    cursorInfo.selected ? `（选中 ${cursorInfo.selected}）` : ''
  }`;
}

/* ------------------------------------------------------------------ */
/* saving                                                              */
/* ------------------------------------------------------------------ */

async function writeTab(tab, targetPath) {
  const result = await api.writeFile({
    path: targetPath,
    text: tab.text,
    encoding: tab.encoding,
    hasBom: tab.hasBom,
    newline: tab.newline,
  });

  const encodingChanged = result.encoding !== tab.encoding;
  tab.path = result.path;
  tab.title = basename(result.path);
  tab.encoding = result.encoding;
  tab.mtimeMs = result.mtimeMs;
  tab.savedText = tab.text;
  tab.dirty = false;
  tab.missing = false;

  updateTabbar();
  updateTitle();
  updateStatus();
  updateTreeActive();

  toast(encodingChanged ? '已保存（原 GBK 编码已转为 UTF-8）' : '已保存');
  return true;
}

async function saveActive() {
  const tab = activeTab();
  if (!tab) return false;

  if (!tab.path) return saveAs();

  try {
    return await writeTab(tab, tab.path);
  } catch (err) {
    toast(`保存失败：${err && err.message ? err.message : '未知错误'}`, 'error');
    return false;
  }
}

async function saveAs() {
  const tab = activeTab();
  if (!tab) return false;

  const suggestion = tab.path || 'untitled.md';
  const picked = await api.saveFileDialog({ defaultPath: suggestion });
  if (!picked) return false;

  try {
    return await writeTab(tab, picked.path);
  } catch (err) {
    toast(`保存失败：${err && err.message ? err.message : '未知错误'}`, 'error');
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* external changes                                                    */
/* ------------------------------------------------------------------ */

function showBanner(text, onPrimary, onSecondary) {
  el.bannerText.textContent = text;
  el.banner.classList.remove('hidden');
  el.bannerPrimary.onclick = onPrimary;
  el.bannerSecondary.onclick = onSecondary;
  el.bannerSecondary.classList.remove('hidden');
}

function hideBanner() {
  el.banner.classList.add('hidden');
  el.bannerPrimary.onclick = null;
  el.bannerSecondary.onclick = null;
  state.pendingConflict = null;
}

async function handleFileChanged(event) {
  const tab = state.tabs.find((item) => item.path === event.path);
  if (!tab) return;

  if (event.removed) {
    tab.missing = true;
    updateStatus();
    toast('文件已在磁盘上被删除', 'error');
    return;
  }

  if (!tab.dirty) {
    try {
      const doc = await api.readFile(event.path);
      tab.text = doc.text;
      tab.savedText = doc.text;
      tab.encoding = doc.encoding;
      tab.hasBom = doc.hasBom;
      tab.newline = doc.newline;
      tab.mtimeMs = doc.mtimeMs;
      tab.missing = false;
      if (state.activeId === tab.id) {
        editor.setDoc(doc.text);
        renderPreview();
      }
      updateStatus();
      toast('文件已在外部修改，已重新载入');
    } catch (err) {
      toast(`重新载入失败：${err && err.message ? err.message : ''}`, 'error');
    }
    return;
  }

  // Dirty and changed on disk: let the user decide, never guess.
  state.pendingConflict = { tabId: tab.id, path: event.path };
  showBanner(
    '磁盘上的文件已变更，但当前标签有未保存的修改。',
    async () => {
      const conflict = state.pendingConflict;
      hideBanner();
      if (!conflict) return;
      const target = state.tabs.find((item) => item.id === conflict.tabId);
      if (!target) return;
      try {
        const doc = await api.readFile(conflict.path);
        target.text = doc.text;
        target.savedText = doc.text;
        target.encoding = doc.encoding;
        target.hasBom = doc.hasBom;
        target.newline = doc.newline;
        target.dirty = false;
        if (state.activeId === target.id) {
          editor.setDoc(doc.text);
          renderPreview();
        }
        updateTabbar();
        updateTitle();
        updateStatus();
        toast('已用磁盘版本覆盖本地修改');
      } catch (err) {
        toast(`重新载入失败：${err && err.message ? err.message : ''}`, 'error');
      }
    },
    () => {
      hideBanner();
      toast('已保留本地修改，保存时会覆盖磁盘版本');
    },
  );
}

/* ------------------------------------------------------------------ */
/* folder tree                                                         */
/* ------------------------------------------------------------------ */

async function loadFolder(folderPath) {
  state.folderRoot = folderPath;
  state.treeCache.clear();
  state.expanded.clear();
  state.expanded.add(folderPath);
  el.folderLabel.textContent = basename(folderPath);

  await api.setSettings({ lastFolder: folderPath });
  await ensureDirLoaded(folderPath);
  renderTree();
}

async function ensureDirLoaded(dirPath) {
  if (state.treeCache.has(dirPath)) return state.treeCache.get(dirPath);
  const result = await api.listDir(dirPath);
  const entries = result && result.entries ? result.entries : [];
  state.treeCache.set(dirPath, entries);
  return entries;
}

function treeRow({ label, indent, twisty, onClick, active = false, title }) {
  const row = document.createElement('button');
  row.className = `tree-row${active ? ' active' : ''}`;
  row.type = 'button';
  row.style.paddingLeft = `${10 + indent * 14}px`;
  if (title) row.title = title;

  const twist = document.createElement('span');
  twist.className = 'tree-twisty';
  twist.textContent = twisty || '';

  const name = document.createElement('span');
  name.className = 'tree-name';
  name.textContent = label;

  row.append(twist, name);
  row.addEventListener('click', onClick);
  return row;
}

function renderTree() {
  el.tree.textContent = '';

  if (!state.folderRoot) {
    const empty = document.createElement('div');
    empty.className = 'tree-empty';
    empty.textContent = '还没有打开文件夹。\n点上方「打开文件夹」或按 Ctrl+Shift+O。';
    el.tree.appendChild(empty);
    return;
  }

  const active = activeTab();

  const walk = (dirPath, depth) => {
    const entries = state.treeCache.get(dirPath) || [];

    for (const entry of entries) {
      if (entry.type === 'dir') {
        const isOpen = state.expanded.has(entry.path);
        el.tree.appendChild(
          treeRow({
            label: entry.name,
            indent: depth,
            twisty: isOpen ? '▾' : '▸',
            title: entry.path,
            onClick: async () => {
              if (state.expanded.has(entry.path)) {
                state.expanded.delete(entry.path);
              } else {
                state.expanded.add(entry.path);
                await ensureDirLoaded(entry.path);
              }
              renderTree();
            },
          }),
        );

        if (isOpen) walk(entry.path, depth + 1);
      } else {
        el.tree.appendChild(
          treeRow({
            label: entry.name,
            indent: depth,
            title: entry.path,
            active: Boolean(active && active.path === entry.path),
            onClick: () => openPath(entry.path),
          }),
        );
      }
    }
  };

  walk(state.folderRoot, 0);
}

function updateTreeActive() {
  renderTree();
}

/* ------------------------------------------------------------------ */
/* menu actions                                                        */
/* ------------------------------------------------------------------ */

async function handleMenuAction({ action }) {
  switch (action) {
    case 'new': {
      const tab = createTab({ text: '' });
      await activateTab(tab.id);
      break;
    }
    case 'open-file': {
      const picked = await api.openFileDialog();
      if (picked) await openPath(picked.path);
      break;
    }
    case 'open-folder': {
      const picked = await api.openFolderDialog();
      if (picked) await loadFolder(picked.path);
      break;
    }
    case 'save':
      await saveActive();
      break;
    case 'save-as':
      await saveAs();
      break;
    case 'close-tab':
      if (state.activeId != null) await closeTab(state.activeId);
      break;
    case 'undo':
      editor.undo();
      break;
    case 'redo':
      editor.redo();
      break;
    case 'find':
      editor.openSearch();
      break;
    case 'toggle-mode':
      toggleMode();
      break;
    case 'mode-preview':
      applyMode('preview');
      break;
    case 'mode-edit':
      applyMode('edit');
      break;
    case 'toggle-sidebar':
      toggleSidebar();
      break;
    case 'toggle-preview':
      togglePreview();
      break;
    case 'toggle-theme':
      cycleTheme();
      break;
    case 'font-inc':
      await setFontSize(state.settings.previewFontSize + FONT_STEP);
      break;
    case 'font-dec':
      await setFontSize(state.settings.previewFontSize - FONT_STEP);
      break;
    case 'reload': {
      const tab = activeTab();
      if (tab && tab.path) {
        try {
          const doc = await api.readFile(tab.path);
          tab.text = doc.text;
          tab.savedText = doc.text;
          tab.encoding = doc.encoding;
          tab.hasBom = doc.hasBom;
          tab.newline = doc.newline;
          tab.dirty = false;
          if (state.activeId === tab.id) {
            editor.setDoc(doc.text);
            renderPreview();
          }
          updateTabbar();
          updateTitle();
          updateStatus();
          toast('已重新载入');
        } catch (err) {
          toast(`重新载入失败：${err && err.message ? err.message : ''}`, 'error');
        }
      }
      break;
    }
    case 'copy-all': {
      const tab = activeTab();
      if (tab) {
        await api.writeClipboard(tab.text);
        toast('已复制全文');
      }
      break;
    }
    case 'cut': {
      const selection = editor.view.state.selection.main;
      const text = editor.view.state.sliceDoc(selection.from, selection.to);
      if (text) {
        await api.writeClipboard(text);
        editor.view.dispatch(editor.view.state.replaceSelection(''));
      }
      break;
    }
    case 'copy': {
      const selection = editor.view.state.selection.main;
      const text = editor.view.state.sliceDoc(selection.from, selection.to);
      if (text) {
        await api.writeClipboard(text);
      } else {
        toast('没有选中内容');
      }
      break;
    }
    case 'paste': {
      const text = await api.readClipboard();
      if (text) {
        editor.view.dispatch(editor.view.state.replaceSelection(text));
      }
      break;
    }
    case 'select-all': {
      if (state.mode === 'preview') {
        const range = document.createRange();
        range.selectNodeContents(el.preview);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      } else {
        editor.view.dispatch({
          selection: { anchor: 0, head: editor.view.state.doc.length },
        });
      }
      break;
    }
    case 'close-window':
      window.close();
      break;
    case 'about': {
      const info = await api.appInfo();
      showModal({
        title: '关于 mdbox',
        message: `版本 ${info.version}\nElectron ${info.electron}\nChromium ${info.chrome}\n数据目录 ${info.dataDir}`,
        buttons: [{ label: '好', value: 'ok', primary: true }],
      });
      break;
    }
    default:
      break;
  }
}

function toggleSidebar() {
  state.settings.sidebarVisible = !state.settings.sidebarVisible;
  el.sidebar.classList.toggle('collapsed', !state.settings.sidebarVisible);
  el.btnSidebar.classList.toggle('active', state.settings.sidebarVisible);
  api.setSettings({ sidebarVisible: state.settings.sidebarVisible });
}

function togglePreview() {
  // In reading mode the preview is the whole window; hiding it makes no sense.
  if (state.mode === 'preview') return;
  state.settings.previewVisible = !state.settings.previewVisible;
  el.previewPane.classList.toggle('hidden', !state.settings.previewVisible);
  api.setSettings({ previewVisible: state.settings.previewVisible });
}

/* ------------------------------------------------------------------ */
/* sidebar resize                                                      */
/* ------------------------------------------------------------------ */

function setupSplitter() {
  let dragging = false;

  el.splitter.addEventListener('mousedown', (event) => {
    dragging = true;
    el.splitter.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
    event.preventDefault();
  });

  window.addEventListener('mousemove', (event) => {
    if (!dragging) return;
    const width = Math.min(Math.max(event.clientX, 150), window.innerWidth * 0.6);
    el.sidebar.style.width = `${width}px`;
  });

  window.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    el.splitter.classList.remove('dragging');
    document.body.style.cursor = '';
    const width = parseInt(el.sidebar.style.width, 10);
    if (Number.isFinite(width)) {
      state.settings.sidebarWidth = width;
      api.setSettings({ sidebarWidth: width });
    }
  });
}

/* ------------------------------------------------------------------ */
/* boot                                                                */
/* ------------------------------------------------------------------ */

function showBridgeError() {
  document.body.textContent = '';
  const box = document.createElement('div');
  box.style.cssText = 'padding:32px;font-family:system-ui;line-height:1.8;color:#c93b3b';
  box.textContent = '预加载脚本未就绪：window.mdbox 不存在。请用 start.cmd debug 查看 Electron 报错。';
  document.body.appendChild(box);
}

async function boot() {
  if (!api) {
    showBridgeError();
    return;
  }

  state.settings = { ...state.settings, ...(await api.getSettings()) };
  applyTheme(state.settings.theme);
  applyFontSize(state.settings.previewFontSize);

  el.sidebar.style.width = `${state.settings.sidebarWidth || 260}px`;
  if (state.settings.sidebarVisible === false) el.sidebar.classList.add('collapsed');
  el.btnSidebar.classList.toggle('active', state.settings.sidebarVisible !== false);
  if (state.settings.previewVisible === false) el.previewPane.classList.add('hidden');

  markdown = createMarkdown();
  editor = createEditor({
    parent: document.getElementById('editor'),
    doc: '',
    onChange: (text) => {
      const tab = activeTab();
      if (!tab) return;
      tab.text = text;
      const dirty = text !== tab.savedText;
      if (dirty !== tab.dirty) {
        tab.dirty = dirty;
        updateTabbar();
        updateTitle();
      }
      updateStatus();
      schedulePreview();
    },
    onCursor: (info) => {
      cursorInfo = info;
      updateStatus();
    },
    onSaveRequested: () => saveActive(),
  });

  // toolbar
  document.getElementById('btn-open-file').addEventListener('click', () => handleMenuAction({ action: 'open-file' }));
  document.getElementById('btn-open-folder').addEventListener('click', () => handleMenuAction({ action: 'open-folder' }));
  document.getElementById('btn-save').addEventListener('click', () => saveActive());
  el.btnSidebar.addEventListener('click', toggleSidebar);
  el.btnTheme.addEventListener('click', cycleTheme);

  // tabs
  el.tabbar.addEventListener('click', async (event) => {
    const closeButton = event.target.closest('[data-close-tab]');
    if (closeButton) {
      event.stopPropagation();
      await closeTab(Number(closeButton.dataset.closeTab));
      return;
    }
    const tabNode = event.target.closest('[data-tab-id]');
    if (tabNode) await activateTab(Number(tabNode.dataset.tabId));
  });

  // links in the preview open in the system browser, never in-app
  el.preview.addEventListener('click', async (event) => {
    const anchor = event.target.closest('a');
    if (!anchor) return;
    const href = anchor.getAttribute('href') || '';
    event.preventDefault();
    if (/^https?:\/\//i.test(href)) {
      api.openExternal(href);
    } else if (href && !href.startsWith('#')) {
      toast(`不支持的链接：${href}`);
    }
  });

  setupSplitter();

  // Right-click is the only chrome in reading mode, so it has to work anywhere.
  document.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    showContextMenu(event.clientX, event.clientY);
  });

  api.onMenuAction(handleMenuAction);
  api.onFileChanged(handleFileChanged);
  api.onOpenPath(({ path }) => openPath(path, { preview: true }));

  // Dropping a file is a "show me this" gesture, same as double-clicking it.
  api.onFilesDropped(async (paths) => {
    const supported = paths.find((item) => isSupported(item));
    if (!supported) {
      toast('不支持的文件类型');
      return;
    }
    await openPath(supported, { preview: true });
  });
  api.onRequestClose(async () => {
    const dirtyTabs = state.tabs.filter((tab) => tab.dirty);
    if (!dirtyTabs.length) {
      api.respondClose(true);
      return;
    }
    const choice = await showModal({
      title: '有未保存的修改',
      message: `以下标签有未保存的修改：\n${dirtyTabs.map((tab) => `· ${tab.title}`).join('\n')}`,
      buttons: [
        { label: '取消', value: 'cancel' },
        { label: '直接退出', value: 'discard' },
        { label: '保存并退出', value: 'save', primary: true },
      ],
    });

    if (choice === 'cancel') return;
    if (choice === 'discard') {
      api.respondClose(true);
      return;
    }
    if (choice === 'save') {
      for (const tab of dirtyTabs) {
        await activateTab(tab.id);
        const ok = await saveActive();
        if (!ok) return;
      }
      api.respondClose(true);
    }
  });

  if (state.settings.lastFolder) {
    try {
      await ensureDirLoaded(state.settings.lastFolder);
      state.folderRoot = state.settings.lastFolder;
      state.expanded.add(state.settings.lastFolder);
      el.folderLabel.textContent = basename(state.settings.lastFolder);
      renderTree();
    } catch {
      /* a folder that no longer exists is not worth an error dialog */
    }
  } else {
    renderTree();
  }

  // A file handed over by Windows (double-click, "open with", command line)
  // opens straight into the reading view - no welcome tab, no editor chrome.
  const startupFile = await api.getStartupFile();
  if (startupFile) {
    applyMode('preview');
    await openPath(startupFile, { preview: true });
    if (!state.tabs.length) {
      // The file could not be read; fall back to a usable editor.
      applyMode('edit');
      const fallback = createTab({ text: WELCOME });
      await activateTab(fallback.id);
    }
    return;
  }

  const first = createTab({ text: WELCOME });
  await activateTab(first.id);
  applyMode('edit');
}

boot().catch((err) => {
  console.error(err);
  toast(`启动失败：${err && err.message ? err.message : err}`, 'error');
});
