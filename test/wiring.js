'use strict';

/**
 * Static contract test across main.js, preload.js and renderer/app.js.
 *
 * Nothing is launched: the three files are read as text and cross-checked. The
 * bug this exists to catch is renaming a channel in one place only, which shows
 * up as a silently dead button rather than a crash.
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

const mainSrc = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const preloadSrc = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(root, 'renderer', 'app.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(root, 'renderer', 'index.html'), 'utf8');

let failures = 0;

function check(label, condition) {
  if (condition) {
    console.log(`✓ ${label}`);
  } else {
    console.log(`✗ ${label}`);
    failures += 1;
  }
}

/** Collects capture group 1 of every match of a global regex. */
function collect(text, regex) {
  const found = [];
  let match;
  while ((match = regex.exec(text)) !== null) found.push(match[1]);
  return found;
}

function unique(values) {
  return Array.from(new Set(values));
}

function formatList(values) {
  return values.length ? values.join(', ') : '(none)';
}

/* ------------------------------------------------------------------ */
/* 1. main -> preload: invoke channels                                 */
/* ------------------------------------------------------------------ */

const mainHandled = unique(collect(mainSrc, /ipcMain\.handle\(\s*'([^']+)'/g));
const preloadInvoked = unique(collect(preloadSrc, /ipcRenderer\.invoke\(\s*'([^']+)'/g));

check('main.js 注册了 IPC 通道', mainHandled.length > 0);
check('preload.js 调用了 IPC 通道', preloadInvoked.length > 0);

// Guards against a regex that silently stops matching after a formatting change.
check(`main.js 提取到至少 15 个通道（实际 ${mainHandled.length} 个）`, mainHandled.length >= 15);
check(`preload.js 提取到至少 15 个通道（实际 ${preloadInvoked.length} 个）`, preloadInvoked.length >= 15);

const missingInMain = preloadInvoked.filter((channel) => !mainHandled.includes(channel));
check(
  `preload 调用的通道在 main 中都有处理（缺失：${formatList(missingInMain)}）`,
  missingInMain.length === 0,
);

// Self-check: the comparison above must actually catch a renamed channel.
const syntheticMain = "ipcMain.handle('a:one', () => {});";
const syntheticPreload = "ipcRenderer.invoke('a:two');";
const syntheticMissing = collect(syntheticPreload, /ipcRenderer\.invoke\(\s*'([^']+)'/g).filter(
  (channel) => !collect(syntheticMain, /ipcMain\.handle\(\s*'([^']+)'/g).includes(channel),
);
check(
  '自检：main 中改名的通道会被报为缺失',
  syntheticMissing.length === 1 && syntheticMissing[0] === 'a:two',
);

/* ------------------------------------------------------------------ */
/* 2. main -> renderer: push channels and their preload subscriptions  */
/* ------------------------------------------------------------------ */

const mainSent = unique(collect(mainSrc, /webContents\.send\(\s*'([^']+)'/g));

// preload routes every subscription through its own subscribe() helper, so the
// literal channel appears as subscribe('<channel>'). ipcRenderer.on() is also
// scanned in case that indirection is ever removed.
const preloadOn = unique([
  ...collect(preloadSrc, /ipcRenderer\.on\(\s*'([^']+)'/g),
  ...collect(preloadSrc, /subscribe\(\s*'([^']+)'/g),
]);

check('main.js 有向渲染进程推送的通道', mainSent.length > 0);
check('preload.js 有订阅通道', preloadOn.length > 0);
check(`main 推送通道数为 4（实际 ${mainSent.length} 个）`, mainSent.length === 4);

const missingSubscription = mainSent.filter((channel) => !preloadOn.includes(channel));
check(
  `main 推送的通道在 preload 中都有订阅（缺失：${formatList(missingSubscription)}）`,
  missingSubscription.length === 0,
);

// The subscription has to reach ipcRenderer.on, otherwise nothing is listened to.
check('preload 的 subscribe 最终调用 ipcRenderer.on', /ipcRenderer\.on\(\s*channel/.test(preloadSrc));

// Each channel must be exposed as an onXxx method: "onFileChanged: (cb) =>
// subscribe('file:changed', cb)". The method name is read from the source rather
// than derived, because the mapping is not purely mechanical (app:open-path is
// exposed as onOpenPath, not onAppOpenPath).
const subscriptions = [];
const subscribeRegex = /(on[A-Za-z0-9]+)\s*:\s*\([^)]*\)\s*=>\s*subscribe\(\s*'([^']+)'/g;
let subscribeMatch;
while ((subscribeMatch = subscribeRegex.exec(preloadSrc)) !== null) {
  subscriptions.push({ method: subscribeMatch[1], channel: subscribeMatch[2] });
}

check('preload 暴露了 onXxx 订阅方法', subscriptions.length > 0);

const subscribedChannels = subscriptions.map((entry) => entry.channel);
const unexposed = mainSent.filter((channel) => !subscribedChannels.includes(channel));
check(
  `main 推送的通道都有对应的 onXxx 方法（缺失：${formatList(unexposed)}）`,
  unexposed.length === 0,
);

for (const entry of subscriptions) {
  check(`${entry.channel} 暴露为 ${entry.method}`, entry.method.startsWith('on'));
}

// Subscriptions that nobody ever sends are dead wiring too.
const orphanSubscriptions = subscribedChannels.filter((channel) => !mainSent.includes(channel));
check(
  `preload 订阅的通道都在 main 中发送（多余：${formatList(orphanSubscriptions)}）`,
  orphanSubscriptions.length === 0,
);

/* ------------------------------------------------------------------ */
/* 3. The exposed bridge surface                                       */
/* ------------------------------------------------------------------ */

/**
 * Reads the top-level keys of the object literal passed to
 * contextBridge.exposeInMainWorld. Nested object literals are skipped by
 * tracking brace depth.
 */
function extractBridgeKeys(source) {
  const marker = source.indexOf('exposeInMainWorld(');
  if (marker === -1) return [];

  const open = source.indexOf('{', marker);
  if (open === -1) return [];

  const keys = [];
  let depth = 0;
  let expectKey = false;

  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];

    if (ch === '/' && source[i + 1] === '/') {
      const newline = source.indexOf('\n', i);
      i = newline === -1 ? source.length : newline;
      continue;
    }

    if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 1;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === '\\') i += 1;
        i += 1;
      }
      continue;
    }

    if (ch === '{') {
      depth += 1;
      expectKey = depth === 1;
      continue;
    }

    if (ch === '}') {
      depth -= 1;
      if (depth === 0) break;
      continue;
    }

    if (ch === ',' && depth === 1) {
      expectKey = true;
      continue;
    }

    if (depth === 1 && expectKey && /[A-Za-z_$]/.test(ch)) {
      let end = i;
      while (end < source.length && /[A-Za-z0-9_$]/.test(source[end])) end += 1;

      let next = end;
      while (next < source.length && /\s/.test(source[next])) next += 1;

      if (source[next] === ':') {
        keys.push(source.slice(i, end));
        expectKey = false;
      }

      i = end - 1;
      continue;
    }
  }

  return keys;
}

