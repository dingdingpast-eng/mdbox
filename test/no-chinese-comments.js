'use strict';

/**
 * Comment language checker.
 *
 * Chinese comments have broken real tooling in this workspace before: cmd.exe
 * reads .cmd files as ANSI/GBK, so UTF-8 Chinese `rem` lines corrupted parsing
 * and the launcher died with a mangled command. Every comment in this repo must
 * therefore be ASCII/English.
 *
 * Chinese is still allowed - and expected - inside user-facing strings, so the
 * scanner has to distinguish a comment from a string literal. It is a heuristic
 * state machine, not a parser, but it tracks quotes, template literals, regex
 * literals and escapes well enough for the sources in this repository.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

const EXTENSIONS = new Set(['.js', '.css', '.html', '.vbs', '.cmd', '.json', '.yaml', '.yml']);

const SKIP_DIRS = new Set(['node_modules', '.cache', '.git']);
// Bundled renderer output is generated, not authored.
const SKIP_PATHS = new Set(['renderer/dist']);

// CJK ideographs only. Punctuation such as 「」 or ，is not a language marker on
// its own, and a comment that only contains punctuation is not worth failing on.
const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{2ebef}]/u;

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
/* per-language comment profiles                                       */
/* ------------------------------------------------------------------ */

const PROFILES = {
  js: { lineSlash: true, blockC: true, quotes: '\'"`', regex: true },
  json: { lineSlash: true, blockC: true, quotes: '"' },
  css: { blockC: true, quotes: '\'"' },
  html: { blockHtml: true, quotes: '\'"' },
  cmd: { rem: true },
  vbs: { lineApostrophe: true, quotes: '"' },
  yaml: { lineHash: true, quotes: '\'"' },
};

const PROFILE_BY_EXT = {
  '.js': PROFILES.js,
  '.json': PROFILES.json,
  '.css': PROFILES.css,
  '.html': PROFILES.html,
  '.cmd': PROFILES.cmd,
  '.vbs': PROFILES.vbs,
  '.yaml': PROFILES.yaml,
  '.yml': PROFILES.yaml,
};

/**
 * Returns every line whose comment text contains a Han character.
 *
 * @param {string} text file contents
 * @param {object} profile comment syntax of the language
 * @returns {{line: number, sample: string}[]}
 */
function scanText(text, profile) {
  const rawLines = text.split(/\r?\n/);
  const hits = new Map();

  const record = (line) => {
    if (hits.has(line)) return;
    hits.set(line, (rawLines[line - 1] || '').trim());
  };

  // Previous non-blank character, used to tell a regex literal from division.
  const prevSignificant = (index) => {
    for (let k = index - 1; k >= 0; k -= 1) {
      const ch = text[k];
      if (ch === '\n' || ch === '\r') return '\n';
      if (ch !== ' ' && ch !== '\t') return ch;
    }
    return '\n';
  };

  const quotes = profile.quotes || '';
  const regexPreceders = '\n(,=:[!&|?{};+-*%~^<>';

  let state = 'code';
  let quote = '';
  let line = 1;
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (state === 'line') {
      if (ch === '\n') {
        state = 'code';
        line += 1;
        i += 1;
        continue;
      }
      if (HAN.test(ch)) record(line);
      i += 1;
      continue;
    }

    if (state === 'block') {
      if (ch === '*' && text[i + 1] === '/') {
        state = 'code';
        i += 2;
        continue;
      }
      if (ch === '\n') line += 1;
      else if (HAN.test(ch)) record(line);
      i += 1;
      continue;
    }

    if (state === 'html') {
      if (ch === '-' && text[i + 1] === '-' && text[i + 2] === '>') {
        state = 'code';
        i += 3;
        continue;
      }
      if (ch === '\n') line += 1;
      else if (HAN.test(ch)) record(line);
      i += 1;
      continue;
    }

    if (state === 'string') {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      // An unterminated string must not swallow the rest of the file.
      if (ch === '\n') {
        state = 'code';
        line += 1;
        i += 1;
        continue;
      }
      if (ch === quote) state = 'code';
      i += 1;
      continue;
    }

    if (state === 'template') {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '\n') line += 1;
      else if (ch === '`') state = 'code';
      i += 1;
      continue;
    }

    if (state === 'regex') {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '\n') {
        state = 'code';
        line += 1;
        i += 1;
        continue;
      }
      if (ch === '/') state = 'code';
      i += 1;
      continue;
    }

    /* state === 'code' */

    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }

    if (profile.rem) {
      const atLineStart = i === 0 || text[i - 1] === '\n';
      if (atLineStart && /^rem(?![a-z])/i.test(text.slice(i, i + 4))) {
        state = 'line';
        i += 3;
        continue;
      }
      if (atLineStart && ch === ':' && text[i + 1] === ':') {
        state = 'line';
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }

    if (profile.blockHtml && ch === '<' && text.startsWith('<!--', i)) {
      state = 'html';
      i += 4;
      continue;
    }

    if (profile.blockC && ch === '/' && text[i + 1] === '*') {
      state = 'block';
      i += 2;
      continue;
    }

    if (profile.lineSlash && ch === '/' && text[i + 1] === '/') {
      state = 'line';
      i += 2;
      continue;
    }

    // YAML only starts a comment at line start or after whitespace, so a "#"
    // inside a URL or a bare scalar stays data.
    if (profile.lineHash && ch === '#' && (i === 0 || /\s/.test(text[i - 1]))) {
      state = 'line';
      i += 1;
      continue;
    }

    if (profile.lineApostrophe && ch === "'") {
      state = 'line';
      i += 1;
      continue;
    }

    if (quotes.includes(ch)) {
      state = ch === '`' ? 'template' : 'string';
      quote = ch;
      i += 1;
      continue;
    }

    if (profile.regex && ch === '/' && regexPreceders.includes(prevSignificant(i))) {
      state = 'regex';
      i += 1;
      continue;
    }

    i += 1;
  }

  return Array.from(hits, ([lineNo, sample]) => ({ line: lineNo, sample }));
}

