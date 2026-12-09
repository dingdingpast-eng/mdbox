'use strict';
/**
 * Main process.
 *
 * Responsibility boundary:
 *  - Every filesystem touch lives here. The renderer never gets a Node handle;
 *    it talks through the narrow API exposed by preload.js with nodeIntegration
 *    off and contextIsolation on.
 *  - Markdown is rendered in the renderer, not here, so typing does not pay for
 *    an IPC round trip.
 */

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

/**
 * Startup tracing.
 *
 * Electron is a GUI-subsystem binary: its stderr goes straight to an attached
 * console and bypasses file redirection, so a launcher cannot capture a crash
 * that happens before the app installs its own handlers. Writing our own trace
 * from the first line is the only way to see why a launch failed.
 *
 * The location has to be decided before electron is even loaded, so it is found
 * by probing writability rather than by asking app.isPackaged: an installed
 * build lives under Program Files, where writing next to the executable fails.
 */
function pickBootLogPath() {
  const candidates = [
    path.join(__dirname, '.cache', 'boot.log'),
    process.env.APPDATA ? path.join(process.env.APPDATA, 'ycnt', 'boot.log') : null,
    path.join(os.tmpdir(), 'ycnt-boot.log'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      fs.mkdirSync(path.dirname(candidate), { recursive: true });
      fs.appendFileSync(candidate, '');
      return candidate;
    } catch {
      /* read-only location, try the next one */
    }
  }
  return null;
}

const BOOT_LOG = pickBootLogPath();

function bootLog(message) {
  if (!BOOT_LOG) return;
  try {
    fs.appendFileSync(BOOT_LOG, `[${new Date().toISOString()}] ${message}\n`);
  } catch {
    /* tracing must never break startup */
  }
}

process.on('uncaughtException', (err) => {
  bootLog(`UNCAUGHT: ${err && (err.stack || err)}`);
  try {
    process.exitCode = 1;
  } catch {
    /* ignore */
  }
});
process.on('unhandledRejection', (err) => {
  bootLog(`UNHANDLED REJECTION: ${err && (err.stack || err)}`);
});

try {
  if (BOOT_LOG) fs.writeFileSync(BOOT_LOG, '');
} catch {
  /* ignore */
}
bootLog('--- main.js start ---');
bootLog(`argv=${JSON.stringify(process.argv)}`);
bootLog(`electron version=${process.versions.electron || '(none)'}`);

const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Menu,
  protocol,
  nativeTheme,
  shell,
  clipboard,
} = require('electron');

const { readDocument, writeDocument } = require('./src/files');
const { listDirectory } = require('./src/tree');
const { loadSettings, saveSettings } = require('./src/settings');
const { t, resolveLanguage, resolveLocale, LOCALES } = require('./src/i18n');
const { resolveDataDir } = require('./src/data-dir');
const { FileWatcher } = require('./src/watcher');
const formats = require('./src/formats');
const images = require('./src/images');

bootLog('src modules loaded');

const IS_SMOKE = process.argv.includes('--smoke');
const IS_E2E = process.argv.includes('--e2e');
const IS_DEBUG = process.argv.includes('--debug');

const shotFlag = process.argv.indexOf('--screenshot');
const SCREENSHOT_PATH = shotFlag !== -1 ? process.argv[shotFlag + 1] : null;
// Optional JS to run in the renderer just before a screenshot is captured.
const evalFlag = process.argv.indexOf('--eval');
const PRE_SHOT_SCRIPT = evalFlag !== -1 ? process.argv[evalFlag + 1] : null;

// Same thing, but read from a file. Passing a non-trivial script through argv
// means fighting the shell's quoting rules on every platform; a file does not
// have that problem.
const probeFlag = process.argv.indexOf('--probe-file');
const PROBE_FILE = probeFlag !== -1 ? process.argv[probeFlag + 1] : null;

/**
 * The custom scheme has to be declared before the app is ready; Electron throws
 * otherwise. Marking it standard+secure lets fetch() and normal URL parsing work
 * and keeps the renderer's origin rules intact.
 */