const bridgeKeys = extractBridgeKeys(preloadSrc);

// Self-check: only top-level keys are picked up, nested object literals are not.
const syntheticBridge =
  "contextBridge.exposeInMainWorld('x', { a: 1, b: () => invoke('c'), nested: { d: 1 } });";
check(
  '自检：只提取桥接对象的第一层键',
  JSON.stringify(extractBridgeKeys(syntheticBridge)) === JSON.stringify(['a', 'b', 'nested']),
);

const EXPECTED_BRIDGE_KEYS = [
  'version',
  'getSettings',
  'setSettings',
  'getLocale',
  'openFileDialog',
  'openFolderDialog',
  'saveFileDialog',
  'readFile',
  'writeFile',
  'statFile',
  'listDir',
  'pathMeta',
  'watchStart',
  'watchStop',
  'appInfo',
  'getStartupFile',
  'openExternal',
  'writeClipboard',
  'readClipboard',
  'onFileChanged',
  'onMenuAction',
  'onOpenPath',
  'onRequestClose',
  'respondClose',
  'onFilesDropped',
];

const missingKeys = EXPECTED_BRIDGE_KEYS.filter((key) => !bridgeKeys.includes(key));
const extraKeys = bridgeKeys.filter((key) => !EXPECTED_BRIDGE_KEYS.includes(key));

check(`桥接对象暴露了 ${EXPECTED_BRIDGE_KEYS.length} 个键`, bridgeKeys.length === EXPECTED_BRIDGE_KEYS.length);
check(`桥接对象没有缺少键（缺少：${formatList(missingKeys)}）`, missingKeys.length === 0);
check(`桥接对象没有多余键（多余：${formatList(extraKeys)}）`, extraKeys.length === 0);

