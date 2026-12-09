/**
 * Markdown rendering pipeline.
 *
 * Order is deliberate: markdown-it renders, DOMPurify strips anything dangerous,
 * and only then are image sources rewritten to ycntimg:// URLs. Sanitizing after
 * the rewrite would make DOMPurify judge the custom scheme, and doing it before
 * keeps relative paths in their original form for the resolver.
 */

import MarkdownIt from 'markdown-it';
import taskLists from 'markdown-it-task-lists';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';

import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import markdownLang from 'highlight.js/lib/languages/markdown';
import yaml from 'highlight.js/lib/languages/yaml';
import sql from 'highlight.js/lib/languages/sql';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import java from 'highlight.js/lib/languages/java';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import diff from 'highlight.js/lib/languages/diff';
import powershell from 'highlight.js/lib/languages/powershell';
import ini from 'highlight.js/lib/languages/ini';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import lua from 'highlight.js/lib/languages/lua';
import php from 'highlight.js/lib/languages/php';
import ruby from 'highlight.js/lib/languages/ruby';
import kotlin from 'highlight.js/lib/languages/kotlin';
import swift from 'highlight.js/lib/languages/swift';
import dart from 'highlight.js/lib/languages/dart';
import scala from 'highlight.js/lib/languages/scala';
import groovy from 'highlight.js/lib/languages/groovy';
import clojure from 'highlight.js/lib/languages/clojure';
import elixir from 'highlight.js/lib/languages/elixir';
import erlang from 'highlight.js/lib/languages/erlang';
import haskell from 'highlight.js/lib/languages/haskell';
import ocaml from 'highlight.js/lib/languages/ocaml';
import fsharp from 'highlight.js/lib/languages/fsharp';
import r from 'highlight.js/lib/languages/r';
import julia from 'highlight.js/lib/languages/julia';
import nim from 'highlight.js/lib/languages/nim';
import vbnet from 'highlight.js/lib/languages/vbnet';
import vbscript from 'highlight.js/lib/languages/vbscript';
import delphi from 'highlight.js/lib/languages/delphi';
import fortran from 'highlight.js/lib/languages/fortran';
import x86asm from 'highlight.js/lib/languages/x86asm';
import verilog from 'highlight.js/lib/languages/verilog';
import graphql from 'highlight.js/lib/languages/graphql';
import protobuf from 'highlight.js/lib/languages/protobuf';
import perl from 'highlight.js/lib/languages/perl';
import tcl from 'highlight.js/lib/languages/tcl';
import dos from 'highlight.js/lib/languages/dos';
import makefile from 'highlight.js/lib/languages/makefile';
import cmake from 'highlight.js/lib/languages/cmake';
import nginx from 'highlight.js/lib/languages/nginx';
import latex from 'highlight.js/lib/languages/latex';

import { imageUrl } from './paths.js';

const LANGUAGES = {
  javascript,
  typescript,
  python,
  json,
  bash,
  xml,
  css,
  markdown: markdownLang,
  yaml,
  sql,
  c,
  cpp,
  csharp,
  java,
  go,
  rust,
  diff,
  powershell,
  ini,
  dockerfile,
  lua,
  php,
  ruby,
  kotlin,
  swift,
  dart,
  scala,
  groovy,
  clojure,
  elixir,
  erlang,
  haskell,
  ocaml,
  fsharp,
  r,
  julia,
  nim,
  vbnet,
  vbscript,
  delphi,
  fortran,
  x86asm,
  verilog,
  graphql,
  protobuf,
  perl,
  tcl,
  dos,
  makefile,
  cmake,
  nginx,
  latex,
};

for (const [name, definition] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, definition);
}

const ALIASES = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  console: 'bash',
  html: 'xml',
  vue: 'xml',
  svg: 'xml',
  yml: 'yaml',
  md: 'markdown',
  cs: 'csharp',
  'c++': 'cpp',
  golang: 'go',
  ps1: 'powershell',
  pwsh: 'powershell',
  toml: 'ini',
  conf: 'ini',
  docker: 'dockerfile',
  rb: 'ruby',
};

