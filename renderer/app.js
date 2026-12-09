/**
 * Renderer entry point.
 *
 * Owns all UI state: tabs, the folder tree, the preview, and the save/conflict
 * flows. Filesystem access goes exclusively through window.ycnt (preload).
 *
 * Every user-facing string goes through tr(), so switching the language only
 * needs a re-render of the current state instead of a page reload.
 */

import { createMarkdown, renderCodeBlock, renderPlainText } from './lib/markdown.js';
import { createEditor } from './lib/editor.js';
import { basename, dirname } from './lib/paths.js';
import { createFinder } from './lib/find.js';
import { formatFor, isSupported, KIND_MARKDOWN, KIND_TEXT } from '../src/formats.js';
import { t, resolveLanguage, resolveLocale, nextLanguageSetting } from '../src/i18n.js';
import {
  buildContextMenu,
  clampFontSize,
  themeLabel,
  FONT_STEP,
  FONT_DEFAULT,
} from './lib/menu-model.js';

const api = window.ycnt;

const state = {
  settings: {
    theme: 'system',
    language: null,
    sidebarWidth: 260,
    sidebarVisible: true,
    previewVisible: true,
    previewFontSize: FONT_DEFAULT,
  },
  // Effective UI locale. Seeded from the browser so the first paint and the
  // preload-failure screen are already in the right language; boot() replaces it
  // with the locale the main process resolved.
  locale: resolveLanguage(null, typeof navigator === 'undefined' ? null : navigator.language),
  // app.getLocale() as reported by main, used when settings.language is null.
  systemLocale: null,
  // settings.language: null means "follow the system".
  language: null,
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
  findOpen: false,
};

let editor = null;
let markdown = null;
let finder = null;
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
  findbar: document.getElementById('findbar'),
  findInput: document.getElementById('find-input'),
  findCount: document.getElementById('find-count'),
  findPrev: document.getElementById('find-prev'),
  findNext: document.getElementById('find-next'),
  findClose: document.getElementById('find-close'),
  findReplaceRow: document.getElementById('find-replace-row'),
  findReplaceInput: document.getElementById('find-replace-input'),
  findReplaceAll: document.getElementById('find-replace-all'),
};

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function activeTab() {
  return state.tabs.find((tab) => tab.id === state.activeId) || null;
}

