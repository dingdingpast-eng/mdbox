'use strict';

/**
 * Tests for the renderer markdown pipeline.
 *
 * renderer/lib/markdown.js is ESM written for the browser, so it is bundled to
 * CommonJS with esbuild and loaded under jsdom. The DOM globals must exist
 * BEFORE the bundle is required: DOMPurify and the template element are both
 * resolved at module scope.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const outfile = path.join(os.tmpdir(), `ycnt-md-test-${process.pid}.cjs`);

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
    entryPoints: [path.join(root, 'renderer', 'lib', 'markdown.js')],
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    logLevel: 'silent',
  });
} catch (err) {
  console.error('esbuild 打包 renderer/lib/markdown.js 失败：', err && err.message);
  process.exit(1);
}

const dom = new JSDOM('<!doctype html><html><body></body></html>');
global.window = dom.window;
global.document = dom.window.document;
global.DOMParser = dom.window.DOMParser;

// Node exposes navigator as a getter-only global, so it needs defineProperty.
// DOMPurify only reaches for it when it cannot find a window, so this is belt
// and braces for the factory path.
try {
  Object.defineProperty(global, 'navigator', {
    value: dom.window.navigator,
    configurable: true,
    writable: true,
  });
} catch {
  /* a read-only navigator is fine here */
}

let markdown;
try {
  markdown = require(outfile);
} catch (err) {
  console.error('加载打包后的 markdown 模块失败：', err && err.message);
  fs.rmSync(outfile, { force: true });
  process.exit(1);
}

const { createMarkdown, renderCodeBlock, renderPlainText, highlight, escapeHtml, ALIASES, PURIFY_CONFIG } = markdown;

const DOC_PATH = 'C:\\docs\\a.md';
const STUB_URL = 'ycntimg://local/STUBKEY';

/** Image resolver stub: records what it was asked and only resolves relative paths. */
const calls = [];
function stubImageUrl(docPath, src) {
  calls.push({ docPath, src });
  if (!src || /^(?:https?:|data:)/i.test(src)) return null;
  return STUB_URL;
}

const renderer = createMarkdown({ createImageUrl: stubImageUrl, win: dom.window });

/** Renders markdown and returns a detached container holding the fragment. */
function renderToContainer(text, docPath = DOC_PATH) {
  const holder = document.createElement('div');
  holder.appendChild(renderer.render(text, docPath));
  return holder;
}

