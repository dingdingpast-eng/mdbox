'use strict';

// Right-click menu model. The menu is the only way to reach any function in
// reading mode, so its contents are worth pinning down: a missing item means a
// feature the user simply cannot get to.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const outfile = path.join(os.tmpdir(), `mdbox-menu-test-${process.pid}.cjs`);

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

  /* ---------------------------------------------------------------- */
  /* 1. Reading mode                                                  */
  /* ---------------------------------------------------------------- */

  const preview = buildContextMenu({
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
  check('阅读模式提供关闭窗口', has(preview, 'close-window'));
  check('阅读模式提供关于', has(preview, 'about'));

  // Without a file on disk there is nothing to reload.
  const previewUntitled = buildContextMenu({ mode: 'preview', hasFile: false });
  check('无文件时不提供「重新载入」', !has(previewUntitled, 'reload'));

  /* ---------------------------------------------------------------- */
  /* 2. Edit mode                                                     */
  /* ---------------------------------------------------------------- */

  const edit = buildContextMenu({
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

  const editSingle = buildContextMenu({ mode: 'edit', hasFile: true, tabCount: 1 });
  check('单标签时不提供关闭标签页', !has(editSingle, 'close-tab'));

  const editDirty = buildContextMenu({ mode: 'edit', hasFile: true, dirty: true });
  const saveItem = editDirty.find((item) => item.id === 'save');
  check('有未保存修改时保存项会提示', Boolean(saveItem) && saveItem.label.includes('未保存'));

  const editUntitled = buildContextMenu({ mode: 'edit', hasFile: false });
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

  check('字号下界时「缩小」被禁用', buildContextMenu({ fontSize: FONT_MIN }).find((i) => i.id === 'font-dec').disabled === true);
  check('字号上界时「放大」被禁用', buildContextMenu({ fontSize: FONT_MAX }).find((i) => i.id === 'font-inc').disabled === true);
  check('中间字号时两端都可用', buildContextMenu({ fontSize: 16 }).filter((i) => i.id === 'font-inc' || i.id === 'font-dec').every((i) => !i.disabled));

  check('clampFontSize 夹住下界', clampFontSize(1) === FONT_MIN);
  check('clampFontSize 夹住上界', clampFontSize(999) === FONT_MAX);
  check('clampFontSize 处理非数字', clampFontSize('abc') === FONT_DEFAULT);
  check('clampFontSize 取整', clampFontSize(15.7) === 16);

  /* ---------------------------------------------------------------- */
  /* 5. Theme label                                                   */
  /* ---------------------------------------------------------------- */

  check('主题标签：跟随系统', themeLabel('system') === '跟随系统');
  check('主题标签：浅色', themeLabel('light') === '浅色');
  check('主题标签：深色', themeLabel('dark') === '深色');
  check('未知主题回退到跟随系统', themeLabel('nonsense') === '跟随系统');

  const themed = buildContextMenu({ theme: 'dark' }).find((item) => item.id === 'theme-cycle');
  check('主题菜单项带上当前主题名', themed.label.includes('深色'));

  /* ---------------------------------------------------------------- */
  /* 6. Shortcut hints                                                */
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