/** Translates a key into the current UI locale. */
function tr(key, params) {
  return t(key, state.locale, params);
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
/* language                                                            */
/* ------------------------------------------------------------------ */

/**
 * Fills every static string in index.html from the dictionary.
 *
 * The markup keeps its Chinese text as a pre-JS fallback, so this pass is what
 * makes the shell switch languages without a reload.
 */
function applyStaticText() {
  document.documentElement.lang = state.locale;

  for (const node of document.querySelectorAll('[data-i18n]')) {
    node.textContent = tr(node.dataset.i18n);
  }
  for (const node of document.querySelectorAll('[data-i18n-title]')) {
    node.title = tr(node.dataset.i18nTitle);
  }
  for (const node of document.querySelectorAll('[data-i18n-aria-label]')) {
    node.setAttribute('aria-label', tr(node.dataset.i18nAriaLabel));
  }
}

function welcomeText() {
  return tr('doc.welcome');
}

/**
 * Rewrites the welcome tab in the new language.
 *
 * Only untouched welcome tabs are refreshed: once the user has typed into one it
 * is their document, not a placeholder.
 */
function refreshWelcomeTabs() {
  for (const tab of state.tabs) {
    if (!tab.welcome || tab.dirty) continue;
    tab.text = welcomeText();
    tab.savedText = tab.text;
    if (state.activeId === tab.id && editor) {
      editor.setDoc(tab.text);
      renderPreview();
    }
  }
}

/** Re-renders everything that holds a translated string. */
function applyLanguageToUi() {
  applyStaticText();
  applyTheme(state.settings.theme);
  updateTabbar();
  updateTitle();
  updateStatus();
  renderTree();
  refreshWelcomeTabs();
}

/**
 * Switches the UI language.
 *
 * @param {null|string} language settings.language; null follows the system
 */
async function setLanguage(language) {
  const normalized = language === null || language === undefined || language === '' ? null : resolveLocale(language);

  state.language = normalized;
  state.settings.language = normalized;
  state.locale = resolveLanguage(normalized, state.systemLocale);

  applyLanguageToUi();
  // The main process persists the value and rebuilds the native menu from it.
  await api.setSettings({ language: normalized });
}

/** Cycles follow system -> Chinese -> English, same order as the native menu. */
function cycleLanguage() {
  setLanguage(nextLanguageSetting(state.language));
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
  el.btnTheme.title = tr('menu.context.theme', { theme: themeLabel(mode, state.locale) });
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
  applyTheme(state.settings.theme);

  if (state.mode === 'preview') {
    // The preview pane is what the reading view shows, so it must not stay
    // hidden from a previous toggle in edit mode.
    el.previewPane.classList.remove('hidden');
    closeContextMenu();
  } else {
    if (state.settings.previewVisible === false) el.previewPane.classList.add('hidden');
    if (editor) editor.focus();
  }

  // The find bar searches whichever surface is on screen; switching modes with
  // it open has to move the search over rather than silently keep looking at a
  // hidden pane.
  if (state.findOpen) {
    syncFinderContext();
    syncFindReplaceVisibility();
  }
}

/* ------------------------------------------------------------------ */
/* find bar                                                            */
/* ------------------------------------------------------------------ */

function syncFinderContext() {
  if (!finder) return;
  finder.setContext({
    backend: state.mode === 'preview' ? 'preview' : 'editor',
    view: editor ? editor.view : null,
    previewRoot: el.preview,
  });
}

function updateFindCount(current, total) {
  if (!el.findCount) return;
  const noMatch = total === 0;
  el.findCount.classList.toggle('no-match', noMatch && el.findInput.value.length > 0);
  el.findInput.classList.toggle('no-match', noMatch && el.findInput.value.length > 0);

  if (!el.findInput.value) {
    el.findCount.textContent = '';
    return;
  }
  el.findCount.textContent = noMatch
    ? tr('find.noResults')
    : tr('find.count', { current, total });
}

function openFind() {
  if (!finder) return;
  state.findOpen = true;
  el.findbar.classList.remove('hidden');
  syncFinderContext();
  syncFindReplaceVisibility();

  // Pre-fill from the editor selection so "find" after selecting a word just works.
  if (state.mode !== 'preview' && editor) {
    const selection = editor.view.state.selection.main;
    const selected = editor.view.state.sliceDoc(selection.from, selection.to);
    if (selected && !selected.includes('\n') && selected.length <= 120) {
      el.findInput.value = selected;
    }
  }

  el.findInput.focus();
  el.findInput.select();
  if (el.findInput.value) finder.setQuery(el.findInput.value);
}

function closeFind() {
  if (!state.findOpen) return;
  state.findOpen = false;
  el.findbar.classList.add('hidden');
  if (finder) finder.clear();
  if (editor) editor.setFindHighlights('');
  updateFindCount(0, 0);
  // Give the keyboard back to whatever was focused before.
  if (state.mode === 'preview') el.previewPane.focus();
  else if (editor) editor.focus();
}

function stepFind(direction) {
  if (!finder) return;
  if (direction > 0) finder.next();
  else finder.previous();
}

/**
 * Replaces every match in the editor.
 *
 * Reading mode is read-only by design, so the button is only offered in edit
 * mode; calling this from anywhere else is a no-op rather than a surprise edit.
 */
function replaceAllMatches() {
  if (!editor || state.mode === 'preview' || !finder) return;

  const query = finder.query;
  if (!query) return;

  const replacement = el.findReplaceInput.value;
  const replaced = editor.replaceAll(query, replacement);

  if (replaced === 0) {
    toast(tr('find.replaceNone'));
    return;
  }

  // The document changed, so the match list is stale; re-run it.
  finder.refresh();
  updateTabbar();
  updateTitle();
  updateStatus();
  toast(tr('find.replaced', { count: replaced }));
}

/** The replace row only makes sense where the text can actually change. */
function syncFindReplaceVisibility() {
  if (!el.findReplaceRow) return;
  el.findReplaceRow.classList.toggle('hidden', state.mode === 'preview');
}

function setupFindBar() {
  finder = createFinder({
    onCount: (current, total) => updateFindCount(current, total),
    // The editor keeps its own decorations, so it needs to be told the same
    // query and active index that reading mode computes from DOM ranges.
    onHighlight: ({ query, index, total }) => {
      if (!editor || state.mode === 'preview') return;
      editor.setFindHighlights(total > 0 ? query : '', index);
    },
  });

  el.findInput.addEventListener('input', () => {
    finder.setQuery(el.findInput.value);
  });

  el.findInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      stepFind(event.shiftKey ? -1 : 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeFind();
    }
  });

  el.findNext.addEventListener('click', () => stepFind(1));
  el.findPrev.addEventListener('click', () => stepFind(-1));
  el.findClose.addEventListener('click', () => closeFind());

  el.findReplaceInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      replaceAllMatches();
    }
  });

  el.findReplaceAll.addEventListener('click', () => replaceAllMatches());

  // Ctrl+F works in both modes; in edit mode CodeMirror no longer claims it.
  document.addEventListener('keydown', (event) => {
    const isFind = (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'f';
    if (!isFind) return;
    event.preventDefault();
    openFind();
  });

  // Escape closes the bar from anywhere, unless a dialog is in front of it.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !state.findOpen) return;
    if (!el.modalBackdrop.classList.contains('hidden')) return;
    if (!el.banner.classList.contains('hidden')) return;
    event.preventDefault();
    closeFind();
  });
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
    locale: state.locale,
    language: state.language,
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
    // Exposed for the probe/screenshot harness, which drives the menu the same
    // way a user would instead of reaching into app state.
    if (item.id) node.dataset.action = item.id;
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

