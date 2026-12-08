'use strict';
/**
 * Document reading and writing.
 *
 * Deliberately free of any electron import so the logic is unit-testable under
 * plain node and could be reused by a future headless command.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const UTF8_BOM = [0xef, 0xbb, 0xbf];
const UTF16LE_BOM = [0xff, 0xfe];
const UTF16BE_BOM = [0xfe, 0xff];

// Above this the editor would freeze long before the user could scroll it.
const MAX_READ_BYTES = 32 * 1024 * 1024;

function startsWith(buf, bytes) {
  if (buf.length < bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buf[i] !== bytes[i]) return false;
  }
  return true;
}

function tryDecode(buf, label) {
  try {
    return new TextDecoder(label, { fatal: true }).decode(buf);
  } catch {
    return null;
  }
}

/**
 * Decodes a markdown file buffer.
 *
 * Order matters: BOM first (unambiguous), then strict UTF-8, then GBK - which is
 * still what many Chinese Windows editors emit - and finally a lossy UTF-8 pass
 * so that a corrupt file still opens instead of throwing.
 */
function decodeBuffer(buf) {
  if (startsWith(buf, UTF8_BOM)) {
    const body = buf.subarray(3);
    const text = tryDecode(body, 'utf-8');
    return { text: text === null ? body.toString('utf8') : text, encoding: 'utf-8', hasBom: true };
  }
  if (startsWith(buf, UTF16LE_BOM)) {
    const text = tryDecode(buf.subarray(2), 'utf-16le');
    if (text !== null) return { text, encoding: 'utf-16le', hasBom: true };
  }
  if (startsWith(buf, UTF16BE_BOM)) {
    const text = tryDecode(buf.subarray(2), 'utf-16be');
    if (text !== null) return { text, encoding: 'utf-16be', hasBom: true };
  }

  const utf8 = tryDecode(buf, 'utf-8');
  if (utf8 !== null) return { text: utf8, encoding: 'utf-8', hasBom: false };

  const gbk = tryDecode(buf, 'gbk');
  if (gbk !== null) return { text: gbk, encoding: 'gbk', hasBom: false };

  return { text: buf.toString('utf8'), encoding: 'utf-8', hasBom: false };
}

function detectNewline(text) {
  if (text.includes('\r\n')) return 'crlf';
  if (text.includes('\r')) return 'cr';
  return 'lf';
}

function normalizeNewlines(text) {
  return text.replace(/\r\n?/g, '\n');
}

function applyNewline(text, style) {
  if (style === 'crlf') return text.replace(/\n/g, '\r\n');
  if (style === 'cr') return text.replace(/\n/g, '\r');
  return text;
}

function utf16beFromLe(leBuf) {
  const be = Buffer.alloc(leBuf.length);
  for (let i = 0; i + 1 < leBuf.length; i += 2) {
    be[i] = leBuf[i + 1];
    be[i + 1] = leBuf[i];
  }
  return be;
}

/**
 * Encodes text back to bytes.
 *
 * Node cannot encode GBK, so a file that was opened as GBK is written back as
 * UTF-8 and the caller is told the encoding changed. Silently writing mojibake
 * would be far worse than a transparent conversion.
 */
function encodeBuffer(text, { encoding = 'utf-8', hasBom = false } = {}) {
  if (encoding === 'utf-16le') {
    const body = Buffer.from(text, 'utf16le');
    return {
      buffer: hasBom ? Buffer.concat([Buffer.from(UTF16LE_BOM), body]) : body,
      encoding: 'utf-16le',
    };
  }
  if (encoding === 'utf-16be') {
    const body = utf16beFromLe(Buffer.from(text, 'utf16le'));
    return {
      buffer: hasBom ? Buffer.concat([Buffer.from(UTF16BE_BOM), body]) : body,
      encoding: 'utf-16be',
    };
  }

  const body = Buffer.from(text, 'utf8');
  const withBom = hasBom || encoding === 'gbk' ? Buffer.concat([Buffer.from(UTF8_BOM), body]) : body;
  return { buffer: withBom, encoding: 'utf-8' };
}

/**
 * A NUL byte in the first few KB means the file is not text. Without this check
 * a .png opened through the "all files" dialog would be rendered as a screenful
 * of replacement characters instead of a clear error.
 */
function looksBinary(buf) {
  const limit = Math.min(buf.length, 8000);
  for (let i = 0; i < limit; i += 1) {
    if (buf[i] === 0) return true;
  }
  return false;
}

/**
 * Reads a markdown file.
 *
 * The returned text always uses \n internally; the original newline style is
 * reported separately so a save can restore it byte for byte.
 */
function readDocument(filePath) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) {
    const err = new Error('不是文件');
    err.code = 'ENOTFILE';
    throw err;
  }
  if (stat.size > MAX_READ_BYTES) {
    const err = new Error(`文件过大（${Math.round(stat.size / 1024 / 1024)} MB）`);
    err.code = 'ETOOLARGE';
    throw err;
  }

  const buf = fs.readFileSync(filePath);

  // UTF-16 text is full of NUL bytes (ASCII 'A' is 41 00), so the binary sniff
  // must not run when a UTF-16 BOM already explains them.
  const hasUtf16Bom = startsWith(buf, UTF16LE_BOM) || startsWith(buf, UTF16BE_BOM);
  if (!hasUtf16Bom && looksBinary(buf)) {
    const err = new Error('不是文本文件（看起来是二进制内容）');
    err.code = 'EBINARY';
    throw err;
  }

  const { text, encoding, hasBom } = decodeBuffer(buf);
  const newline = detectNewline(text);

  return {
    path: path.resolve(filePath),
    text: normalizeNewlines(text),
    encoding,
    hasBom,
    newline,
    size: stat.size,
    mtimeMs: stat.mtimeMs,
  };
}

/**
 * Writes a file atomically.
 *
 * A plain writeFile leaves a truncated file behind if the process dies mid-write,
 * and markdown files here are often the user's only copy. Write to a sibling temp
 * file, fsync it, then rename over the target - rename is atomic on both NTFS and
 * POSIX, so the file is always either the old or the new content.
 */
function writeDocument(filePath, text, options = {}) {
  const target = path.resolve(filePath);
  const newline = options.newline || 'lf';
  const body = applyNewline(normalizeNewlines(text), newline);
  const { buffer, encoding } = encodeBuffer(body, {
    encoding: options.encoding || 'utf-8',
    hasBom: Boolean(options.hasBom),
  });

  const dir = path.dirname(target);
  const tmp = path.join(
    dir,
    `.${path.basename(target)}.mdbox-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`,
  );

  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, buffer);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  try {
    fs.renameSync(tmp, target);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* best effort cleanup */
    }
    throw err;
  }

  const stat = fs.statSync(target);
  return { path: target, encoding, size: stat.size, mtimeMs: stat.mtimeMs, newline };
}

/**
 * Extension knowledge lives in src/formats.js; this module only deals with
 * bytes and text.
 */
module.exports = {
  readDocument,
  writeDocument,
  decodeBuffer,
  encodeBuffer,
  detectNewline,
  normalizeNewlines,
  applyNewline,
  looksBinary,
  MAX_READ_BYTES,
};
