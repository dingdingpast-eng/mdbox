'use strict';
/**
 * UI translations.
 *
 * Plain CommonJS with no electron dependency: the main process, the preload-free
 * renderer bundle and the unit tests all load the same dictionary, so a key that
 * exists for one of them exists for all.
 *
 * Keys are flat dotted strings ('menu.file.openFile'), never nested objects: a
 * missing key is then a one-line diff instead of a silent `undefined` deep in a
 * template, and the key-set comparison in test/i18n.js stays trivial.
 *
 * Chinese lives in the values only. That is UI content, not a comment, so it is
 * allowed here by the project rules (see AGENTS.md).
 */

const DEFAULT_LOCALE = 'zh-CN';

const LOCALES = ['zh-CN', 'en'];

/**
 * Values are user-facing strings, so Chinese is expected in the zh-CN table.
 * Both tables must carry exactly the same keys; test/i18n.js fails otherwise.
 */
const MESSAGES = {
  'zh-CN': {
    /* ---------------- native application menu ---------------- */
    'menu.file': '文件',
    'menu.file.new': '新建',
    'menu.file.openFile': '打开文件…',
    'menu.file.openFolder': '打开文件夹…',
    'menu.file.save': '保存',
    'menu.file.saveAs': '另存为…',
    'menu.file.closeTab': '关闭标签页',
    'menu.file.quit': '退出',

    'menu.edit': '编辑',
    'menu.edit.undo': '撤销',
    'menu.edit.redo': '重做',
    'menu.edit.cut': '剪切',
    'menu.edit.copy': '复制',
    'menu.edit.paste': '粘贴',
    'menu.edit.selectAll': '全选',
    'menu.edit.find': '查找',

    'find.placeholder': '查找',
    'find.noResults': '无结果',
    'find.count': '{current}/{total}',
    'find.previous': '上一个 (Shift+Enter)',
    'find.next': '下一个 (Enter)',
    'find.close': '关闭 (Esc)',
    'find.replacePlaceholder': '替换为',
    'find.replaceAll': '全部替换',
    'find.replaced': '已替换 {count} 处',
    'find.replaceNone': '没有可替换的内容',

    'menu.view': '视图',
    'menu.view.toggleMode': '阅读模式 / 编辑模式',
    'menu.view.toggleSidebar': '切换侧栏',
    'menu.view.togglePreview': '隐藏预览栏（仅编辑模式）',
    'menu.view.toggleTheme': '切换主题',
    'menu.view.language': '语言',
    'menu.view.reload': '重新载入',
    'menu.view.devTools': '开发者工具',
    'menu.view.actualSize': '实际大小',
    'menu.view.zoomIn': '放大',
    'menu.view.zoomOut': '缩小',
    'menu.view.fullscreen': '全屏',

    'menu.help': '帮助',
    'menu.help.about': '关于 ycnt',

    /* ---------------- language and theme names ---------------- */
    'language.system': '跟随系统',
    'language.zh-CN': '中文',
    'language.en': 'English',

    'theme.system': '跟随系统',
    'theme.light': '浅色',
    'theme.dark': '深色',

    /* ---------------- dialogs (main process) ---------------- */
    'dialog.openFile.title': '打开文件',
    'dialog.openFolder.title': '打开文件夹',
    'dialog.saveFile.title': '另存为',
    'dialog.filter.markdown': 'Markdown',
    'dialog.filter.text': '文本',
    'dialog.filter.code': '代码与配置',
    'dialog.filter.supported': '所有支持的文件',
    'dialog.filter.all': '所有文件',

    /* ---------------- main-process errors ---------------- */
    'error.invalidPath': '路径无效',
    'error.invalidParams': '参数无效',
    'error.readDirFailed': '读取目录失败',
    'error.unknown': '未知错误',

    /* ---------------- toolbar ---------------- */
    'toolbar.sidebar': '切换侧栏',
    'toolbar.sidebarTitle': '切换侧栏 (Ctrl+B)',
    'toolbar.openFile': '打开文件',
    'toolbar.openFileTitle': '打开文件 (Ctrl+O)',
    'toolbar.openFolder': '打开文件夹',
    'toolbar.openFolderTitle': '打开文件夹 (Ctrl+Shift+O)',
    'toolbar.save': '保存',
    'toolbar.saveTitle': '保存 (Ctrl+S)',
    'toolbar.theme': '切换主题',
    'toolbar.themeTitle': '切换主题 (Ctrl+Shift+T)',

    /* ---------------- sidebar and splitter ---------------- */
    'sidebar.noFolder': '未打开文件夹',
    'sidebar.empty': '还没有打开文件夹。\n点上方「打开文件夹」或按 Ctrl+Shift+O。',
    'splitter.title': '拖动调整宽度',

    /* ---------------- tabs ---------------- */
    'tab.untitled': '未命名',
    'tab.close': '关闭',
    'tab.unsavedTitle': '{name}（未保存）',

    /* ---------------- status bar ---------------- */
    'status.noFile': '未打开文件',
    'status.ready': '就绪',
    'status.unsavedFile': '未保存的新文件',
    'status.deleted': '文件已删除',
    'status.words': '{words} 词 · {chars} 字符',
    'status.cursor': '行 {line}，列 {col}',
    'status.cursorSelected': '（选中 {count}）',

    /* ---------------- external change banner ---------------- */
    'banner.conflict': '磁盘上的文件已变更，但当前标签有未保存的修改。',
    'banner.reload': '重新载入',
    'banner.keepMine': '保留我的修改',

    /* ---------------- toasts ---------------- */
    'toast.unsupportedType': '不支持的文件类型：{name}',
    'toast.unsupported': '不支持的文件类型',
    'toast.openFailed': '打开失败：{error}',
    'toast.saved': '已保存',
    'toast.savedEncoding': '已保存（原 GBK 编码已转为 UTF-8）',
    'toast.saveFailed': '保存失败：{error}',
    'toast.deleted': '文件已在磁盘上被删除',
    'toast.externalReload': '文件已在外部修改，已重新载入',
    'toast.reloadFailed': '重新载入失败：{error}',
    'toast.overwritten': '已用磁盘版本覆盖本地修改',
    'toast.keptLocal': '已保留本地修改，保存时会覆盖磁盘版本',
    'toast.reloaded': '已重新载入',
    'toast.copiedAll': '已复制全文',
    'toast.noSelection': '没有选中内容',
    'toast.unsupportedLink': '不支持的链接：{href}',
    'toast.bootFailed': '启动失败：{error}',

    /* ---------------- modals ---------------- */
    'modal.unsavedChanges': '未保存的修改',
    'modal.unsavedChangesMessage': '「{name}」有未保存的修改，确定关闭吗？',
    'modal.quitTitle': '有未保存的修改',
    'modal.quitMessage': '以下标签有未保存的修改：\n{list}',
    'modal.cancel': '取消',
    'modal.discard': '不保存',
    'modal.saveAndClose': '保存并关闭',
    'modal.quitDiscard': '直接退出',
    'modal.quitSave': '保存并退出',
    'modal.ok': '好',
    'modal.aboutTitle': '关于 ycnt',
    'modal.aboutMessage': '版本 {version}\nElectron {electron}\nChromium {chrome}\n数据目录 {dataDir}',

    /* ---------------- preload failure ---------------- */
    'bridge.missing': '预加载脚本未就绪：window.ycnt 不存在。请用 start.cmd debug 查看 Electron 报错。',

    /* ---------------- right-click menu ---------------- */
    'menu.context.editThisFile': '编辑此文件',
    'menu.context.readingMode': '阅读模式',
    'menu.context.reload': '重新载入',
    'menu.context.copyAll': '复制全文',
    'menu.context.save': '保存',
    'menu.context.saveDirty': '保存（有未保存修改）',
    'menu.context.cut': '剪切',
    'menu.context.copy': '复制',
    'menu.context.paste': '粘贴',
    'menu.context.selectAll': '全选',
    'menu.context.openFile': '打开文件…',
    'menu.context.openFolder': '打开文件夹…',
    'menu.context.fontDecrease': '缩小字号',
    'menu.context.fontIncrease': '放大字号',
    'menu.context.theme': '主题：{theme}',
    'menu.context.language': '语言：{language}',
    'menu.context.closeTab': '关闭当前标签页',
    'menu.context.closeWindow': '关闭窗口',
    'menu.context.about': '关于 ycnt',

    /* ---------------- welcome document (markdown) ---------------- */
    'doc.welcome': `# 欢迎使用 ycnt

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
`,
  },

  en: {
    /* ---------------- native application menu ---------------- */
    'menu.file': 'File',
    'menu.file.new': 'New',
    'menu.file.openFile': 'Open File…',
    'menu.file.openFolder': 'Open Folder…',
    'menu.file.save': 'Save',
    'menu.file.saveAs': 'Save As…',
    'menu.file.closeTab': 'Close Tab',
    'menu.file.quit': 'Quit',

    'menu.edit': 'Edit',
    'menu.edit.undo': 'Undo',
    'menu.edit.redo': 'Redo',
    'menu.edit.cut': 'Cut',
    'menu.edit.copy': 'Copy',
    'menu.edit.paste': 'Paste',
    'menu.edit.selectAll': 'Select All',
    'menu.edit.find': 'Find',

    'find.placeholder': 'Find',
    'find.noResults': 'No results',
    'find.count': '{current}/{total}',
    'find.previous': 'Previous (Shift+Enter)',
    'find.next': 'Next (Enter)',
    'find.close': 'Close (Esc)',
    'find.replacePlaceholder': 'Replace with',
    'find.replaceAll': 'Replace All',
    'find.replaced': 'Replaced {count} occurrence(s)',
    'find.replaceNone': 'Nothing to replace',

    'menu.view': 'View',
    'menu.view.toggleMode': 'Reading Mode / Edit Mode',
    'menu.view.toggleSidebar': 'Toggle Sidebar',
    'menu.view.togglePreview': 'Hide Preview (edit mode only)',
    'menu.view.toggleTheme': 'Toggle Theme',
    'menu.view.language': 'Language',
    'menu.view.reload': 'Reload',
    'menu.view.devTools': 'Developer Tools',
    'menu.view.actualSize': 'Actual Size',
    'menu.view.zoomIn': 'Zoom In',
    'menu.view.zoomOut': 'Zoom Out',
    'menu.view.fullscreen': 'Full Screen',

    'menu.help': 'Help',
    'menu.help.about': 'About ycnt',

    /* ---------------- language and theme names ---------------- */
    'language.system': 'Follow System',
    'language.zh-CN': '中文',
    'language.en': 'English',

    'theme.system': 'Follow System',
    'theme.light': 'Light',
    'theme.dark': 'Dark',

    /* ---------------- dialogs (main process) ---------------- */
    'dialog.openFile.title': 'Open File',
    'dialog.openFolder.title': 'Open Folder',
    'dialog.saveFile.title': 'Save As',
    'dialog.filter.markdown': 'Markdown',
    'dialog.filter.text': 'Text',
    'dialog.filter.code': 'Code and config',
    'dialog.filter.supported': 'All supported files',
    'dialog.filter.all': 'All files',

    /* ---------------- main-process errors ---------------- */
    'error.invalidPath': 'Invalid path',
    'error.invalidParams': 'Invalid arguments',
    'error.readDirFailed': 'Could not read the directory',
    'error.unknown': 'Unknown error',

    /* ---------------- toolbar ---------------- */
    'toolbar.sidebar': 'Toggle sidebar',
    'toolbar.sidebarTitle': 'Toggle sidebar (Ctrl+B)',
    'toolbar.openFile': 'Open File',
    'toolbar.openFileTitle': 'Open file (Ctrl+O)',
    'toolbar.openFolder': 'Open Folder',
    'toolbar.openFolderTitle': 'Open folder (Ctrl+Shift+O)',
    'toolbar.save': 'Save',
    'toolbar.saveTitle': 'Save (Ctrl+S)',
    'toolbar.theme': 'Toggle theme',
    'toolbar.themeTitle': 'Toggle theme (Ctrl+Shift+T)',

    /* ---------------- sidebar and splitter ---------------- */
    'sidebar.noFolder': 'No folder opened',
    'sidebar.empty': 'No folder is open yet.\nUse "Open Folder" above or press Ctrl+Shift+O.',
    'splitter.title': 'Drag to resize',

    /* ---------------- tabs ---------------- */
    'tab.untitled': 'Untitled',
    'tab.close': 'Close',
    'tab.unsavedTitle': '{name} (unsaved)',

    /* ---------------- status bar ---------------- */
    'status.noFile': 'No file opened',
    'status.ready': 'Ready',
    'status.unsavedFile': 'New unsaved file',
    'status.deleted': 'File deleted',
    'status.words': '{words} words · {chars} characters',
    'status.cursor': 'Ln {line}, Col {col}',
    'status.cursorSelected': ' ({count} selected)',

    /* ---------------- external change banner ---------------- */
    'banner.conflict': 'The file changed on disk, but this tab has unsaved edits.',
    'banner.reload': 'Reload',
    'banner.keepMine': 'Keep my changes',

    /* ---------------- toasts ---------------- */
    'toast.unsupportedType': 'Unsupported file type: {name}',
    'toast.unsupported': 'Unsupported file type',
    'toast.openFailed': 'Could not open: {error}',
    'toast.saved': 'Saved',
    'toast.savedEncoding': 'Saved (the GBK source was converted to UTF-8)',
    'toast.saveFailed': 'Could not save: {error}',
    'toast.deleted': 'The file was deleted on disk',
    'toast.externalReload': 'The file changed on disk and was reloaded',
    'toast.reloadFailed': 'Could not reload: {error}',
    'toast.overwritten': 'Reloaded the disk version, local edits discarded',
    'toast.keptLocal': 'Kept local edits; saving will overwrite the disk version',
    'toast.reloaded': 'Reloaded',
    'toast.copiedAll': 'Copied the whole document',
    'toast.noSelection': 'Nothing is selected',
    'toast.unsupportedLink': 'Unsupported link: {href}',
    'toast.bootFailed': 'Could not start: {error}',

    /* ---------------- modals ---------------- */
    'modal.unsavedChanges': 'Unsaved changes',
    'modal.unsavedChangesMessage': '"{name}" has unsaved changes. Close it anyway?',
    'modal.quitTitle': 'Unsaved changes',
    'modal.quitMessage': 'These tabs have unsaved changes:\n{list}',
    'modal.cancel': 'Cancel',
    'modal.discard': 'Discard',
    'modal.saveAndClose': 'Save and close',
    'modal.quitDiscard': 'Quit anyway',
    'modal.quitSave': 'Save and quit',
    'modal.ok': 'OK',
    'modal.aboutTitle': 'About ycnt',
    'modal.aboutMessage': 'Version {version}\nElectron {electron}\nChromium {chrome}\nData folder {dataDir}',

    /* ---------------- preload failure ---------------- */
    'bridge.missing':
      'The preload script is not ready: window.ycnt is missing. Run start.cmd debug to see the Electron error.',

    /* ---------------- right-click menu ---------------- */
    'menu.context.editThisFile': 'Edit this file',
    'menu.context.readingMode': 'Reading mode',
    'menu.context.reload': 'Reload',
    'menu.context.copyAll': 'Copy all',
    'menu.context.save': 'Save',
    'menu.context.saveDirty': 'Save (unsaved changes)',
    'menu.context.cut': 'Cut',
    'menu.context.copy': 'Copy',
    'menu.context.paste': 'Paste',
    'menu.context.selectAll': 'Select all',
    'menu.context.openFile': 'Open file…',
    'menu.context.openFolder': 'Open folder…',
    'menu.context.fontDecrease': 'Decrease font size',
    'menu.context.fontIncrease': 'Increase font size',
    'menu.context.theme': 'Theme: {theme}',
    'menu.context.language': 'Language: {language}',
    'menu.context.closeTab': 'Close current tab',
    'menu.context.closeWindow': 'Close window',
    'menu.context.about': 'About ycnt',

    /* ---------------- welcome document (markdown) ---------------- */
    'doc.welcome': `# Welcome to ycnt

A local Markdown previewer and editor.

## Shortcuts

- \`Ctrl+O\` opens a file, \`Ctrl+Shift+O\` opens a folder
- \`Ctrl+S\` saves, \`Ctrl+Shift+S\` saves as
- \`Ctrl+B\` toggles the sidebar, \`Ctrl+E\` toggles the preview, \`Ctrl+Shift+T\` toggles the theme
- \`Ctrl+F\` finds, \`Ctrl+W\` closes the tab

## Supported

- Headings, bold, italic, ~~strikethrough~~, quotes, rules
- Tables, task lists, syntax highlighting
- Local images (relative paths resolve automatically)

| Feature | Status |
| --- | --- |
| Live split preview | Supported |
| External change detection | Supported |
| Dark / light theme | Supported |

- [x] Open local files
- [x] Edit and save
- [ ] Math formulas (not implemented)
`,
  },
};