/**
 * Display name of a tab.
 *
 * Derived on every render instead of stored: an untitled tab is named from the
 * dictionary, so it has to follow a language change like the rest of the UI.
 */
function tabTitle(tab) {
  return tab.path ? basename(tab.path) : tr('tab.untitled');
}

function createTab({ path = null, doc = null, text = '', welcome = false }) {
  const tab = {
    id: state.nextTabId++,
    path,
    text,
    savedText: text,
    format: (path && formatFor(path)) || UNTITLED_FORMAT,
    encoding: (doc && doc.encoding) || 'utf-8',
    hasBom: (doc && doc.hasBom) || false,
    newline: (doc && doc.newline) || 'lf',
    mtimeMs: (doc && doc.mtimeMs) || 0,
    dirty: false,
    missing: false,
    // Marks the placeholder document so it can be retranslated in place.
    welcome,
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
    node.title = tab.path || tabTitle(tab);

    const label = document.createElement('span');
    label.className = 'tab-label';
    label.textContent = tabTitle(tab);

    const dot = document.createElement('span');
    dot.className = `tab-dirty${tab.dirty ? '' : ' hidden'}`;

    const close = document.createElement('button');
    close.className = 'tab-close';
    close.textContent = '×';
    close.title = tr('tab.close');
    close.dataset.closeTab = String(tab.id);

    node.append(label, dot, close);
    el.tabbar.appendChild(node);
  }
}

