'use strict';

/**
 * Unit tests for src/files.js.
 *
 * Everything runs against a scratch directory under os.tmpdir() so a failure
 * never leaves junk in the repository. The module under test deliberately has
 * no electron dependency, which is what makes this possible under plain node.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const files = require('../src/files');

let failures = 0;

function check(label, condition) {
  if (condition) {
    console.log(`✓ ${label}`);
  } else {
    console.log(`✗ ${label}`);
    failures += 1;
  }
}

/** Reads a document, returning either the doc or the thrown error. */
function tryRead(filePath) {
  try {
    return { doc: files.readDocument(filePath), error: null };
  } catch (err) {
    return { doc: null, error: err };
  }
}

// A body with CJK text, ASCII, and a blank line - the shapes that break naive
// encoders.
const SAMPLE = '# 标题\n\n中文内容 mixed with ASCII.\n';

// The GBK bytes for the four-character Chinese word "zhongwen ceshi" (Chinese
// test). Node cannot encode GBK, so the bytes are hardcoded and only the
// decoder is under test here.
const GBK_ZHONGWEN_CESHI = [0xd6, 0xd0, 0xce, 0xc4, 0xb2, 0xe2, 0xca, 0xd4];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdbox-files-'));

/** UTF-16BE bytes for a string (Node only encodes LE natively). */
function utf16beBytes(text) {
  const le = Buffer.from(text, 'utf16le');
  const be = Buffer.alloc(le.length);
  for (let i = 0; i + 1 < le.length; i += 2) {
    be[i] = le[i + 1];
    be[i + 1] = le[i];
  }
  return be;
}