/**
 * Maps any input to a supported locale.
 *
 * Unknown values fall back to DEFAULT_LOCALE instead of throwing: a hand-edited
 * settings.json with a bogus language must not brick the UI.
 *
 * @param {unknown} value
 * @returns {'zh-CN'|'en'}
 */
function resolveLocale(value) {
  if (typeof value !== 'string') return DEFAULT_LOCALE;

  const normalized = value.trim().replace(/_/g, '-').toLowerCase();
  if (!normalized) return DEFAULT_LOCALE;

  for (const locale of LOCALES) {
    if (normalized === locale.toLowerCase()) return locale;
  }

  // Region-only tags such as zh-TW or en-US still pick the matching language.
  if (normalized === 'zh' || normalized.startsWith('zh-')) return 'zh-CN';
  if (normalized === 'en' || normalized.startsWith('en-')) return 'en';

  return DEFAULT_LOCALE;
}

/**
 * Language for a system locale tag, as reported by app.getLocale().
 *
 * Unlike resolveLocale() this never falls back to DEFAULT_LOCALE: a French or
 * Japanese desktop gets English, because that is the closest supported language.
 *
 * @param {unknown} systemLocale
 * @returns {'zh-CN'|'en'}
 */
function localeFromSystem(systemLocale) {
  if (typeof systemLocale !== 'string') return 'en';
  return /^zh/i.test(systemLocale.trim()) ? 'zh-CN' : 'en';
}

