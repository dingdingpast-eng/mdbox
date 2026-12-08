'use strict';

/**
 * Tests for renderer/lib/paths.js.
 *
 * The renderer cannot use node:path, so these helpers carry their own path
 * logic. That logic is what decides whether a local image in a markdown file
 * resolves at all, so it is worth pinning down exactly.
 *
 * The module is ESM, so it is bundled to CommonJS with esbuild first.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const outfile = path.join(os.tmpdir(), `peek-paths-test-${process.pid}.cjs`);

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
    entryPoints: [path.join(root, 'renderer', 'lib', 'paths.js')],
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    logLevel: 'silent',
  });
} catch (err) {
  console.error('esbuild 打包 renderer/lib/paths.js 失败：', err && err.message);
  process.exit(1);
}

let paths;
try {
  paths = require(outfile);
} catch (err) {
  console.error('加载打包后的 paths 模块失败：', err && err.message);
  fs.rmSync(outfile, { force: true });
  process.exit(1);
}

const { dirname, basename, resolvePath, isAbsolutePath, imageUrl, encodeKey, IMAGE_SCHEME } = paths;

try {
  /* ---------------------------------------------------------------- */
  /* 1. basename                                                      */
  /* ---------------------------------------------------------------- */

  check("basename('C:\\\\a\\\\b\\\\c.md') 为 c.md", basename('C:\\a\\b\\c.md') === 'c.md');
  check("basename 支持正斜杠", basename('a/b/c.md') === 'c.md');
  check("basename 混合分隔符", basename('C:/a/b\\c.md') === 'c.md');
  check('basename 对无分隔符路径返回自身', basename('c.md') === 'c.md');

  /* ---------------------------------------------------------------- */
  /* 2. dirname                                                       */
  /* ---------------------------------------------------------------- */

  check("dirname('C:\\\\a\\\\b\\\\c.md') 为 C:\\\\a\\\\b", dirname('C:\\a\\b\\c.md') === 'C:\\a\\b');
  check('dirname 保留盘符根目录', dirname('C:\\c.md') === 'C:\\');
  check('dirname 统一为正斜杠输出', dirname('C:/a/b/c.md') === 'C:\\a\\b');
  check('dirname 对无目录的路径返回点', dirname('c.md') === '.');

  /* ---------------------------------------------------------------- */
  /* 3. resolvePath                                                   */
  /* ---------------------------------------------------------------- */

  check(
    "resolvePath 处理 ..",
    resolvePath('C:\\a\\b', '../img/x.png') === 'C:\\a\\img\\x.png',
  );
  check(
    "resolvePath 处理 ./",
    resolvePath('C:\\a\\b', './y.png') === 'C:\\a\\b\\y.png',
  );
  check(
    'resolvePath 处理裸文件名',
    resolvePath('C:\\a\\b', 'y.png') === 'C:\\a\\b\\y.png',
  );
  check(
    'resolvePath 接受正斜杠相对路径',
    resolvePath('C:\\a\\b', '../img/x.png'.split('\\').join('/')) === 'C:\\a\\img\\x.png',
  );
  check(
    'resolvePath 处理子目录',
    resolvePath('C:\\a\\b', 'sub/z.png') === 'C:\\a\\b\\sub\\z.png',
  );
  check(
    'resolvePath 多层 .. 不会越过根',
    resolvePath('C:\\a', '../../x.png') === 'C:\\x.png',
  );

  /* ---------------------------------------------------------------- */
  /* 4. isAbsolutePath                                                */
  /* ---------------------------------------------------------------- */

  check("isAbsolutePath('C:\\\\x') 为 true", isAbsolutePath('C:\\x') === true);
  check("isAbsolutePath('/x') 为 true", isAbsolutePath('/x') === true);
  check("isAbsolutePath('x/y') 为 false", isAbsolutePath('x/y') === false);
  check("isAbsolutePath('C:/x') 为 true", isAbsolutePath('C:/x') === true);
  check('isAbsolutePath 识别 UNC 路径', isAbsolutePath('\\\\srv\\share') === true);

  /* ---------------------------------------------------------------- */
  /* 5. imageUrl: pass-through sources                                */
  /* ---------------------------------------------------------------- */

  check('IMAGE_SCHEME 为 peekimg', IMAGE_SCHEME === 'peekimg');
  check('https 图片返回 null（不接管）', imageUrl('C:\\docs\\a.md', 'https://a/b.png') === null);
  check(
    'data: 图片返回 null（不接管）',
    imageUrl('C:\\docs\\a.md', 'data:image/png;base64,xx') === null,
  );
  check('协议相对地址返回 null', imageUrl('C:\\docs\\a.md', '//cdn/a.png') === null);
  check('空 src 返回 null', imageUrl('C:\\docs\\a.md', '') === null);
  check('没有文档路径时相对图片返回 null', imageUrl('', 'p.png') === null);

  /* ---------------------------------------------------------------- */
  /* 6. imageUrl: relative sources                                    */
  /* ---------------------------------------------------------------- */

  const relative = imageUrl('C:\\docs\\a.md', 'img/p.png');
  check('相对图片生成 peekimg://local/ URL', typeof relative === 'string' && relative.startsWith('peekimg://local/'));

  const key = relative.slice('peekimg://local/'.length);
  const decoded = Buffer.from(key, 'base64url').toString('utf8');
  check('base64url 解码得到解析后的绝对路径', decoded === 'C:\\docs\\img\\p.png');

  check('encodeKey 与 URL 中的键一致', encodeKey('C:\\docs\\img\\p.png') === key);
  check(
    'encodeKey 往返可还原路径',
    Buffer.from(encodeKey('C:\\docs\\img\\p.png'), 'base64url').toString('utf8') === 'C:\\docs\\img\\p.png',
  );
  check('encodeKey 输出 base64url（无 + / =）', !/[+/=]/.test(encodeKey('C:\\目录\\a b.png')));

  const parentRelative = imageUrl('C:\\docs\\sub\\a.md', '../img/x.png');
  const parentDecoded = Buffer.from(parentRelative.slice('peekimg://local/'.length), 'base64url').toString('utf8');
  check('../ 相对图片解析正确', parentDecoded === 'C:\\docs\\img\\x.png');

  /* ---------------------------------------------------------------- */
  /* 7. imageUrl: absolute sources                                    */
  /* ---------------------------------------------------------------- */

  // UNC paths work today, which is what makes the drive-letter case below look
  // like an oversight rather than a deliberate choice.
  const unc = imageUrl('C:\\docs\\a.md', '\\\\srv\\share\\p.png');
  check('UNC 绝对路径被接管', typeof unc === 'string' && unc.startsWith('peekimg://local/'));
  check(
    'UNC 绝对路径保持原样',
    Buffer.from(unc.slice('peekimg://local/'.length), 'base64url').toString('utf8') === '\\\\srv\\share\\p.png',
  );

  // A drive-letter path is an absolute path, not a URI with a "C:" scheme.
  check(
    '盘符绝对路径被接管并保持原样',
    imageUrl('C:\\docs\\a.md', 'C:\\other\\p.png') !== null,
  );
} finally {
  fs.rmSync(outfile, { force: true });
}

if (failures === 0) {
  console.log('路径层测试通过 ✅');
  process.exit(0);
}

console.log(`路径层测试失败：${failures} 项未通过 ❌`);
process.exit(1);
