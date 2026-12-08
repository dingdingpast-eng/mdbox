'use strict';

// Encoding guards.
//
// These are not style rules, they are correctness rules that this workspace has
// already been burned by:
//   - cmd.exe reads .cmd as ANSI/GBK on Chinese Windows, so a UTF-8 Chinese
//     comment corrupts parsing and the launcher dies mid-script.
//   - Windows PowerShell 5.1 reads .ps1 the same way. Without a UTF-8 BOM, a
//     Chinese string literal is decoded as GBK, quotes stop matching and the
//     script fails to parse.
// Both failures are silent until runtime, so they get a test.

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.cache', 'dist', '.git', 'docs']);

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);

let failures = 0;

function check(label, condition) {
  if (condition) {
    console.log(`✓ ${label}`);
  } else {
    console.log(`✗ ${label}`);
    failures += 1;
  }
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), out);
    } else if (entry.isFile()) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

const files = walk(root);
const relative = (file) => path.relative(root, file).replace(/\\/g, '/');

/* ------------------------------------------------------------------ */
/* 1. .cmd / .vbs must be pure ASCII                                   */
/* ------------------------------------------------------------------ */

const scriptFiles = files.filter((file) => /\.(cmd|vbs)$/i.test(file));

check('.cmd / .vbs 文件存在', scriptFiles.length > 0);

for (const file of scriptFiles) {
  const bytes = fs.readFileSync(file);
  const bad = [];
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] > 0x7f) bad.push(i);
  }
  check(
    `${relative(file)} 是纯 ASCII（${scriptFiles.length ? bytes.length : 0} 字节）`,
    bad.length === 0,
  );
  if (bad.length > 0) {
    const line = bytes.subarray(0, bad[0]).toString('latin1').split(/\r?\n/).length;
    console.log(`    首个非 ASCII 字节在第 ${line} 行，偏移 ${bad[0]}`);
  }
}

/* ------------------------------------------------------------------ */
/* 2. .ps1 must start with a UTF-8 BOM                                 */
/* ------------------------------------------------------------------ */

const psFiles = files.filter((file) => /\.ps1$/i.test(file));

check('.ps1 文件存在', psFiles.length > 0);

for (const file of psFiles) {
  const bytes = fs.readFileSync(file);
  const hasBom = bytes.length >= 3 && bytes.subarray(0, 3).equals(UTF8_BOM);
  check(`${relative(file)} 带 UTF-8 BOM`, hasBom);
  if (!hasBom) {
    console.log('    PowerShell 5.1 会按 GBK 解码，中文提示语会破坏引号配对');
  }
}

/* ------------------------------------------------------------------ */
/* 3. Every text source file must be valid UTF-8                       */
/* ------------------------------------------------------------------ */

const textExtensions = /\.(js|css|html|json|md|yml|yaml|ps1|cmd|vbs)$/i;
const textFiles = files.filter((file) => textExtensions.test(file));

let invalid = 0;
for (const file of textFiles) {
  const bytes = fs.readFileSync(file);
  // A .ps1 BOM is expected; strip it before validating the body.
  const body = bytes.length >= 3 && bytes.subarray(0, 3).equals(UTF8_BOM) ? bytes.subarray(3) : bytes;
  if (!Buffer.from(body).equals(Buffer.from(body.toString('utf8'), 'utf8'))) {
    invalid += 1;
    console.log(`    ${relative(file)} 不是合法 UTF-8`);
  }
}

check(`文本文件都是合法 UTF-8（检查了 ${textFiles.length} 个）`, invalid === 0);

/* ------------------------------------------------------------------ */

if (failures === 0) {
  console.log('编码约束全部满足 ✅');
  process.exit(0);
}

console.log(`编码约束检查失败：${failures} 项未通过 ❌`);
process.exit(1);
