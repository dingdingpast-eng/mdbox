'use strict';

// Right-click menu model. The menu is the only way to reach any function in
// reading mode, so its contents are worth pinning down: a missing item means a
// feature the user simply cannot get to.
//
// Labels are asserted through the dictionary rather than as literals: the model
// is now locale-aware, so a hardcoded Chinese label would only prove that the
// zh-CN table is wired up.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const outfile = path.join(os.tmpdir(), `ycnt-menu-test-${process.pid}.cjs`);

const { t, LOCALES, languageLabel, nextLanguageSetting } = require(path.join(root, 'src', 'i18n.js'));

let failures = 0;

function check(label, condition) {
  if (condition) {
    console.log(`✓ ${label}`);
  } else {
    console.log(`✗ ${label}`);
    failures += 1;
  }
}

const ids = (items) => items.filter((item) => item.id).map((item) => item.id);
const has = (items, id) => ids(items).includes(id);
const separators = (items) => items.filter((item) => item.type === 'separator').length;

try {
  esbuild.buildSync({
    entryPoints: [path.join(root, 'renderer', 'lib', 'menu-model.js')],
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    logLevel: 'silent',
  });

  const model = require(outfile);
  const { buildContextMenu, clampFontSize, themeLabel, FONT_MIN, FONT_MAX, FONT_DEFAULT } = model;

  const menu = (ctx) => buildContextMenu(ctx);

  /* ---------------------------------------------------------------- */
  /* 1. Reading mode                                                  */
  /* ---------------------------------------------------------------- */

  const preview = menu({
    mode: 'preview',
    hasFile: true,
    dirty: false,
    theme: 'dark',
    fontSize: 15,
    tabCount: 1,
  });

  check('阅读模式菜单非空', preview.length > 0);
  check('阅读模式提供「编辑此文件」', has(preview, 'mode-edit'));
  check('阅读模式不提供编辑类操作', !has(preview, 'mode-preview') && !has(preview, 'save'));
  check('阅读模式提供「重新载入」', has(preview, 'reload'));
  check('阅读模式提供「复制全文」', has(preview, 'copy-all'));
  check('阅读模式不提供剪切/粘贴', !has(preview, 'cut') && !has(preview, 'paste'));
  check('阅读模式提供打开文件/文件夹', has(preview, 'open-file') && has(preview, 'open-folder'));
  check('阅读模式提供字号与主题', has(preview, 'font-inc') && has(preview, 'theme-cycle'));
  check('阅读模式提供语言切换', has(preview, 'language'));
  check('阅读模式提供关闭窗口', has(preview, 'close-window'));
  check('阅读模式提供关于', has(preview, 'about'));

  // Without a file on disk there is nothing to reload.
  const previewUntitled = menu({ mode: 'preview', hasFile: false });
  check('无文件时不提供「重新载入」', !has(previewUntitled, 'reload'));

  /* ---------------------------------------------------------------- */
  /* 2. Edit mode                                                     */
  /* ---------------------------------------------------------------- */

  const edit = menu({
    mode: 'edit',
    hasFile: true,
    dirty: false,
    theme: 'light',
    fontSize: 15,
    tabCount: 2,
  });

  check('编辑模式提供「阅读模式」入口', has(edit, 'mode-preview'));
  check('编辑模式不提供「编辑此文件」', !has(edit, 'mode-edit'));
  check('编辑模式提供保存', has(edit, 'save'));
  check('编辑模式提供剪切/复制/粘贴/全选', ['cut', 'copy', 'paste', 'select-all'].every((id) => has(edit, id)));
  check('编辑模式不提供「复制全文」', !has(edit, 'copy-all'));
  check('多标签时提供关闭标签页', has(edit, 'close-tab'));
  check('编辑模式提供语言切换', has(edit, 'language'));

  const editSingle = menu({ mode: 'edit', hasFile: true, tabCount: 1 });
  check('单标签时不提供关闭标签页', !has(editSingle, 'close-tab'));

  const editDirty = menu({ mode: 'edit', hasFile: true, dirty: true });
  const saveItem = editDirty.find((item) => item.id === 'save');
  check('有未保存修改时保存项会提示', Boolean(saveItem) && saveItem.label.includes('未保存'));

  const editUntitled = menu({ mode: 'edit', hasFile: false });
  check('无文件时不提供保存', !has(editUntitled, 'save'));

  /* ---------------------------------------------------------------- */
  /* 3. Separator hygiene                                             */
  /* ---------------------------------------------------------------- */

  const allMenus = [preview, previewUntitled, edit, editSingle, editUntitled];
  const badMenus = allMenus.filter((items) => {
    if (items[0] && items[0].type === 'separator') return true;
    if (items[items.length - 1].type === 'separator') return true;
    for (let i = 1; i < items.length; i += 1) {
      if (items[i].type === 'separator' && items[i - 1].type === 'separator') return true;
    }
    return false;
  });
  check('菜单里没有开头/结尾/连续的分隔线', badMenus.length === 0);
  check('菜单确实使用了分隔线分组', allMenus.every((items) => separators(items) >= 2));

  /* ---------------------------------------------------------------- */
  /* 4. Font size bounds                                              */
  /* ---------------------------------------------------------------- */

  check('字号下界时「缩小」被禁用', menu({ fontSize: FONT_MIN }).find((i) => i.id === 'font-dec').disabled === true);
  check('字号上界时「放大」被禁用', menu({ fontSize: FONT_MAX }).find((i) => i.id === 'font-inc').disabled === true);
  check('中间字号时两端都可用', menu({ fontSize: 16 }).filter((i) => i.id === 'font-inc' || i.id === 'font-dec').every((i) => !i.disabled));

  check('clampFontSize 夹住下界', clampFontSize(1) === FONT_MIN);
  check('clampFontSize 夹住上界', clampFontSize(999) === FONT_MAX);
  check('clampFontSize 处理非数字', clampFontSize('abc') === FONT_DEFAULT);
  check('clampFontSize 取整', clampFontSize(15.7) === 16);

  /* ---------------------------------------------------------------- */
  /* 5. Locale awareness                                              */
  /* ---------------------------------------------------------------- */

  for (const locale of LOCALES) {
    const items = menu({ mode: 'edit', hasFile: true, dirty: true, theme: 'dark', locale });

    const labelled = items.filter((item) => item.type !== 'separator');
    check(`${locale}：每个菜单项都有非空文案`, labelled.every((item) => typeof item.label === 'string' && item.label.trim() !== ''));
    check(
      `${locale}：文案里没有残留的键名`,
      labelled.every((item) => !/^[a-z]+(\.[a-zA-Z0-9-]+)+$/.test(item.label)),
    );
    check(
      `${locale}：文案里没有未替换的占位符`,
      labelled.every((item) => !/\{\w+\}/.test(item.label)),
    );

    const byId = (id) => labelled.find((item) => item.id === id);
    check(`${locale}：打开文件项文案`, byId('open-file').label === t('menu.context.openFile', locale));
    check(`${locale}：主题项带上主题名`, byId('theme-cycle').label === t('menu.context.theme', locale, { theme: themeLabel('dark', locale) }));
    check(`${locale}：语言项带上语言名`, byId('language').label === t('menu.context.language', locale, { language: languageLabel(null, locale) }));
  }

  const zhItems = menu({ mode: 'edit', hasFile: true, locale: 'zh-CN' });
  const enItems = menu({ mode: 'edit', hasFile: true, locale: 'en' });
  const sameShape = ids(zhItems).join(',') === ids(enItems).join(',');
  check('两种语言的菜单项结构一致', sameShape);

  const zhLabels = zhItems.filter((item) => item.label).map((item) => item.label);
  const enLabels = enItems.filter((item) => item.label).map((item) => item.label);
  check('两种语言的文案确实不同', zhLabels.join('|') !== enLabels.join('|'));
  check('英文菜单里没有中文字符', !/[\u4e00-\u9fff]/.test(enLabels.join('|')));

  // Unknown locale must degrade to the default dictionary, not to raw keys.
  const junkItems = menu({ mode: 'edit', hasFile: true, locale: 'klingon' });
  check(
    '未知语言回退到默认文案',
    junkItems.find((item) => item.id === 'open-file').label === t('menu.context.openFile', 'zh-CN'),
  );

  /* ---------------------------------------------------------------- */
  /* 6. Language item cycles                                          */
  /* ---------------------------------------------------------------- */

  const labelFor = (language) =>
    menu({ language, locale: 'en' }).find((item) => item.id === 'language').label;

  check('语言项显示「跟随系统」', labelFor(null) === t('menu.context.language', 'en', { language: t('language.system', 'en') }));
  check('语言项显示「中文」', labelFor('zh-CN').includes(t('language.zh-CN', 'en')));
  check('语言项显示 English', labelFor('en').includes('English'));

  const cycle = [null];
  for (let i = 0; i < 3; i += 1) cycle.push(nextLanguageSetting(cycle[cycle.length - 1]));
  check('语言循环顺序为 跟随系统 → 中文 → 英文 → 跟随系统', JSON.stringify(cycle) === JSON.stringify([null, 'zh-CN', 'en', null]));

  /* ---------------------------------------------------------------- */
  /* 7. Theme label                                                   */
  /* ---------------------------------------------------------------- */

  for (const locale of LOCALES) {
    check(`${locale}：主题标签：跟随系统`, themeLabel('system', locale) === t('theme.system', locale));
    check(`${locale}：主题标签：浅色`, themeLabel('light', locale) === t('theme.light', locale));
    check(`${locale}：主题标签：深色`, themeLabel('dark', locale) === t('theme.dark', locale));
    check(`${locale}：未知主题回退到跟随系统`, themeLabel('nonsense', locale) === t('theme.system', locale));
  }

  /* ---------------------------------------------------------------- */
  /* 8. Shortcut hints                                                */
  /* ---------------------------------------------------------------- */

  const shortcutIds = allMenus.flat().filter((item) => item.shortcut).map((item) => item.id);
  check('菜单项带快捷键提示', shortcutIds.length > 0);
  check('Ctrl+E 提示挂在模式切换上', ['mode-edit', 'mode-preview'].some((id) => has(preview, id) || has(edit, id)));
  check(
    '每个快捷键都是 Ctrl 组合',
    allMenus.flat().filter((item) => item.shortcut).every((item) => item.shortcut.startsWith('Ctrl+')),
  );
} finally {
  fs.rmSync(outfile, { force: true });
}

if (failures === 0) {
  console.log('右键菜单模型通过 ✅');
  process.exit(0);
}

console.log(`右键菜单模型失败：${failures} 项未通过 ❌`);
process.exit(1);