/**
 * Effective locale for a settings value.
 *
 * @param {unknown} setting settings.language; null or undefined means "follow system"
 * @param {unknown} [systemLocale] app.getLocale() (main) or navigator.language (renderer)
 * @returns {'zh-CN'|'en'}
 */
function resolveLanguage(setting, systemLocale) {
  if (setting === null || setting === undefined || setting === '') {
    return localeFromSystem(systemLocale);
  }
  return resolveLocale(setting);
}

/** Cycle used by the language switcher: follow system -> Chinese -> English. */
const LANGUAGE_CYCLE = [null, 'zh-CN', 'en'];

/**
 * @param {unknown} current settings.language
 * @returns {null|'zh-CN'|'en'} the next settings value in the cycle
 */
function nextLanguageSetting(current) {
  const normalized = current === null || current === undefined || current === '' ? null : resolveLocale(current);
  const index = LANGUAGE_CYCLE.indexOf(normalized);
  return LANGUAGE_CYCLE[(index + 1) % LANGUAGE_CYCLE.length];
}

/**
 * Human-readable name of a settings.language value.
 *
 * @param {unknown} language settings.language
 * @param {string} [locale] locale the name should be written in
 * @returns {string}
 */
function languageLabel(language, locale) {
  const key = language === null || language === undefined || language === '' ? 'language.system' : null;
  if (key) return t(key, locale);
  const resolved = resolveLocale(language);
  return t(`language.${resolved}`, locale);
}