/* ------------------------------------------------------------------ */
/* file discovery                                                      */
/* ------------------------------------------------------------------ */

function walk(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).split(path.sep).join('/');

    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      if (SKIP_PATHS.has(rel)) continue;
      walk(full, out);
      continue;
    }

    if (!entry.isFile()) continue;
    if (!EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    out.push(full);
  }

  return out;
}

/* ------------------------------------------------------------------ */
/* self-checks: the scanner must actually catch what it claims to      */
/* ------------------------------------------------------------------ */

console.log('--- 扫描器自检 ---');

check('能识别 // 行注释里的中文', scanText('const a = 1; // 中文注释\n', PROFILES.js).length === 1);
check('能识别 /* */ 块注释里的中文', scanText('/* 中文 */\nconst a = 1;\n', PROFILES.js).length === 1);
check('能识别跨行块注释里的中文', scanText('/*\n * 中文\n */\nconst a = 1;\n', PROFILES.js).length === 1);
check('不会误报字符串里的中文', scanText("const s = '中文界面文案';\n", PROFILES.js).length === 0);
check('不会误报模板字符串里的中文', scanText('console.log(`中文 ${x}`);\n', PROFILES.js).length === 0);
check('不会误报正则里的 // 之后的内容', scanText('const r = /^https?:\\/\\//i; // ok\n', PROFILES.js).length === 0);
check('不会误报注释里的纯英文', scanText('// plain english comment\n', PROFILES.js).length === 0);
check('能识别 HTML 注释里的中文', scanText('<!-- 中文 -->\n<div></div>\n', PROFILES.html).length === 1);
check('能识别 CSS 注释里的中文', scanText('/* 中文 */\nbody { color: red; }\n', PROFILES.css).length === 1);
check('能识别 .cmd 里 rem 行的中文', scanText('@echo off\nrem 中文注释\necho hi\n', PROFILES.cmd).length === 1);
check('能识别 .vbs 里单引号注释的中文', scanText("' 中文注释\nWScript.Echo \"hi\"\n", PROFILES.vbs).length === 1);
check('不会误报 .vbs 字符串里的中文', scanText('WScript.Echo "中文"\n', PROFILES.vbs).length === 0);
check('能识别 YAML # 注释里的中文', scanText('# 中文注释\nkey: value\n', PROFILES.yaml).length === 1);
check('不会误报 YAML 值里的中文', scanText("key: '中文值'\n", PROFILES.yaml).length === 0);

/* ------------------------------------------------------------------ */
/* scan the real repository                                            */
/* ------------------------------------------------------------------ */

const files = walk(ROOT, []).sort();
console.log('--- 扫描仓库 ---');
console.log(`扫描 ${files.length} 个文件`);

const violations = [];

for (const file of files) {
  const profile = PROFILE_BY_EXT[path.extname(file).toLowerCase()];
  if (!profile) continue;

  const text = fs.readFileSync(file, 'utf8');
  for (const hit of scanText(text, profile)) {
    violations.push({
      file: path.relative(ROOT, file).split(path.sep).join('/'),
      line: hit.line,
      sample: hit.sample,
    });
  }
}

check('扫描到了源文件', files.length > 0);

for (const violation of violations) {
  console.log(`✗ ${violation.file}:${violation.line}  ${violation.sample}`);
}

check('注释中没有中文字符', violations.length === 0);

if (failures === 0) {
  console.log('没有中文注释 ✅');
  process.exit(0);
}

console.log(`发现 ${violations.length} 处中文注释，检查未通过 ❌`);
process.exit(1);
