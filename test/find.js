'use strict';

// Find bar: the match counting and DOM range finding that both backends rely on.
//
// The bar itself is exercised end-to-end by the screenshot harness; what is
// pinned here is the logic that decides *what* matches, because getting it
// subtly wrong (off-by-one, case sensitivity, matches spanning elements) is
// invisible until a user searches for something and sees the wrong count.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const outfile = path.join(os.tmpdir(), `ycnt-find-test-${process.pid}.cjs`);

let failures = 0;

function check(label, condition) {
  if (condition) {
    console.log(`✓ ${label}`);
  } else {
    console.log(`✗ ${label}`);
    failures += 1;
  }
}

try {
  esbuild.buildSync({
    entryPoints: [path.join(root, 'renderer', 'lib', 'find.js')],
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    logLevel: 'silent',
  });

  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  global.Node = dom.window.Node;
  global.NodeFilter = dom.window.NodeFilter;
  global.document = dom.window.document;

  const { countInText, findRanges, findPositions, createFinder } = require(outfile);

  /* ---------------------------------------------------------------- */
  /* 0. findPositions (shared by editor decorations and replace-all)  */
  /* ---------------------------------------------------------------- */

  const positions = findPositions('alpha beta alpha', 'alpha');
  check('findPositions 找到 2 处', positions.length === 2);
  check('findPositions 位置正确', positions[0].from === 0 && positions[1].from === 11);
  check('findPositions 长度等于查询长度', positions[0].to - positions[0].from === 5);
  check('findPositions 大小写不敏感', findPositions('ALPHA alpha', 'alpha').length === 2);
  check('findPositions 尊重 limit', findPositions('aaaa', 'aa', 1).length === 1);
  check('findPositions 空查询返回空', findPositions('abc', '').length === 0);
  check('findPositions 空文本返回空', findPositions('', 'a').length === 0);

  /* ---------------------------------------------------------------- */
  /* 1. countInText                                                   */
  /* ---------------------------------------------------------------- */

  check('countInText 找到全部出现', countInText('aXbXcX', 'X') === 3);
  check('countInText 大小写不敏感', countInText('Ctrl+O and ctrl+S', 'ctrl') === 2);
  check('countInText 无匹配返回 0', countInText('abc', 'zzz') === 0);
  check('countInText 空查询返回 0', countInText('abc', '') === 0);
  check('countInText 非字符串文本返回 0', countInText(null, 'a') === 0);
  check('countInText 不重复计数重叠', countInText('aaa', 'aa') === 1);
  check('countInText 多行文本', countInText('one\ntwo\none', 'one') === 2);
  check('countInText 支持中文', countInText('查找功能，查找两次', '查找') === 2);

  /* ---------------------------------------------------------------- */
  /* 2. findRanges over a DOM tree                                    */
  /* ---------------------------------------------------------------- */

  const host = dom.window.document.createElement('div');
  host.innerHTML =
    '<p>Ctrl+O opens</p><p>another <strong>Ctrl</strong> here</p><pre><code>Ctrl in code</code></pre>';
  dom.window.document.body.appendChild(host);

  const ranges = findRanges(host, 'Ctrl');
  check('findRanges 找到 3 处', ranges.length === 3);
  check('findRanges 返回 Range 对象', ranges.every((r) => typeof r.toString === 'function'));
  check('findRanges 每处内容正确', ranges.every((r) => r.toString().toLowerCase() === 'ctrl'));
  check('findRanges 跨元素不误合并', ranges.every((r) => r.startContainer === r.endContainer));

  check('findRanges 空查询返回空', findRanges(host, '').length === 0);
  check('findRanges 无匹配返回空', findRanges(host, 'zzz').length === 0);
  check('findRanges 空根节点返回空', findRanges(null, 'Ctrl').length === 0);

  const upper = findRanges(host, 'CTRL');
  check('findRanges 大小写不敏感', upper.length === 3);

  const chinese = dom.window.document.createElement('div');
  chinese.innerHTML = '<p>这是查找功能的测试，查找两处</p>';
  check('findRanges 支持中文', findRanges(chinese, '查找').length === 2);

  // Adjacent matches must not overlap.
  const adjacent = dom.window.document.createElement('div');
  adjacent.innerHTML = '<p>aaaa</p>';
  const adj = findRanges(adjacent, 'aa');
  check('findRanges 相邻匹配不重叠', adj.length === 2);
  check('findRanges 相邻匹配位置正确', adj[0].startOffset === 0 && adj[1].startOffset === 2);

  // Script/style content is not user-visible text.
  const withScript = dom.window.document.createElement('div');
  withScript.innerHTML = '<style>.Ctrl{}</style><p>Ctrl</p>';
  check('findRanges 跳过 style 内容', findRanges(withScript, 'Ctrl').length === 1);

  /* ---------------------------------------------------------------- */
  /* 3. createFinder state machine                                    */
  /* ---------------------------------------------------------------- */

  const reported = [];
  const finder = createFinder({ onCount: (current, total) => reported.push([current, total]) });

  finder.setContext({ backend: 'preview', previewRoot: host });
  const first = finder.setQuery('Ctrl');
  check('setQuery 返回总数', first.total === 3);
  check('setQuery 从第 1 个开始', first.index === 0);

  const next = finder.next();
  check('next 前进', next.index === 1);
  const wrapped = finder.next();
  check('next 到末尾回绕到第一个', wrapped.index === 2);
  finder.next();
  check('next 回绕到 0', reported[reported.length - 1][0] === 1);

  const prev = finder.previous();
  check('previous 从 0 回绕到末尾', prev.index === 2);

  finder.clear();
  check('clear 后计数归零', reported[reported.length - 1][0] === 0);

  const none = finder.setQuery('zzz');
  check('无匹配时 index 为 0', none.index === 0 && none.total === 0);
  check('无匹配时 next 不抛错', finder.next().total === 0);
  check('无匹配时 previous 不抛错', finder.previous().total === 0);

  // Editor backend counts in the document string instead of the DOM.
  const dispatches = [];
  const fakeView = {
    state: { doc: { toString: () => 'alpha beta alpha gamma alpha' } },
    dispatch: (spec) => dispatches.push(spec),
  };
  finder.setContext({ backend: 'editor', view: fakeView });
  const editorResult = finder.setQuery('alpha');
  check('编辑器后端按文档字符串计数', editorResult.total === 3);
  check('编辑器后端从 1 开始', editorResult.index === 0);
  check('编辑器后端选中第一个匹配', dispatches.length === 1 && dispatches[0].selection.anchor === 0);
  check('编辑器后端选中长度等于查询长度', dispatches[0].selection.head === 5);

  finder.next();
  check('编辑器后端 next 选中第二个', dispatches[1].selection.anchor === 11);

  // Overlapping matches: the selection must land on the same offsets the
  // decorations and the counter use. Stepping one character at a time would
  // report two matches for "aa" in "aaaa" but select the wrong second one.
  const overlapDispatches = [];
  const overlapView = {
    state: { doc: { toString: () => 'aaaa' } },
    dispatch: (spec) => overlapDispatches.push(spec),
  };
  finder.setContext({ backend: 'editor', view: overlapView });
  const overlapCount = finder.setQuery('aa');
  check('编辑器后端重叠查询计数与非重叠一致', overlapCount.total === 2);
  check('重叠查询首个选中位置正确', overlapDispatches[0].selection.anchor === 0 && overlapDispatches[0].selection.head === 2);
  finder.next();
  check(
    '重叠查询第二个选中位置正确（与装饰一致）',
    overlapDispatches[1].selection.anchor === 2 && overlapDispatches[1].selection.head === 4,
  );
  check(
    '重叠查询选中位置都来自 findPositions',
    overlapDispatches.every(
      (spec, i) => spec.selection.anchor === findPositions('aaaa', 'aa')[i].from,
    ),
  );

  finder.setQuery('');
  check('清空查询后无匹配', reported[reported.length - 1][1] === 0);

  /* ---------------------------------------------------------------- */
  /* 4. onHighlight callback (drives the editor decorations)          */
  /* ---------------------------------------------------------------- */

  const highlights = [];
  const highlightFinder = createFinder({
    onHighlight: (state) => highlights.push(state),
  });
  highlightFinder.setContext({ backend: 'preview', previewRoot: host });
  highlightFinder.setQuery('Ctrl');

  const last = highlights[highlights.length - 1];
  check('onHighlight 报告查询与总数', last.query === 'Ctrl' && last.total === 3);
  check('onHighlight 报告当前索引', last.index === 0);

  highlightFinder.next();
  check('onHighlight 跟随 next 更新索引', highlights[highlights.length - 1].index === 1);

  highlightFinder.clear();
  check('onHighlight 在 clear 后清空查询', highlights[highlights.length - 1].query === '');

  check('finder 暴露当前索引与总数', highlightFinder.index === 0 && highlightFinder.total === 0);
} finally {
  fs.rmSync(outfile, { force: true });
}

if (failures === 0) {
  console.log('查找逻辑通过 ✅');
  process.exit(0);
}

console.log(`查找逻辑失败：${failures} 项未通过 ❌`);
process.exit(1);