function updateTitle() {
  const tab = activeTab();
  if (!tab) {
    el.docTitle.textContent = tr('status.noFile');
    document.title = 'ycnt';
    return;
  }
  el.docTitle.textContent = tab.path || tr('tab.unsavedTitle', { name: tabTitle(tab) });
  document.title = `${tab.dirty ? '• ' : ''}${tabTitle(tab)} — ycnt`;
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
    toast(tr('toast.unsupportedType', { name: basename(filePath) }), 'error');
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
    toast(tr('toast.openFailed', { error: err && err.message ? err.message : filePath }), 'error');
  }
}
async function closeTab(id) {
  const index = state.tabs.findIndex((tab) => tab.id === id);
  if (index === -1) return;

  const tab = state.tabs[index];
  if (tab.dirty) {
    const choice = await showModal({
      title: tr('modal.unsavedChanges'),
      message: tr('modal.unsavedChangesMessage', { name: tabTitle(tab) }),
      buttons: [
        { label: tr('modal.cancel'), value: 'cancel' },
        { label: tr('modal.discard'), value: 'discard' },
        { label: tr('modal.saveAndClose'), value: 'save', primary: true },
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

  // The rendered DOM was just replaced, so any highlight ranges the find bar
  // holds now point at detached nodes.
  if (state.findOpen && state.mode === 'preview') finder.refresh();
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
    el.statusPath.textContent = tr('status.ready');
    el.statusEncoding.textContent = '';
    el.statusCursor.textContent = '';
    el.statusWords.textContent = '';
    return;
  }

  el.statusPath.textContent = tab.path || tr('status.unsavedFile');

  // The format label comes from src/formats.js, which the installer scripts also
  // read, so it is shown verbatim instead of being translated here.
  const newlineLabel = tab.newline === 'crlf' ? 'CRLF' : tab.newline === 'cr' ? 'CR' : 'LF';
  const formatLabel = (tab.format || UNTITLED_FORMAT).label;
  const encodingParts = [formatLabel, tab.encoding.toUpperCase(), newlineLabel];
  if (tab.missing) encodingParts.push(tr('status.deleted'));
  el.statusEncoding.textContent = encodingParts.join(' · ');

  const { words, chars } = countWords(tab.text);
  el.statusWords.textContent = tr('status.words', { words, chars });
  // Two fragments rather than one sentence: the selection suffix is optional and
  // both locales keep it as a parenthetical.
  el.statusCursor.textContent =
    tr('status.cursor', { line: cursorInfo.line, col: cursorInfo.col }) +
    (cursorInfo.selected ? tr('status.cursorSelected', { count: cursorInfo.selected }) : '');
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
  tab.encoding = result.encoding;
  tab.mtimeMs = result.mtimeMs;
  tab.savedText = tab.text;
  tab.dirty = false;
  tab.missing = false;

  updateTabbar();
  updateTitle();
  updateStatus();
  updateTreeActive();

  // Both keys are spelled out so the wiring test can verify them.
  if (encodingChanged) toast(tr('toast.savedEncoding'));
  else toast(tr('toast.saved'));
  return true;
}

async function saveActive() {
  const tab = activeTab();
  if (!tab) return false;

  if (!tab.path) return saveAs();

  try {
    return await writeTab(tab, tab.path);
  } catch (err) {
    toast(tr('toast.saveFailed', { error: err && err.message ? err.message : tr('error.unknown') }), 'error');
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
    toast(tr('toast.saveFailed', { error: err && err.message ? err.message : tr('error.unknown') }), 'error');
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
    toast(tr('toast.deleted'), 'error');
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
      toast(tr('toast.externalReload'));
    } catch (err) {
      toast(tr('toast.reloadFailed', { error: err && err.message ? err.message : '' }), 'error');
    }
    return;
  }

  // Dirty and changed on disk: let the user decide, never guess.
  state.pendingConflict = { tabId: tab.id, path: event.path };
  showBanner(
    tr('banner.conflict'),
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
        toast(tr('toast.overwritten'));
      } catch (err) {
        toast(tr('toast.reloadFailed', { error: err && err.message ? err.message : '' }), 'error');
      }
    },
    () => {
      hideBanner();
      toast(tr('toast.keptLocal'));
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
  // The sidebar header is the folder name, or the "no folder" placeholder.
  el.folderLabel.textContent = state.folderRoot ? basename(state.folderRoot) : tr('sidebar.noFolder');

  if (!state.folderRoot) {
    const empty = document.createElement('div');
    empty.className = 'tree-empty';
    empty.textContent = tr('sidebar.empty');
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

async function handleMenuAction({ action, locale }) {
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
      openFind();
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
    case 'language':
      // Right-click item: cycles follow system -> Chinese -> English.
      await cycleLanguage();
      break;
    case 'set-language':
      // Native menu item: pins one specific language (null = follow system).
      await setLanguage(locale === undefined ? null : locale);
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
          toast(tr('toast.reloaded'));
        } catch (err) {
          toast(tr('toast.reloadFailed', { error: err && err.message ? err.message : '' }), 'error');
        }
      }
      break;
    }
    case 'copy-all': {
      const tab = activeTab();
      if (tab) {
        await api.writeClipboard(tab.text);
        toast(tr('toast.copiedAll'));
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
        toast(tr('toast.noSelection'));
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
        title: tr('modal.aboutTitle'),
        message: tr('modal.aboutMessage', {
          version: info.version,
          electron: info.electron,
          chrome: info.chrome,
          dataDir: info.dataDir,
        }),
        buttons: [{ label: tr('modal.ok'), value: 'ok', primary: true }],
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
  box.textContent = tr('bridge.missing');
  document.body.appendChild(box);
}

async function boot() {
  if (!api) {
    showBridgeError();
    return;
  }

  state.settings = { ...state.settings, ...(await api.getSettings()) };
  state.language =
    state.settings.language === null || state.settings.language === undefined
      ? null
      : resolveLocale(state.settings.language);

  // The renderer has no app.getLocale(); main resolves the system locale for it.
  const localeInfo = await api.getLocale().catch(() => null);
  state.systemLocale =
    localeInfo && localeInfo.system
      ? localeInfo.system
      : typeof navigator === 'undefined'
        ? null
        : navigator.language;
  state.locale = resolveLanguage(state.language, state.systemLocale);

  applyStaticText();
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
      toast(tr('toast.unsupportedLink', { href }));
    }
  });

  setupSplitter();
  setupFindBar();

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
      toast(tr('toast.unsupported'));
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
      title: tr('modal.quitTitle'),
      message: tr('modal.quitMessage', {
        list: dirtyTabs.map((tab) => `· ${tabTitle(tab)}`).join('\n'),
      }),
      buttons: [
        { label: tr('modal.cancel'), value: 'cancel' },
        { label: tr('modal.quitDiscard'), value: 'discard' },
        { label: tr('modal.quitSave'), value: 'save', primary: true },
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
      const fallback = createTab({ text: welcomeText(), welcome: true });
      await activateTab(fallback.id);
    }
    return;
  }

  const first = createTab({ text: welcomeText(), welcome: true });
  await activateTab(first.id);
  applyMode('edit');
}

boot().catch((err) => {
  console.error(err);
  toast(tr('toast.bootFailed', { error: err && err.message ? err.message : err }), 'error');
});