try {
  /* ---------------------------------------------------------------- */
  /* 1. Inline and block formatting                                   */
  /* ---------------------------------------------------------------- */

  const headings = renderToContainer('# 一级标题\n\n## 二级标题\n\n### 三级标题');
  check('渲染 h1', headings.querySelectorAll('h1').length === 1);
  check('渲染 h2', headings.querySelectorAll('h2').length === 1);
  check('渲染 h3', headings.querySelectorAll('h3').length === 1);
  check('标题文本正确', headings.querySelector('h1').textContent === '一级标题');

  const inline = renderToContainer('**粗体** *斜体* ~~删除线~~');
  check('渲染 <strong>', inline.querySelector('strong') !== null);
  check('粗体文本正确', inline.querySelector('strong').textContent === '粗体');
  check('渲染 <em>', inline.querySelector('em') !== null);
  check('斜体文本正确', inline.querySelector('em').textContent === '斜体');
  check('渲染删除线元素', inline.querySelector('s, del') !== null);
  check('删除线文本正确', inline.querySelector('s, del').textContent === '删除线');

  /* ---------------------------------------------------------------- */
  /* 2. GFM table                                                     */
  /* ---------------------------------------------------------------- */

  const table = renderToContainer('| 名称 | 状态 | 备注 |\n| --- | --- | --- |\n| 甲 | 已支持 | x |');
  check('渲染 <table>', table.querySelectorAll('table').length === 1);
  check('表头单元格数量为 3', table.querySelectorAll('th').length === 3);
  check('表头文本正确', table.querySelector('th').textContent === '名称');
  check('渲染 3 个数据单元格', table.querySelectorAll('td').length === 3);

  /* ---------------------------------------------------------------- */
  /* 3. Task list                                                     */
  /* ---------------------------------------------------------------- */

  const tasks = renderToContainer('- [x] 已完成\n- [ ] 未完成');
  const taskItems = tasks.querySelectorAll('li.task-list-item');
  const boxes = tasks.querySelectorAll('input[type="checkbox"]');

  check('渲染 2 个 li.task-list-item', taskItems.length === 2);
  check('渲染 2 个复选框', boxes.length === 2);
  check('第一个复选框为选中状态', boxes[0] && boxes[0].checked === true);
  check('第二个复选框为未选中状态', boxes[1] && boxes[1].checked === false);

  /* ---------------------------------------------------------------- */
  /* 4. Highlighted fenced code                                       */
  /* ---------------------------------------------------------------- */

  const code = renderToContainer('```js\nconst x = 1;\n```');
  const pre = code.querySelector('pre');

  check('代码块渲染 pre.hljs', pre !== null && pre.classList.contains('hljs'));
  check('代码块内部是 <code>', pre && pre.querySelector('code') !== null);
  check(
    '代码块带高亮 span',
    code.querySelector('code [class^="hljs-"]') !== null,
  );
  check('代码块记录了原始语言', pre && pre.getAttribute('data-lang') === 'js');

  // An alias has to resolve through ALIASES to a registered language.
  const aliased = renderToContainer('```ts\nconst y: number = 1;\n```');
  check('语言别名 ts 能高亮', aliased.querySelector('code [class^="hljs-"]') !== null);

  /* ---------------------------------------------------------------- */
  /* 5. Unknown language must not crash                               */
  /* ---------------------------------------------------------------- */

  const unknown = renderToContainer('```not-a-language\n<b>hi</b>\n```');
  const unknownCode = unknown.querySelector('pre code');

  check('未知语言仍然渲染代码块', unknownCode !== null);
  check('未知语言的内容被转义', unknownCode.textContent.trim() === '<b>hi</b>');
  check('未知语言不产生真实标签', unknown.querySelector('b') === null);
  check('未知语言仍标记 data-lang', unknown.querySelector('pre').getAttribute('data-lang') === 'not-a-language');

  /* ---------------------------------------------------------------- */
  /* 6. Sanitizer                                                     */
  /* ---------------------------------------------------------------- */

  const scripted = renderToContainer('<script>alert(1)</script>\n\n正文');
  check('原始 <script> 被剥离', scripted.querySelectorAll('script').length === 0);
  check('script 之外的内容保留', scripted.textContent.includes('正文'));

  const withOnerror = renderToContainer('<img src="p.png" onerror="alert(1)">');
  const onerrorImg = withOnerror.querySelector('img');
  check('onerror 属性被剥离', onerrorImg !== null && !onerrorImg.hasAttribute('onerror'));
  check('内联事件不出现在 HTML 里', !/onerror/i.test(withOnerror.innerHTML));

  const onClick = renderToContainer('<a href="https://a/b" onclick="alert(1)">链接</a>');
  check('onclick 属性被剥离', !/onclick/i.test(onClick.innerHTML));

  // markdown-it refuses to turn a javascript: destination into a link at all,
  // and DOMPurify strips the href from a hand-written anchor.
  const javascriptUrl = renderToContainer('[x](javascript:alert(1))');
  check(
    'javascript: 目标不会生成可点击链接',
    javascriptUrl.querySelectorAll('a[href^="javascript:"]').length === 0,
  );

  const rawAnchor = renderToContainer('<a href="javascript:alert(1)">y</a>');
  check(
    '手写 javascript: href 被剥离',
    rawAnchor.querySelectorAll('a[href^="javascript:"]').length === 0,
  );

  check('PURIFY_CONFIG 是对象', PURIFY_CONFIG !== null && typeof PURIFY_CONFIG === 'object');

  /* ---------------------------------------------------------------- */
  /* 7. Image resolution contract                                     */
  /* ---------------------------------------------------------------- */

  calls.length = 0;
  const sameDir = renderToContainer('![图](p.png)');
  const sameDirImg = sameDir.querySelector('img');

  check('图片解析器被调用一次', calls.length === 1);
  check('解析器收到文档路径', calls[0] && calls[0].docPath === DOC_PATH);
  check('解析器收到原始 src', calls[0] && calls[0].src === 'p.png');
  check('解析结果写入 img[src]', sameDirImg && sameDirImg.getAttribute('src') === STUB_URL);
  check('原始 src 保存在 data-mdb-src', sameDirImg && sameDirImg.getAttribute('data-mdb-src') === 'p.png');
  check('图片设置了 loading=lazy', sameDirImg && sameDirImg.getAttribute('loading') === 'lazy');

  // Pass-through sources must be left exactly as the author wrote them.
  calls.length = 0;
  const https = renderToContainer('![外链](https://a/b.png)');
  const httpsImg = https.querySelector('img');
  check('https 图片原样保留', httpsImg && httpsImg.getAttribute('src') === 'https://a/b.png');
  check('https 图片没有 data-mdb-src', httpsImg && !httpsImg.hasAttribute('data-mdb-src'));
  check('https 图片解析器返回 null', calls.length === 1 && calls[0].src === 'https://a/b.png');

  calls.length = 0;
  const dataUri = renderToContainer('![内联](data:image/png;base64,AAAA)');
  const dataImg = dataUri.querySelector('img');
  check('data: 图片原样保留', dataImg && dataImg.getAttribute('src') === 'data:image/png;base64,AAAA');
  check('data: 图片解析器返回 null', calls.length === 1);

  // Subdirectory references are the common case in a real document.
  calls.length = 0;
  const subdir = renderToContainer('![图](images/p.png)');
  const subdirImg = subdir.querySelector('img');
  check(
    '子目录相对图片能保留 src 并交给解析器',
    subdirImg !== null && subdirImg.hasAttribute('src') && calls.length === 1,
  );

  // Absolute Windows paths must reach the resolver, not be dropped as a scheme.
  calls.length = 0;
  const absolute = renderToContainer('![图](C:\\other\\p.png)');
  const absoluteImg = absolute.querySelector('img');
  check(
    'Windows 绝对路径图片能交给解析器',
    absoluteImg !== null && calls.length === 1 && calls[0].src === 'C:\\other\\p.png',
  );

  /* ---------------------------------------------------------------- */
  /* 8. Exported helpers                                              */
  /* ---------------------------------------------------------------- */

  check('escapeHtml 转义尖括号和引号', escapeHtml('<a href="x">&') === '&lt;a href=&quot;x&quot;&gt;&amp;');

  const highlighted = highlight('const x = 1;', 'js');
  check('highlight 返回 pre.hljs', highlighted.startsWith('<pre class="hljs"'));
  check('highlight 生成高亮 span', /class="hljs-/.test(highlighted));

  const plain = highlight('<b>raw</b>', 'nope');
  check('highlight 未知语言转义原文', plain.includes('&lt;b&gt;raw&lt;/b&gt;'));

  check('ALIASES 把 js 映射到 javascript', ALIASES.js === 'javascript');
  check('ALIASES 把 yml 映射到 yaml', ALIASES.yml === 'yaml');
  check('ALIASES 把 md 映射到 markdown', ALIASES.md === 'markdown');

  check('空文本渲染为空片段', renderToContainer('').childNodes.length === 0);
  check('render 返回 DocumentFragment', renderer.render('# x', DOC_PATH).nodeType === 11);

  /* ---------------------------------------------------------------- */
  /* 9. Code and plain-text rendering (non-markdown files)            */
  /* ---------------------------------------------------------------- */

  const codeHost = document.createElement('div');
  codeHost.appendChild(renderCodeBlock('{\n  "a": 1,\n  "b": true\n}', 'json'));
  const codePre = codeHost.querySelector('pre');
  check('代码视图是 pre.hljs.code-view', Boolean(codePre) && codePre.className.includes('code-view'));
  check('代码视图有高亮 span', codeHost.querySelectorAll('span[class^="hljs-"]').length > 0);
  check('代码视图保留原文', codeHost.textContent.includes('"a": 1'));
  check('代码视图不把 JSON 当 markdown 渲染', codeHost.querySelector('p') === null);
  check('代码视图记录语言', codePre.dataset.lang === 'json');

  const unknownLangHost = document.createElement('div');
  unknownLangHost.appendChild(renderCodeBlock('<script>x</script>', 'not-a-language'));
  check('未知语言不加 data-lang', unknownLangHost.querySelector('pre').dataset.lang === undefined);
  check('未知语言转义 HTML', unknownLangHost.textContent.includes('<script>x</script>'));
  check('未知语言不产生元素', unknownLangHost.querySelector('script') === null);

  // A fenced block's language alias must resolve the same way as the preview.
  const aliasHost = document.createElement('div');
  aliasHost.appendChild(renderCodeBlock('const x = 1', 'js'));
  check('代码视图解析 js 别名', aliasHost.querySelectorAll('span[class^="hljs-"]').length > 0);

  const plainHost = document.createElement('div');
  const rawText = 'line1\n    indented\n\n\ttabbed\n';
  plainHost.appendChild(renderPlainText(rawText));
  const plainPre = plainHost.querySelector('pre');
  check('纯文本视图是 pre.plain-view', Boolean(plainPre) && plainPre.className.includes('plain-view'));
  check('纯文本保留换行与缩进', plainPre.textContent === rawText);
  check('纯文本不产生高亮 span', plainPre.querySelectorAll('span').length === 0);
  check('纯文本不把缩进当代码块', plainHost.querySelectorAll('code').length === 1);

  const plainEscapeHost = document.createElement('div');
  plainEscapeHost.appendChild(renderPlainText('<b>not bold</b> & <i>'));
  check('纯文本转义 HTML', plainEscapeHost.querySelector('b') === null);
  check('纯文本保留原始字符', plainEscapeHost.textContent.includes('<b>not bold</b>'));

  check('空代码块不抛错', renderCodeBlock('', 'json').nodeType === 11);
  check('空纯文本不抛错', renderPlainText('').nodeType === 11);
} finally {
  fs.rmSync(outfile, { force: true });
}

if (failures === 0) {
  console.log('渲染层测试通过 ✅');
  process.exit(0);
}

console.log(`渲染层测试失败：${failures} 项未通过 ❌`);
process.exit(1);