const PURIFY_CONFIG = {
  // Mirrors DOMPurify's default allowlist with ycntimg:/file: added and Windows
  // drive paths accepted. The hyphen inside the character class MUST be escaped:
  // written as ".-:" it becomes a range 0x2E-0x3A, which silently swallows "/"
  // and makes every relative image in a subdirectory (images/foo.png) fail.
  ALLOWED_URI_REGEXP:
    /^(?:(?:https?|mailto|tel|ftp|file|ycntimg|data):|[a-zA-Z]:[\\/]|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  ADD_ATTR: ['target', 'rel'],
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function highlight(code, lang) {
  const requested = (lang || '').toLowerCase().trim();
  const language = ALIASES[requested] || requested;

  if (language && hljs.getLanguage(language)) {
    try {
      const value = hljs.highlight(code, { language, ignoreIllegals: true }).value;
      return `<pre class="hljs" data-lang="${escapeHtml(requested)}"><code>${value}</code></pre>`;
    } catch {
      /* fall through to plain text */
    }
  }

  return `<pre class="hljs" data-lang="${escapeHtml(requested)}"><code>${escapeHtml(code)}</code></pre>`;
}

/**
 * dompurify resolves to a factory when there is no global window (plain node
 * under test) and to a ready instance inside the browser.
 */
function makePurifier(win) {
  if (typeof DOMPurify.sanitize === 'function') return DOMPurify;
  const target = win || (typeof window !== 'undefined' ? window : null);
  if (!target) throw new Error('DOMPurify 需要 window');
  return DOMPurify(target);
}

function rewriteImages(root, docPath, createImageUrl) {
  const nodes = root.querySelectorAll('img');
  for (const img of nodes) {
    const original = img.getAttribute('src');
    const resolved = createImageUrl(docPath, original);
    if (resolved) {
      img.setAttribute('data-mdb-src', original);
      img.setAttribute('src', resolved);
      img.setAttribute('loading', 'lazy');
    }
    // A broken reference should not leave an invisible zero-size box.
    img.setAttribute('alt', img.getAttribute('alt') || '');
  }
}

export function createMarkdown({ createImageUrl = imageUrl, win } = {}) {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: false,
    breaks: false,
    highlight,
  });

  md.use(taskLists, { enabled: false, label: false });

  // markdown-it percent-encodes backslashes, so "C:\dir\pic.png" becomes
  // "C:%5Cdir%5Cpic.png" - which no longer looks like a Windows path to the
  // sanitizer or the image resolver. Drive-letter destinations are passed
  // through untouched instead.
  const normalizeLink = md.normalizeLink.bind(md);
  md.normalizeLink = (url) => (/^[a-zA-Z]:[\\/]/.test(url) ? url : normalizeLink(url));

  const purifier = makePurifier(win);

  /**
   * @param {string} text markdown source
   * @param {string} docPath absolute path of the file, used to resolve images
   * @returns {DocumentFragment}
   */
  function render(text, docPath) {
    const html = md.render(text || '');
    const clean = purifier.sanitize(html, PURIFY_CONFIG);

    const template = document.createElement('template');
    template.innerHTML = clean;
    rewriteImages(template.content, docPath || '', createImageUrl);

    return template.content;
  }

  return { render, md, purifier };
}

/**
 * Renders source code as a highlighted block.
 *
 * A .json or .js file run through the markdown pipeline would collapse into a
 * single wall of prose - JSON has no blank lines and its braces are not
 * markdown - so code files get their own path.
 *
 * @param {string} text
 * @param {string} language highlight.js language id; unknown ids fall back to plain
 * @returns {DocumentFragment}
 */
export function renderCodeBlock(text, language) {
  const template = document.createElement('template');

  const pre = document.createElement('pre');
  pre.className = 'hljs code-view';

  const code = document.createElement('code');
  const requested = (language || '').toLowerCase().trim();
  const resolved = ALIASES[requested] || requested;

  if (resolved && hljs.getLanguage(resolved)) {
    try {
      // highlight() returns escaped HTML with <span class="hljs-..."> markers,
      // so it is safe to assign directly.
      code.innerHTML = hljs.highlight(text || '', {
        language: resolved,
        ignoreIllegals: true,
      }).value;
    } catch {
      code.textContent = text || '';
    }
    pre.dataset.lang = requested;
  } else {
    code.textContent = text || '';
  }

  pre.appendChild(code);
  template.content.appendChild(pre);
  return template.content;
}

/**
 * Renders text verbatim.
 *
 * Whitespace, indentation and line breaks are preserved exactly: a .txt file is
 * often a log or an aligned table, and markdown-style collapsing would destroy
 * the only structure it has.
 *
 * @param {string} text
 * @returns {DocumentFragment}
 */
export function renderPlainText(text) {
  const template = document.createElement('template');

  const pre = document.createElement('pre');
  pre.className = 'plain-view';

  const code = document.createElement('code');
  code.textContent = text || '';

  pre.appendChild(code);
  template.content.appendChild(pre);
  return template.content;
}

export { highlight, escapeHtml, ALIASES, PURIFY_CONFIG };