try {
  /* ---------------------------------------------------------------- */
  /* 1. UTF-8 round trip                                              */
  /* ---------------------------------------------------------------- */

  const utf8Path = path.join(dir, 'utf8.md');
  const utf8Write = files.writeDocument(utf8Path, SAMPLE);
  const utf8Read = files.readDocument(utf8Path);

  check('UTF-8 写入返回 utf-8 编码', utf8Write.encoding === 'utf-8');
  check('UTF-8 往返文本完全一致', utf8Read.text === SAMPLE);
  check('UTF-8 读取不带 BOM', utf8Read.hasBom === false && utf8Read.encoding === 'utf-8');
  check('readDocument 返回绝对路径', utf8Read.path === path.resolve(utf8Path));
  check('readDocument 返回正确的 size', utf8Read.size === fs.statSync(utf8Path).size);
  check('readDocument 返回 mtimeMs', typeof utf8Read.mtimeMs === 'number' && utf8Read.mtimeMs > 0);
  check('writeDocument 返回磁盘上的 size', utf8Write.size === fs.statSync(utf8Path).size);

  /* ---------------------------------------------------------------- */
  /* 2. UTF-8 BOM is preserved                                        */
  /* ---------------------------------------------------------------- */

  const bomPath = path.join(dir, 'bom.md');
  files.writeDocument(bomPath, SAMPLE, { hasBom: true });
  const bomRaw = fs.readFileSync(bomPath);
  const bomRead = files.readDocument(bomPath);

  check('写回时保留 UTF-8 BOM 字节', bomRaw[0] === 0xef && bomRaw[1] === 0xbb && bomRaw[2] === 0xbf);
  check('带 BOM 的文件 hasBom 为 true', bomRead.hasBom === true);
  check('BOM 不会混进正文', bomRead.text === SAMPLE && bomRead.text.charCodeAt(0) !== 0xfeff);
  check('BOM 文件的编码报告为 utf-8', bomRead.encoding === 'utf-8');

  /* ---------------------------------------------------------------- */
  /* 3. UTF-16LE / UTF-16BE with BOM                                  */
  /* ---------------------------------------------------------------- */

  // decodeBuffer itself understands both byte orders.
  const leBuffer = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(SAMPLE, 'utf16le')]);
  const leDecoded = files.decodeBuffer(leBuffer);

  check('UTF-16LE 字节解码正确', leDecoded.text === SAMPLE);
  check('UTF-16LE 编码被识别', leDecoded.encoding === 'utf-16le');
  check('UTF-16LE 报告 hasBom', leDecoded.hasBom === true);

  const beBuffer = Buffer.concat([Buffer.from([0xfe, 0xff]), utf16beBytes(SAMPLE)]);
  const beDecoded = files.decodeBuffer(beBuffer);

  check('UTF-16BE 字节解码正确', beDecoded.text === SAMPLE);
  check('UTF-16BE 编码被识别', beDecoded.encoding === 'utf-16be');
  check('UTF-16BE 报告 hasBom', beDecoded.hasBom === true);

  // Reading the same bytes back from disk goes through the binary sniff first,
  // and UTF-16 text is full of NUL bytes.
  const lePath = path.join(dir, 'u16le.md');
  fs.writeFileSync(lePath, leBuffer);
  check('readDocument 能读取磁盘上的 UTF-16LE 文件', tryRead(lePath).doc !== null);

  const bePath = path.join(dir, 'u16be.md');
  fs.writeFileSync(bePath, beBuffer);
  check('readDocument 能读取磁盘上的 UTF-16BE 文件', tryRead(bePath).doc !== null);

  // writeDocument can emit UTF-16, so the written file has to stay readable.
  const utf16OutPath = path.join(dir, 'u16written.md');
  files.writeDocument(utf16OutPath, SAMPLE, { encoding: 'utf-16le', hasBom: true });
  check('writeDocument 写出的 UTF-16 文件能被读回', tryRead(utf16OutPath).doc !== null);

  /* ---------------------------------------------------------------- */
  /* 4. GBK bytes                                                     */
  /* ---------------------------------------------------------------- */

  let hasGbkDecoder = true;
  try {
    new TextDecoder('gbk');
  } catch {
    hasGbkDecoder = false;
  }
  check('当前 node 提供 GBK 解码器', hasGbkDecoder);

  const gbkPath = path.join(dir, 'gbk.md');
  fs.writeFileSync(gbkPath, Buffer.from(GBK_ZHONGWEN_CESHI));
  const gbkRead = files.readDocument(gbkPath);

  check('GBK 字节解码为正确的中文', gbkRead.text === '中文测试');
  check('GBK 编码被识别', gbkRead.encoding === 'gbk');
  check('GBK 文件没有 BOM', gbkRead.hasBom === false);

  // Node cannot encode GBK, so a GBK file must come back as UTF-8 rather than
  // silently turning into mojibake.
  const gbkWrite = files.writeDocument(gbkPath, '中文测试', { encoding: 'gbk' });
  const gbkRewritten = fs.readFileSync(gbkPath);

  check('GBK 文件写回时转为 utf-8', gbkWrite.encoding === 'utf-8');
  check(
    'GBK 写回后带 UTF-8 BOM 作为标记',
    gbkRewritten[0] === 0xef && gbkRewritten[1] === 0xbb && gbkRewritten[2] === 0xbf,
  );
  check('GBK 写回后内容仍是原中文', files.readDocument(gbkPath).text === '中文测试');

  /* ---------------------------------------------------------------- */
  /* 5. Newline detection, normalization and application              */
  /* ---------------------------------------------------------------- */

  check('detectNewline 识别 CRLF', files.detectNewline('a\r\nb') === 'crlf');
  check('detectNewline 识别 LF', files.detectNewline('a\nb') === 'lf');
  check('detectNewline 识别 CR', files.detectNewline('a\rb') === 'cr');
  check('detectNewline 对单行文本返回 lf', files.detectNewline('no newline') === 'lf');
  check('detectNewline 混合时优先 crlf', files.detectNewline('a\r\nb\nc') === 'crlf');

  check(
    'normalizeNewlines 把 CRLF/CR 统一成 \\n',
    files.normalizeNewlines('a\r\nb\rc\nd') === 'a\nb\nc\nd',
  );
  check('applyNewline 生成 CRLF', files.applyNewline('a\nb', 'crlf') === 'a\r\nb');
  check('applyNewline 生成 CR', files.applyNewline('a\nb', 'cr') === 'a\rb');
  check('applyNewline lf 原样返回', files.applyNewline('a\nb', 'lf') === 'a\nb');

  const crlfPath = path.join(dir, 'crlf.md');
  const crlfWrite = files.writeDocument(crlfPath, 'line1\nline2\n', { newline: 'crlf' });
  const crlfRaw = fs.readFileSync(crlfPath, 'utf8');
  const crlfRead = files.readDocument(crlfPath);

  check('writeDocument 按 CRLF 落盘', crlfRaw === 'line1\r\nline2\r\n');
  check('writeDocument 报告写入的换行风格', crlfWrite.newline === 'crlf');
  check('readDocument 内部统一为 \\n', crlfRead.text === 'line1\nline2\n');
  check('readDocument 报告原始 CRLF', crlfRead.newline === 'crlf');

  const crPath = path.join(dir, 'cr.md');
  files.writeDocument(crPath, 'a\nb', { newline: 'cr' });
  const crRead = files.readDocument(crPath);

  check('writeDocument 按 CR 落盘', fs.readFileSync(crPath, 'utf8') === 'a\rb');
  check('readDocument 报告原始 CR', crRead.newline === 'cr');
  check('CR 文件读取后也统一为 \\n', crRead.text === 'a\nb');

  const mixedPath = path.join(dir, 'mixed.md');
  files.writeDocument(mixedPath, 'a\r\nb\rc', { newline: 'lf' });
  check('写入前先归一化已有换行', fs.readFileSync(mixedPath, 'utf8') === 'a\nb\nc');

  /* ---------------------------------------------------------------- */
  /* 6. Atomic write                                                  */
  /* ---------------------------------------------------------------- */

  const atomicPath = path.join(dir, 'atomic.md');
  files.writeDocument(atomicPath, 'first');
  files.writeDocument(atomicPath, 'second');

  check('原子写入后磁盘上是新内容', fs.readFileSync(atomicPath, 'utf8') === 'second');

  const leftovers = fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'));
  check('目录里没有残留的 .tmp 临时文件', leftovers.length === 0);
  check('写入只留下目标文件本身', fs.readdirSync(dir).includes('atomic.md'));

  /* ---------------------------------------------------------------- */
  /* 7. Missing file, directory target, binary content                */
  /* ---------------------------------------------------------------- */

  const missing = tryRead(path.join(dir, 'does-not-exist.md'));
  check('读取不存在的文件会抛错', missing.error !== null && missing.doc === null);

  const subDir = path.join(dir, 'subdir');
  fs.mkdirSync(subDir);
  const onDirectory = tryRead(subDir);

  check('读取目录会抛错', onDirectory.error !== null);
  check('读取目录的错误码是 ENOTFILE', onDirectory.error && onDirectory.error.code === 'ENOTFILE');

  // A NUL byte in the first KB marks a non-text file.
  const binaryPath = path.join(dir, 'fake.png');
  fs.writeFileSync(binaryPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]));
  const binary = tryRead(binaryPath);

  check('读取二进制文件会抛错', binary.error !== null);
  check('读取二进制的错误码是 EBINARY', binary.error && binary.error.code === 'EBINARY');

  /* ---------------------------------------------------------------- */
  /* 8. decodeBuffer / encodeBuffer round trips                       */
  /* ---------------------------------------------------------------- */

  for (const encoding of ['utf-8', 'utf-16le']) {
    const encoded = files.encodeBuffer(SAMPLE, { encoding, hasBom: true });
    const decoded = files.decodeBuffer(encoded.buffer);

    check(`${encoding} 编码往返文本一致`, decoded.text === SAMPLE);
    check(`${encoding} 编码往返保留编码名`, decoded.encoding === encoding);
    check(`${encoding} 编码往返保留 BOM 标记`, decoded.hasBom === true);
    check(`${encoding} 编码结果报告编码名`, encoded.encoding === encoding);
  }

  // UTF-16BE is supported on read, so the encoder has to be able to produce it.
  const beEncoded = files.encodeBuffer(SAMPLE, { encoding: 'utf-16be', hasBom: true });
  const beRoundTrip = files.decodeBuffer(beEncoded.buffer);
  check('utf-16be 编码往返文本一致', beRoundTrip.text === SAMPLE);
  check('utf-16be 编码往返保留 BOM 标记', beRoundTrip.hasBom === true);

  // Without a BOM the bytes must not gain one.
  const noBom = files.encodeBuffer(SAMPLE, { encoding: 'utf-8', hasBom: false });
  check('不带 BOM 时首字节不是 BOM', noBom.buffer[0] !== 0xef);
  check('MAX_READ_BYTES 是正数', files.MAX_READ_BYTES > 0);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

if (failures === 0) {
  console.log('文件层测试通过 ✅');
  process.exit(0);
}

console.log(`文件层测试失败：${failures} 项未通过 ❌`);
process.exit(1);