/* ------------------------------------------------------------------ */
/* 4. renderer/app.js only calls exposed api members                   */
/* ------------------------------------------------------------------ */

const apiCalls = unique(collect(appSrc, /api\.([a-zA-Z]+)/g));
const unknownApiCalls = apiCalls.filter((name) => !bridgeKeys.includes(name));

check('app.js 通过 api.* 调用桥接方法', apiCalls.length > 0);
check(
  `app.js 调用的 api 成员都已暴露（未知：${formatList(unknownApiCalls)}）`,
  unknownApiCalls.length === 0,
);

/* ------------------------------------------------------------------ */
/* 5. index.html assets and element ids                                */
/* ------------------------------------------------------------------ */

check('index.html 引用了 dist/app.bundle.js', htmlSrc.includes('dist/app.bundle.js'));
check('index.html 引用了 style.css', htmlSrc.includes('style.css'));

const htmlIds = new Set(collect(htmlSrc, /\bid="([^"]+)"/g));
const lookedUpIds = unique(collect(appSrc, /getElementById\(\s*'([^']+)'/g));
const missingIds = lookedUpIds.filter((id) => !htmlIds.has(id));

check('index.html 里有元素 id', htmlIds.size > 0);
check('app.js 通过 id 查找元素', lookedUpIds.length > 0);
check(
  `app.js 查找的元素 id 都存在于 index.html（缺失：${formatList(missingIds)}）`,
  missingIds.length === 0,
);

/* ------------------------------------------------------------------ */
/* 6. Every i18n key used by the app exists in the dictionary          */
/* ------------------------------------------------------------------ */

const { MESSAGES, DEFAULT_LOCALE, LOCALES } = require(path.join(root, 'src', 'i18n.js'));
const menuModelSrc = fs.readFileSync(path.join(root, 'renderer', 'lib', 'menu-model.js'), 'utf8');

const dictionaryKeys = new Set(Object.keys(MESSAGES[DEFAULT_LOCALE] || {}));

// Static markup: data-i18n, data-i18n-title and data-i18n-aria-label.
const htmlKeys = unique(collect(htmlSrc, /data-i18n(?:-title|-aria-label)?="([^"]+)"/g));
// Runtime lookups: tr('key') in main.js and renderer/app.js, t('key') in menu-model.js.
const callKeys = unique([
  ...collect(mainSrc, /\btr\(\s*'([^']+)'/g),
  ...collect(appSrc, /\btr\(\s*'([^']+)'/g),
  ...collect(menuModelSrc, /\bt\(\s*'([^']+)'/g),
]);

check('index.html 使用了 data-i18n 标记', htmlKeys.length > 0);
check('代码里有 t()/tr() 调用', callKeys.length > 0);

const missingHtmlKeys = htmlKeys.filter((key) => !dictionaryKeys.has(key));
const missingCallKeys = callKeys.filter((key) => !dictionaryKeys.has(key));

check(
  `index.html 的 data-i18n 键都在字典里（缺失：${formatList(missingHtmlKeys)}）`,
  missingHtmlKeys.length === 0,
);
check(
  `main/app/menu-model 的翻译键都在字典里（缺失：${formatList(missingCallKeys)}）`,
  missingCallKeys.length === 0,
);

// Self-check: a key that does not exist must be reported, not silently skipped.
const syntheticKeys = collect("tr('menu.file.openFile'); tr('no.such.key')", /\btr\(\s*'([^']+)'/g);
const syntheticMissingKey = syntheticKeys.filter((key) => !dictionaryKeys.has(key));
check(
  '自检：不存在的翻译键会被报出',
  syntheticMissingKey.length === 1 && syntheticMissingKey[0] === 'no.such.key',
);

check(`字典覆盖 ${LOCALES.length} 种语言`, LOCALES.every((locale) => Boolean(MESSAGES[locale])));

/* ------------------------------------------------------------------ */
/* 7. Informational: handlers with no caller                          */
/* ------------------------------------------------------------------ */

const uncalledHandlers = mainHandled.filter((channel) => !preloadInvoked.includes(channel));
if (uncalledHandlers.length) {
  console.log(
    `⚠ main 注册但 preload 未调用的通道：${uncalledHandlers.join(', ')}（死代码，不影响功能）`,
  );
}

if (failures === 0) {
  console.log('接线全部对得上 ✅');
  process.exit(0);
}

console.log(`接线检查失败：${failures} 项未通过 ❌`);
process.exit(1);