protocol.registerSchemesAsPrivileged([
  {
    scheme: images.SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

function setupDataDir() {
  // The single-instance lock is keyed on the userData directory, so tests get
  // their own so that a running ycnt window cannot swallow the test instance.
  const isTest = IS_E2E || IS_SMOKE;
  const dir = resolveDataDir({
    appDir: __dirname,
    // An installed build cannot write next to the executable, so AppData is the
    // only usable location there. A dev checkout keeps its data in the project.
    defaultDir: app.getPath('userData'),
    preferAppDir: !app.isPackaged,
    envVar: isTest ? 'YCNT_TEST_USER_DATA' : 'YCNT_USER_DATA',
    subdir: isTest ? 'test-userdata' : 'userdata',
    setPath: (chosen) => app.setPath('userData', chosen),
  });
  return dir || app.getPath('userData');
}

const DATA_DIR = setupDataDir();
bootLog(`data dir=${DATA_DIR}`);

let settings = loadSettings(DATA_DIR);
bootLog(`settings loaded theme=${settings.theme}`);

/**
 * System locale, used whenever settings.language is null.
 *
 * app.getLocale() is only reliable after the ready event, so it is queried on
 * demand instead of once at startup.
 */
function systemLocale() {
  try {
    return app.getLocale() || '';
  } catch {
    return '';
  }
}

/** Effective UI locale: explicit setting first, then the system locale. */
function currentLocale() {
  return resolveLanguage(settings.language, systemLocale());
}

/** Shorthand for translating a key into the current UI locale. */
function tr(key, params) {
  return t(key, currentLocale(), params);
}

process.on('uncaughtException', (err) => {
  try {
    fs.appendFileSync(
      path.join(DATA_DIR, 'crash.log'),
      `[${new Date().toISOString()}] ${err.stack || err}\n`,
    );
  } catch {
    /* ignore */
  }
});

let win = null;
let watcher = null;
/** Path requested on the command line, opened once the window is ready. */
let pendingOpenPath = null;
/** Set once the renderer has confirmed the close, so the close event may pass. */
let allowClose = false;

/** Flags that consume the next argument, so it must not be treated as a file. */
const FLAGS_WITH_VALUE = new Set(['--screenshot', '--eval', '--probe-file']);

function fileFromArgv(argv) {
  // Skip the executable and every flag, including the value of flags that take
  // one (--screenshot out.png would otherwise be opened as a document).
  const args = argv.slice(1);
  const candidates = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith('-')) {
      if (FLAGS_WITH_VALUE.has(arg)) i += 1;
      continue;
    }
    candidates.push(arg);
  }

  for (const arg of candidates) {
    if (!arg || arg === '.' || arg === __dirname) continue;
    try {
      if (!fs.statSync(arg).isFile()) continue;
      // Only files this app can display are opened from the command line.
      if (!formats.isSupported(arg)) continue;
      return path.resolve(arg);
    } catch {
      /* not a path */
    }
  }
  return null;
}

function createWindow() {
  const bounds = settings.windowBounds || {};

  win = new BrowserWindow({
    width: bounds.width || 1280,
    height: bounds.height || 860,
    x: bounds.x,
    y: bounds.y,
    minWidth: 720,
    minHeight: 480,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1f22' : '#ffffff',
    title: 'ycnt',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    if (!IS_SMOKE && !IS_E2E) win.show();
    bootLog('window created');
  });

  win.on('close', (event) => {
    try {
      const b = win.getBounds();
      settings = { ...settings, windowBounds: b };
      saveSettings(DATA_DIR, settings);
    } catch {
      /* never block close on a settings write */
    }

    // Unsaved tabs are the renderer's business; it gets the first say.
    if (!allowClose && !IS_SMOKE && !IS_E2E && !SCREENSHOT_PATH) {
      event.preventDefault();
      win.webContents.send('app:request-close');
    }
  });

  win.on('closed', () => {
    win = null;
  });

  win.webContents.on('did-finish-load', () => {
    // The startup file is pulled by the renderer via app:startup-file, so that
    // it can open it before creating the welcome tab. Nothing is pushed here.
    if (IS_SMOKE) bootLog('renderer loaded');
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (IS_DEBUG) win.webContents.openDevTools({ mode: 'detach' });
}

function sendMenuAction(action, extra) {
  if (win && !win.isDestroyed()) {
    win.webContents.send('menu:action', extra ? { action, ...extra } : { action });
  }
}

function buildMenu() {
  const locale = currentLocale();

  const template = [
    {
      label: tr('menu.file'),
      submenu: [
        { label: tr('menu.file.new'), accelerator: 'CmdOrCtrl+N', click: () => sendMenuAction('new') },
        {
          label: tr('menu.file.openFile'),
          accelerator: 'CmdOrCtrl+O',
          click: () => sendMenuAction('open-file'),
        },
        {
          label: tr('menu.file.openFolder'),
          accelerator: 'CmdOrCtrl+Shift+O',
          click: () => sendMenuAction('open-folder'),
        },
        { type: 'separator' },
        { label: tr('menu.file.save'), accelerator: 'CmdOrCtrl+S', click: () => sendMenuAction('save') },
        {
          label: tr('menu.file.saveAs'),
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendMenuAction('save-as'),
        },
        { type: 'separator' },
        {
          label: tr('menu.file.closeTab'),
          accelerator: 'CmdOrCtrl+W',
          click: () => sendMenuAction('close-tab'),
        },
        { type: 'separator' },
        { role: 'quit', label: tr('menu.file.quit') },
      ],
    },
    {
      label: tr('menu.edit'),
      submenu: [
        // Undo/redo are routed to CodeMirror instead of the webContents roles:
        // the built-in undo stack does not know about the editor's history.
        { label: tr('menu.edit.undo'), click: () => sendMenuAction('undo') },
        { label: tr('menu.edit.redo'), click: () => sendMenuAction('redo') },
        { type: 'separator' },
        { role: 'cut', label: tr('menu.edit.cut') },
        { role: 'copy', label: tr('menu.edit.copy') },
        { role: 'paste', label: tr('menu.edit.paste') },
        { role: 'selectAll', label: tr('menu.edit.selectAll') },
        { type: 'separator' },
        { label: tr('menu.edit.find'), accelerator: 'CmdOrCtrl+F', click: () => sendMenuAction('find') },
      ],
    },
    {
      label: tr('menu.view'),
      submenu: [
        {
          label: tr('menu.view.toggleMode'),
          accelerator: 'CmdOrCtrl+E',
          click: () => sendMenuAction('toggle-mode'),
        },
        {
          label: tr('menu.view.toggleSidebar'),
          accelerator: 'CmdOrCtrl+B',
          click: () => sendMenuAction('toggle-sidebar'),
        },
        {
          label: tr('menu.view.togglePreview'),
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => sendMenuAction('toggle-preview'),
        },
        {
          label: tr('menu.view.toggleTheme'),
          accelerator: 'CmdOrCtrl+Shift+T',
          click: () => sendMenuAction('toggle-theme'),
        },
        { type: 'separator' },
        // Radio items keep the native menu and the renderer's right-click menu
        // telling the same story about which language is active.
        {
          label: tr('menu.view.language'),
          submenu: [
            {
              label: tr('language.system'),
              type: 'radio',
              checked: settings.language == null,
              click: () => sendMenuAction('set-language', { locale: null }),
            },
            {
              label: tr('language.zh-CN'),
              type: 'radio',
              checked: settings.language === 'zh-CN',
              click: () => sendMenuAction('set-language', { locale: 'zh-CN' }),
            },
            {
              label: tr('language.en'),
              type: 'radio',
              checked: settings.language === 'en',
              click: () => sendMenuAction('set-language', { locale: 'en' }),
            },
          ],
        },
        { type: 'separator' },
        { role: 'reload', label: tr('menu.view.reload') },
        { role: 'toggleDevTools', label: tr('menu.view.devTools') },
        { type: 'separator' },
        { role: 'resetZoom', label: tr('menu.view.actualSize') },
        { role: 'zoomIn', label: tr('menu.view.zoomIn') },
        { role: 'zoomOut', label: tr('menu.view.zoomOut') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: tr('menu.view.fullscreen') },
      ],
    },
    {
      label: tr('menu.help'),
      submenu: [{ label: tr('menu.help.about'), click: () => sendMenuAction('about') }],
    },
  ];

  // Rebuilding while the app is shutting down is pointless and can throw.
  try {
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
    bootLog(`menu built locale=${locale}`);
  } catch (err) {
    bootLog(`menu build failed: ${err && err.message}`);
  }
}

function registerImageProtocol() {
  protocol.handle(images.SCHEME, async (request) => {
    const parsed = new URL(request.url);
    const key = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    const absolute = images.decodeImageKey(key);
    if (!absolute) return new Response('bad request', { status: 400 });

    const mime = images.mimeFor(absolute);
    if (!mime) return new Response('unsupported media type', { status: 415 });

    try {
      const data = await fs.promises.readFile(absolute);
      return new Response(new Uint8Array(data), {
        headers: { 'content-type': mime, 'cache-control': 'no-cache' },
      });
    } catch {
      return new Response('not found', { status: 404 });
    }
  });
}

function assertPath(value) {
  if (typeof value !== 'string' || !value) {
    const err = new Error(tr('error.invalidPath'));
    err.code = 'EBADPATH';
    throw err;
  }
  return value;
}

function registerIpc() {
  watcher = new FileWatcher((event) => {
    if (win && !win.isDestroyed()) win.webContents.send('file:changed', event);
  });

  ipcMain.handle('settings:get', () => settings);

  ipcMain.handle('settings:set', (_event, patch) => {
    if (patch && typeof patch === 'object') {
      bootLog(`settings:set ${JSON.stringify(patch)}`);
      settings = { ...settings, ...patch };
      try {
        saveSettings(DATA_DIR, settings);
      } catch (err) {
        bootLog(`settings save failed: ${err && err.message}`);
      }
      // Menu labels and dialog titles are baked in at build time, so a language
      // change has to rebuild the menu or the window keeps the old language.
      if (Object.prototype.hasOwnProperty.call(patch, 'language')) buildMenu();
    }
    return settings;
  });

  ipcMain.handle('app:locale', () => ({
    locale: currentLocale(),
    system: systemLocale(),
    languages: LOCALES,
    pinned: settings.language == null ? null : resolveLocale(settings.language),
  }));

  ipcMain.handle('dialog:open-file', async () => {
    // Grouped so the common case (a document) is one click away while code and
    // config files stay reachable without hunting through "all files".
    const markdown = formats.FORMATS.filter((f) => f.kind === formats.KIND_MARKDOWN).map((f) => f.ext.slice(1));
    const text = formats.FORMATS.filter((f) => f.kind === formats.KIND_TEXT).map((f) => f.ext.slice(1));
    const code = formats.FORMATS.filter((f) => f.kind === formats.KIND_CODE).map((f) => f.ext.slice(1));

    const result = await dialog.showOpenDialog(win, {
      title: tr('dialog.openFile.title'),
      properties: ['openFile'],
      filters: [
        { name: tr('dialog.filter.markdown'), extensions: markdown },
        { name: tr('dialog.filter.text'), extensions: text },
        { name: tr('dialog.filter.code'), extensions: code },
        {
          name: tr('dialog.filter.supported'),
          extensions: formats.supportedExtensions().map((ext) => ext.slice(1)),
        },
        { name: tr('dialog.filter.all'), extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return { path: result.filePaths[0] };
  });

  ipcMain.handle('dialog:open-folder', async () => {
    const result = await dialog.showOpenDialog(win, {
      title: tr('dialog.openFolder.title'),
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths.length) return null;
    return { path: result.filePaths[0] };
  });

  ipcMain.handle('dialog:save-file', async (_event, payload) => {
    const defaultPath = payload && payload.defaultPath ? payload.defaultPath : 'untitled.md';
    const result = await dialog.showSaveDialog(win, {
      title: tr('dialog.saveFile.title'),
      defaultPath,
      filters: [{ name: tr('dialog.filter.markdown'), extensions: ['md'] }],
    });
    if (result.canceled || !result.filePath) return null;
    return { path: result.filePath };
  });

  ipcMain.handle('file:read', (_event, filePath) => {
    const doc = readDocument(assertPath(filePath));
    watcher.seed(doc.path, { mtimeMs: doc.mtimeMs, size: doc.size });
    watcher.watch(doc.path);
    return doc;
  });

  ipcMain.handle('file:write', (_event, payload) => {
    if (!payload || typeof payload !== 'object') throw new Error(tr('error.invalidParams'));
    const result = writeDocument(assertPath(payload.path), String(payload.text ?? ''), {
      encoding: payload.encoding,
      hasBom: payload.hasBom,
      newline: payload.newline,
    });
    // Our own save must not come back as an external change.
    watcher.seed(result.path, { mtimeMs: result.mtimeMs, size: result.size });
    watcher.watch(result.path);
    return result;
  });

  ipcMain.handle('file:stat', (_event, filePath) => {
    const target = assertPath(filePath);
    try {
      const stat = fs.statSync(target);
      return { exists: true, mtimeMs: stat.mtimeMs, size: stat.size, isFile: stat.isFile() };
    } catch {
      return { exists: false, mtimeMs: 0, size: 0, isFile: false };
    }
  });

  ipcMain.handle('dir:list', (_event, dirPath) => {
    try {
      return { entries: listDirectory(assertPath(dirPath)) };
    } catch (err) {
      return { entries: [], error: err && err.message ? err.message : tr('error.readDirFailed') };
    }
  });

  ipcMain.handle('path:meta', (_event, filePath) => {
    const target = assertPath(filePath);
    const format = formats.formatFor(target);
    return {
      path: target,
      dir: path.dirname(target),
      base: path.basename(target),
      sep: path.sep,
      isMarkdown: formats.isMarkdown(target),
      kind: format ? format.kind : null,
      label: format ? format.label : null,
    };
  });

  ipcMain.handle('watch:start', (_event, filePath) => {
    watcher.watch(assertPath(filePath));
    return true;
  });

  ipcMain.handle('watch:stop', (_event, filePath) => {
    watcher.unwatch(assertPath(filePath));
    return true;
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    dataDir: DATA_DIR,
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  }));

  // The renderer pulls this at boot instead of receiving a push, so it can open
  // the file before deciding whether to create a welcome tab. Reading it
  // consumes it, which keeps a reload from reopening the file twice.
  ipcMain.handle('app:startup-file', () => {
    const file = pendingOpenPath;
    pendingOpenPath = null;
    return file;
  });

  ipcMain.handle('clipboard:write', (_event, text) => {
    if (typeof text === 'string') clipboard.writeText(text);
    return true;
  });

  ipcMain.handle('clipboard:read', () => clipboard.readText());

  ipcMain.handle('shell:open-external', async (_event, url) => {
    // Only ever hand http(s) to the OS; a markdown file can contain any scheme.
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
    await shell.openExternal(url);
    return true;
  });

  ipcMain.handle('app:close-response', (_event, ok) => {
    if (ok && win && !win.isDestroyed()) {
      allowClose = true;
      win.close();
    }
    return true;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
    const target = fileFromArgv(argv);
    if (target && win && !win.isDestroyed()) win.webContents.send('app:open-path', { path: target });
  });

  app.whenReady().then(() => {
    bootLog('app ready');
    pendingOpenPath = fileFromArgv(process.argv);
    registerImageProtocol();
    registerIpc();
    buildMenu();
    createWindow();

    if (IS_SMOKE) {
      // Headless sanity check: prove the window loads, the preload bridge is
      // wired, and the markdown pipeline actually produced DOM.
      //
      // did-finish-load fires while the renderer's boot() is still awaiting its
      // IPC calls, so sampling immediately races the welcome tab into existence.
      // Poll until the UI settles instead.
      win.webContents.once('did-finish-load', async () => {
        try {
          const report = await win.webContents.executeJavaScript(`(async () => {
            const deadline = Date.now() + 8000;
            const snapshot = () => {
              const preview = document.getElementById('preview');
              return {
                bridge: Boolean(window.ycnt && window.ycnt.version),
                tabs: document.querySelectorAll('#tabbar .tab').length,
                headings: preview ? preview.querySelectorAll('h1, h2, h3').length : 0,
                tables: preview ? preview.querySelectorAll('table').length : 0,
                tasks: preview ? preview.querySelectorAll('li.task-list-item').length : 0,
                code: preview ? preview.querySelectorAll('pre code').length : 0,
                theme: document.documentElement.dataset.theme || null,
              };
            };
            let report = snapshot();
            while ((report.tabs === 0 || report.headings === 0) && Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 100));
              report = snapshot();
            }
            return report;
          })()`);
          bootLog(`smoke ${JSON.stringify(report)}`);
          const ok =
            report.bridge && report.tabs > 0 && report.headings > 0 && report.tables > 0;
          process.exitCode = ok ? 0 : 1;
          bootLog(`smoke ok=${ok}`);
        } catch (err) {
          bootLog(`smoke failed: ${err && err.message}`);
          process.exitCode = 1;
        }
        app.quit();
      });
    }

    if (IS_E2E) {
      // Drives the real preload bridge against a real temp directory. This is
      // the only test that proves the renderer -> IPC -> filesystem chain works
      // in the actual app rather than in a jsdom stand-in.
      win.webContents.once('did-finish-load', async () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ycnt-e2e-'));
        const target = path.join(tmpDir, 'sample.md');
        try {
          const report = await win.webContents.executeJavaScript(`(async () => {
            const target = ${JSON.stringify(target)};
            const dir = ${JSON.stringify(tmpDir)};
            const checks = [];
            const check = (label, ok) => checks.push({ label, ok: Boolean(ok) });

            const written = await window.ycnt.writeFile({
              path: target, text: '# 标题\\n\\n正文 **粗体**', encoding: 'utf-8', newline: 'lf',
            });
            check('writeFile 返回 utf-8', written && written.encoding === 'utf-8');

            const read = await window.ycnt.readFile(target);
            check('readFile 读回正文', read && read.text.includes('正文'));
            check('readFile 记录换行风格', read && read.newline === 'lf');

            const stat = await window.ycnt.statFile(target);
            check('statFile 文件存在', stat.exists === true && stat.size > 0);

            const missing = await window.ycnt.statFile(target + '.nope');
            check('statFile 不存在时不抛错', missing.exists === false);

            const listing = await window.ycnt.listDir(dir);
            check('listDir 找到文件', listing.entries.some((e) => e.name === 'sample.md'));

            const meta = await window.ycnt.pathMeta(target);
            check('pathMeta 解析文件名', meta.base === 'sample.md');
            check('pathMeta 解析目录', meta.dir === dir);

            const before = await window.ycnt.getSettings();
            const probe = before.theme === 'dark' ? 'light' : 'dark';
            const after = await window.ycnt.setSettings({ theme: probe });
            check('setSettings 生效', after.theme === probe);
            await window.ycnt.setSettings({ theme: before.theme });

            // Language goes through the same settings channel; the round trip
            // proves the value survives and that main can report its locale.
            const localeInfo = await window.ycnt.getLocale();
            check('getLocale 返回受支持的语言', ['zh-CN', 'en'].includes(localeInfo.locale));
            const langBefore = (await window.ycnt.getSettings()).language;
            const langAfter = (await window.ycnt.setSettings({ language: 'en' })).language;
            check('语言设置可以持久化', langAfter === 'en');
            const restored = (await window.ycnt.setSettings({ language: langBefore }));
            check('语言设置可以还原', restored.language === langBefore);

            const startup = await window.ycnt.getStartupFile();
            check('e2e 模式没有启动文件', startup === null);

            await window.ycnt.writeClipboard('ycnt 剪贴板');
            const clip = await window.ycnt.readClipboard();
            check('剪贴板写入后能读回', clip === 'ycnt 剪贴板');

            const mode = document.getElementById('app').dataset.mode;
            check('无文件启动时是编辑模式', mode === 'edit');

            return { checks };
          })()`);

          // A crash mid-write would leave .tmp droppings behind; assert none.
          const leftovers = fs.readdirSync(tmpDir).filter((name) => name.endsWith('.tmp'));
          report.checks.push({ label: '没有残留 .tmp 文件', ok: leftovers.length === 0 });

          const failed = report.checks.filter((item) => !item.ok);
          bootLog(`e2e ${JSON.stringify(report.checks)}`);
          process.exitCode = failed.length === 0 ? 0 : 1;
        } catch (err) {
          bootLog(`e2e failed: ${err && (err.stack || err.message)}`);
          process.exitCode = 1;
        } finally {
          try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
          } catch {
            /* best effort */
          }
        }
        app.quit();
      });
    }

    if (SCREENSHOT_PATH) {
      // Used to eyeball the UI without a human at the keyboard.
      win.webContents.once('did-finish-load', () => {
        setTimeout(async () => {
          try {
            if (PRE_SHOT_SCRIPT) {
              const probe = await win.webContents.executeJavaScript(PRE_SHOT_SCRIPT);
              bootLog(`eval -> ${JSON.stringify(probe)}`);
              await new Promise((resolve) => setTimeout(resolve, 350));
            }
            if (PROBE_FILE) {
              const source = fs.readFileSync(PROBE_FILE, 'utf8');
              const probe = await win.webContents.executeJavaScript(source);
              bootLog(`probe -> ${JSON.stringify(probe)}`);
              await new Promise((resolve) => setTimeout(resolve, 350));
            }
            const image = await win.webContents.capturePage();
            fs.writeFileSync(SCREENSHOT_PATH, image.toPNG());
            bootLog(`screenshot -> ${SCREENSHOT_PATH}`);
          } catch (err) {
            bootLog(`screenshot failed: ${err && err.message}`);
            process.exitCode = 1;
          }
          app.quit();
        }, 1200);
      });
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (watcher) watcher.dispose();
    if (process.platform !== 'darwin') app.quit();
  });
}
