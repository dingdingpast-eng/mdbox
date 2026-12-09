'use strict';

// The format table decides three things at once: how a file is rendered, which
// editor mode it gets, and whether Windows may bind it as a default handler.
// All three are covered here, plus the invariants the rest of the app assumes.

const fs = require('node:fs');
const path = require('node:path');
const formats = require('../src/formats');

const root = path.resolve(__dirname, '..');

let failures = 0;

function check(label, condition) {
  if (condition) {
    console.log(`✓ ${label}`);
  } else {
    console.log(`✗ ${label}`);
    failures += 1;
  }
}

/* ------------------------------------------------------------------ */
/* 1. Kind selection: this is what stops a .json becoming prose        */
/* ------------------------------------------------------------------ */

const KIND_CASES = [
  ['note.md', 'markdown'],
  ['note.markdown', 'markdown'],
  ['note.mdx', 'markdown'],
  ['README.TXT', 'text'],
  ['app.log', 'text'],
  ['package.json', 'code'],
  ['config.yml', 'code'],
  ['config.yaml', 'code'],
  ['index.js', 'code'],
  ['data.jsonc', 'code'],
  ['style.css', 'code'],
  ['main.py', 'code'],
  ['Dockerfile', 'code'],
];

for (const [name, kind] of KIND_CASES) {
  const format = formats.formatFor(name);
  check(`${name} 的 kind 是 ${kind}`, Boolean(format) && format.kind === kind);
}

/* ------------------------------------------------------------------ */
/* 2. Case insensitivity and path handling                            */
/* ------------------------------------------------------------------ */

check('扩展名大小写不敏感', formats.formatFor('NOTE.MD').kind === 'markdown');
check('接受 Windows 反斜杠路径', formats.formatFor('C:\\docs\\a.json').kind === 'code');
check('接受正斜杠路径', formats.formatFor('C:/docs/a.json').kind === 'code');
check('无扩展名的未知文件不支持', formats.formatFor('somebinary') === null);
check('点开头的文件不被当成扩展名', formats.extensionOf('.gitignore') === '');
check('空字符串不支持', formats.formatFor('') === null);
check('非字符串输入不支持', formats.formatFor(null) === null && formats.formatFor(42) === null);

// Dotfiles have no extension, so they are matched by whole name instead.
check('.env 按整文件名匹配', formats.formatFor('.env') !== null);
check('.gitignore 可查看', formats.formatFor('.gitignore') !== null);
check('Dockerfile 按整文件名匹配', formats.formatFor('Dockerfile') !== null);
check('Makefile 按整文件名匹配', formats.formatFor('Makefile') !== null);
check('CMakeLists.txt 优先于 .txt 扩展名', formats.formatFor('CMakeLists.txt').label === 'CMake');
check('README 无扩展名也可识别', formats.formatFor('README') !== null);
check('.env 不会被绑定为默认程序', formats.formatFor('.env').associate === false);

/* ------------------------------------------------------------------ */
/* 3. isSupported / isMarkdown                                        */
/* ------------------------------------------------------------------ */

check('isSupported 认 .md', formats.isSupported('a.md') === true);
check('isSupported 认 .json', formats.isSupported('a.json') === true);
check('isSupported 拒绝 .png', formats.isSupported('a.png') === false);
check('isSupported 拒绝 .exe', formats.isSupported('a.exe') === false);
check('isMarkdown 只认 markdown 家族', formats.isMarkdown('a.md') === true && formats.isMarkdown('a.json') === false);
check('isMarkdown 不把 .txt 当 markdown', formats.isMarkdown('a.txt') === false);

/* ------------------------------------------------------------------ */
/* 4. Table integrity                                                 */
/* ------------------------------------------------------------------ */

const extensions = formats.supportedExtensions();
check('扩展名都以点开头', extensions.every((ext) => ext.startsWith('.')));
check('扩展名都是小写', extensions.every((ext) => ext === ext.toLowerCase()));
check('没有重复扩展名', new Set(extensions).size === extensions.length);

const validKinds = new Set([formats.KIND_MARKDOWN, formats.KIND_CODE, formats.KIND_TEXT]);
check('每个条目的 kind 合法', formats.FORMATS.every((f) => validKinds.has(f.kind)));
check('每个条目都有 label', formats.FORMATS.every((f) => typeof f.label === 'string' && f.label.length > 0));
check('每个条目都有 hljs 字段', formats.FORMATS.every((f) => typeof f.hljs === 'string'));
check('每个条目都有 cm 字段', formats.FORMATS.every((f) => typeof f.cm === 'string'));
check('associate 都是布尔值', formats.FORMATS.every((f) => typeof f.associate === 'boolean'));

/* ------------------------------------------------------------------ */
/* 5. Dangerous extensions must never be bound as handlers            */
/* ------------------------------------------------------------------ */

// .cmd/.bat are executed by Windows on double-click: rebinding them would stop
// batch files from running. .html/.svg belong to the browser and image viewer.
const NEVER_ASSOCIATE = ['.cmd', '.bat', '.html', '.htm', '.svg'];

for (const ext of NEVER_ASSOCIATE) {
  const format = formats.FORMATS.find((f) => f.ext === ext);
  check(`${ext} 存在但 associate 为 false`, Boolean(format) && format.associate === false);
}

const associable = formats.associationGroups().flatMap((group) => group.extensions);
check('可关联清单不含 .cmd', !associable.includes('.cmd'));
check('可关联清单不含 .bat', !associable.includes('.bat'));
check('可关联清单不含 .html', !associable.includes('.html'));
check('可关联清单不含 .svg', !associable.includes('.svg'));

/* ------------------------------------------------------------------ */
/* 6. Association groups                                              */
/* ------------------------------------------------------------------ */

