'use strict';

/**
 * Unit tests for src/images.js.
 *
 * The custom ycntimg:// scheme is the one place where the renderer can ask the
 * main process to read a file, so its resolution and its rejection paths both
 * matter. src/images.js has no electron dependency, which is what lets this run
 * under plain node.
 */

const path = require('node:path');

const images = require('../src/images');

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
/* 1. resolveImagePath: what a markdown src resolves to                */
/* ------------------------------------------------------------------ */

const DOC = path.join('C:', 'docs', 'note.md');

check('相对图片按文档目录解析', images.resolveImagePath(DOC, 'img/p.png') === path.join('C:', 'docs', 'img', 'p.png'));
check('.. 段被折叠', images.resolveImagePath(DOC, '../img/p.png') === path.join('C:', 'img', 'p.png'));
check('Windows 绝对路径原样保留', images.resolveImagePath(DOC, 'C:\\other\\p.png') === path.normalize('C:\\other\\p.png'));
check('UNC 路径原样保留', images.resolveImagePath(DOC, '\\\\srv\\share\\p.png') === path.normalize('\\\\srv\\share\\p.png'));

check('https 图片不接管', images.resolveImagePath(DOC, 'https://a/b.png') === null);
check('data URI 不接管', images.resolveImagePath(DOC, 'data:image/png;base64,xx') === null);
check('协议相对地址不接管', images.resolveImagePath(DOC, '//cdn/a.png') === null);
check('空 src 返回 null', images.resolveImagePath(DOC, '') === null);
check('非字符串 src 返回 null', images.resolveImagePath(DOC, null) === null);
check('没有文档路径时相对图片返回 null', images.resolveImagePath('', 'p.png') === null);

// A drive letter must not be mistaken for a URI scheme.
check('盘符不被当成协议', images.resolveImagePath(DOC, 'D:/x/p.png') !== null);

/* ------------------------------------------------------------------ */
/* 2. Key encoding round trip                                          */
/* ------------------------------------------------------------------ */

const sample = 'C:\\docs\\图片 p.png';
const key = images.encodeImageKey(sample);
check('编码后可解码回原路径', images.decodeImageKey(key) === path.normalize(sample));
check('编码结果不含 URI 保留字符', /^[A-Za-z0-9_-]+$/.test(key));
check('imageUrl 使用 ycntimg://local', images.imageUrl(sample).startsWith('ycntimg://local/'));
check('空 key 解码为 null', images.decodeImageKey('') === null);
check('含 NUL 的 key 解码为 null', images.decodeImageKey(Buffer.from('a\u0000b').toString('base64url')) === null);

/* ------------------------------------------------------------------ */
/* 3. requestPath: the protocol handler's entry point                  */
/* ------------------------------------------------------------------ */

check('requestPath 解出编码路径', images.requestPath(images.imageUrl(sample)) === path.normalize(sample));

// The regression this exists for: a malformed percent escape used to throw
// URIError out of the protocol handler instead of returning a 400.
check('畸形百分号转义返回 null', images.requestPath('ycntimg://local/%zz') === null);
check('截断的 UTF-8 转义返回 null', images.requestPath('ycntimg://local/%E0%A4%A') === null);
check('非 ycntimg 协议返回 null', images.requestPath('file:///C:/x.png') === null);
check('空 URL 返回 null', images.requestPath('') === null);
check('非字符串 URL 返回 null', images.requestPath(null) === null);
check('无法解析的 URL 返回 null', images.requestPath('not a url') === null);

/* ------------------------------------------------------------------ */
/* 4. mimeFor: only image types may be served                          */
/* ------------------------------------------------------------------ */

check('png 有 MIME', images.mimeFor('a.png') === 'image/png');
check('大小写不敏感', images.mimeFor('A.PNG') === 'image/png');
check('svg 有 MIME', images.mimeFor('a.svg') === 'image/svg+xml');

// This is the guard that keeps the scheme from serving arbitrary files.
check('txt 没有 MIME', images.mimeFor('a.txt') === null);
check('js 没有 MIME', images.mimeFor('a.js') === null);
check('无扩展名没有 MIME', images.mimeFor('noext') === null);

/* ------------------------------------------------------------------ */

if (failures === 0) {
  console.log('图片协议通过 ✅');
  process.exit(0);
}

console.log(`图片协议失败：${failures} 项未通过 ❌`);
process.exit(1);