/**
 * Replaces {name} placeholders. Unknown or null parameters are left untouched
 * rather than rendered as "undefined".
 */
function interpolate(template, params) {
  if (!params || typeof params !== 'object') return template;
  return template.replace(/\{(\w+)\}/g, (match, name) => {
    if (!Object.prototype.hasOwnProperty.call(params, name)) return match;
    const value = params[name];
    if (value === null || value === undefined) return match;
    return String(value);
  });
}

/**
 * Looks a key up for a locale.
 *
 * Fallback chain: requested locale -> the other locale -> the key itself. It
 * never throws, because a missing translation must degrade to something visible
 * rather than take the window down.
 *
 * @param {string} key dotted key such as 'menu.file.openFile'
 * @param {string} [locale]
 * @param {Record<string, string|number>} [params] values for {placeholders}
 * @returns {string}
 */
function t(key, locale, params) {
  const resolved = resolveLocale(locale);
  const other = resolved === 'en' ? 'zh-CN' : 'en';

  let value = MESSAGES[resolved] ? MESSAGES[resolved][key] : undefined;
  if (typeof value !== 'string') value = MESSAGES[other] ? MESSAGES[other][key] : undefined;
  if (typeof value !== 'string') value = key;

  return interpolate(value, params);
}

module.exports = {
  DEFAULT_LOCALE,
  LOCALES,
  LANGUAGE_CYCLE,
  MESSAGES,
  t,
  resolveLocale,
  localeFromSystem,
  resolveLanguage,
  nextLanguageSetting,
  languageLabel,
};