const groups = formats.associationGroups();
check('关联分组非空', groups.length > 0);

const groupKinds = groups.map((group) => group.kind);
check('每个 kind 一个 ProgID', new Set(groupKinds).size === groups.length);
check(
  'ProgID 命名是 ycnt.<Kind>',
  groups.every((group) => /^ycnt\.[A-Z][a-z]+$/.test(group.progId)),
);
check(
  '分组内的扩展名 kind 与分组一致',
  groups.every((group) =>
    group.extensions.every((ext) => {
      // formatFor takes a path, so the extension has to be attached to a name.
      const format = formats.formatFor(`file${ext}`);
      return format && format.kind === group.kind;
    }),
  ),
);
check(
  '可关联扩展名不重复',
  new Set(associable).size === associable.length,
);
check(
  'associate 为 true 的条目都在分组里',
  formats.FORMATS.filter((f) => f.associate).every((f) => associable.includes(f.ext)),
);

/* ------------------------------------------------------------------ */
/* 7. extensionOf                                                     */
/* ------------------------------------------------------------------ */

check('extensionOf 取最后一段扩展名', formats.extensionOf('a.tar.gz') === '.gz');
check('extensionOf 处理无扩展名', formats.extensionOf('Makefile') === '');
check('extensionOf 对点开头文件返回空', formats.extensionOf('.env') === '');
check('extensionOf 忽略目录里的点', formats.extensionOf('C:\\a.b\\c') === '');

/* ------------------------------------------------------------------ */
/* 8. The list script must agree with the table                       */
/* ------------------------------------------------------------------ */

// The PowerShell association script reads scripts/list-associations.js instead
// of keeping its own copy, so a mismatch here would mean stale registrations.
const { execFileSync } = require('node:child_process');
let printed = null;
try {
  const out = execFileSync(process.execPath, [path.join(root, 'scripts', 'list-associations.js')], {
    encoding: 'utf8',
  });
  printed = JSON.parse(out);
} catch (err) {
  console.log(`    ${err.message}`);
}

check('list-associations.js 能输出 JSON', printed !== null && Array.isArray(printed.progIds));
if (printed) {
  check(
    'list-associations.js 的 ProgID 与 formats 一致',
    JSON.stringify(printed.progIds.map((g) => g.progId)) === JSON.stringify(groups.map((g) => g.progId)),
  );
  check(
    'list-associations.js 的扩展名与 formats 一致',
    JSON.stringify(printed.progIds.map((g) => g.extensions)) ===
      JSON.stringify(groups.map((g) => g.extensions)),
  );
}

/* ------------------------------------------------------------------ */
/* 9. Every hljs id must actually be registered in the renderer       */
/* ------------------------------------------------------------------ */

// A typo in an hljs id does not throw: markdown.js falls back to an uncoloured
// block, so the only symptom is a file that quietly loses its syntax colours.
// Nothing else in the suite notices, which is why this cross-checks the table
// against the languages renderer/lib/markdown.js really registers.

function collect(text, regex) {
  const found = [];
  let match;
  while ((match = regex.exec(text)) !== null) found.push(match[1]);
  return found;
}

const markdownSrc = fs.readFileSync(path.join(root, 'renderer', 'lib', 'markdown.js'), 'utf8');

// The LANGUAGES map holds no nested braces, so the first closing brace at the
// start of a line ends it.
const languagesBlock = markdownSrc.split('const LANGUAGES = {')[1];
const registered = languagesBlock
  ? new Set(collect(languagesBlock.split(/\r?\n\};/)[0], /^\s*([A-Za-z_$][\w$]*)\s*[,:]/gm))
  : new Set();

// Guards against the split above silently yielding nothing after a reformat.
check(`能从 markdown.js 解析出已注册语言（实际 ${registered.size} 个）`, registered.size >= 40);

const usedHljs = Array.from(new Set(formats.FORMATS.map((f) => f.hljs).filter(Boolean)));
const unregistered = usedHljs.filter((id) => !registered.has(id));
check(
  `格式表里的 hljs id 都已在 markdown.js 注册（缺失：${unregistered.length ? unregistered.join(', ') : '(none)'}）`,
  unregistered.length === 0,
);

// Fenced code blocks in markdown go through ALIASES too, so a stale alias
// target degrades the same silent way.
const aliasesBlock = markdownSrc.split('const ALIASES = {')[1];
const aliasTargets = aliasesBlock
  ? collect(aliasesBlock.split(/\r?\n\};/)[0], /^\s*'?[\w+-]+'?\s*:\s*'([^']+)'/gm)
  : [];
check(`能从 markdown.js 解析出别名（实际 ${aliasTargets.length} 个）`, aliasTargets.length >= 10);

const staleAliases = Array.from(new Set(aliasTargets)).filter((id) => !registered.has(id));
check(
  `别名都指向已注册语言（失效：${staleAliases.length ? staleAliases.join(', ') : '(none)'}）`,
  staleAliases.length === 0,
);

// Self-check: a bogus id has to be reported, otherwise the two checks above
// could both pass by matching nothing at all. Kept independent of the real
// table so a genuine failure reports once, not twice.
const unregisteredIn = (ids) => ids.filter((id) => !registered.has(id));
check('自检：不存在的 hljs id 会被报出', unregisteredIn(['solidity']).length === 1);
check('自检：已注册的 hljs id 不会误报', unregisteredIn(Array.from(registered).slice(0, 5)).length === 0);

/* ------------------------------------------------------------------ */

if (failures === 0) {
  console.log('格式表通过 ✅');
  process.exit(0);
}

console.log(`格式表失败：${failures} 项未通过 ❌`);
process.exit(1);
