'use strict';
/**
 * Supported file formats.
 *
 * Single source of truth. The main process uses it for dialogs, command-line
 * arguments and the file tree; the renderer uses it to choose a render path and
 * an editor language; scripts/list-associations.js prints it for the registry
 * script. Keeping the table in one place is what stops the three from drifting.
 *
 * kind decides how a file is displayed:
 *   markdown - rendered through markdown-it
 *   code     - shown as a syntax-highlighted code block
 *   text     - shown verbatim, whitespace preserved
 *
 * Rendering a .json or .js file as markdown would collapse it into a wall of
 * prose, which is why the kind exists at all.
 *
 * associate is false for extensions Windows executes on double-click. Rebinding
 * .cmd/.bat would stop batch files from running, so those stay openable but are
 * never registered as a default handler.
 */

const KIND_MARKDOWN = 'markdown';
const KIND_CODE = 'code';
const KIND_TEXT = 'text';

/**
 * hljs  - highlight.js language id ('' means plain)
 * cm    - CodeMirror language key understood by renderer/lib/editor.js
 * label - shown in the dialog filter and the status bar
 */
const FORMATS = [
  // Markdown family
  { ext: '.md', kind: KIND_MARKDOWN, label: 'Markdown', hljs: 'markdown', cm: 'markdown', associate: true },
  { ext: '.markdown', kind: KIND_MARKDOWN, label: 'Markdown', hljs: 'markdown', cm: 'markdown', associate: true },
  { ext: '.mdown', kind: KIND_MARKDOWN, label: 'Markdown', hljs: 'markdown', cm: 'markdown', associate: true },
  { ext: '.mkd', kind: KIND_MARKDOWN, label: 'Markdown', hljs: 'markdown', cm: 'markdown', associate: true },
  { ext: '.mdx', kind: KIND_MARKDOWN, label: 'Markdown', hljs: 'markdown', cm: 'markdown', associate: true },

  // Plain text
  { ext: '.txt', kind: KIND_TEXT, label: '文本', hljs: '', cm: 'plain', associate: true },
  { ext: '.log', kind: KIND_TEXT, label: '日志', hljs: '', cm: 'plain', associate: true },
  { ext: '.text', kind: KIND_TEXT, label: '文本', hljs: '', cm: 'plain', associate: true },

  // Data and configuration
  { ext: '.json', kind: KIND_CODE, label: 'JSON', hljs: 'json', cm: 'json', associate: true },
  { ext: '.jsonc', kind: KIND_CODE, label: 'JSON', hljs: 'json', cm: 'json', associate: true },
  { ext: '.yml', kind: KIND_CODE, label: 'YAML', hljs: 'yaml', cm: 'yaml', associate: true },
  { ext: '.yaml', kind: KIND_CODE, label: 'YAML', hljs: 'yaml', cm: 'yaml', associate: true },
  { ext: '.toml', kind: KIND_CODE, label: 'TOML', hljs: 'ini', cm: 'plain', associate: true },
  { ext: '.ini', kind: KIND_CODE, label: 'INI', hljs: 'ini', cm: 'plain', associate: true },
  { ext: '.conf', kind: KIND_CODE, label: '配置', hljs: 'ini', cm: 'plain', associate: true },

  // Scripts and source
  { ext: '.js', kind: KIND_CODE, label: 'JavaScript', hljs: 'javascript', cm: 'javascript', associate: true },
  { ext: '.mjs', kind: KIND_CODE, label: 'JavaScript', hljs: 'javascript', cm: 'javascript', associate: true },
  { ext: '.cjs', kind: KIND_CODE, label: 'JavaScript', hljs: 'javascript', cm: 'javascript', associate: true },
  { ext: '.jsx', kind: KIND_CODE, label: 'JavaScript', hljs: 'javascript', cm: 'javascript', associate: true },
  { ext: '.ts', kind: KIND_CODE, label: 'TypeScript', hljs: 'typescript', cm: 'javascript', associate: true },
  { ext: '.tsx', kind: KIND_CODE, label: 'TypeScript', hljs: 'typescript', cm: 'javascript', associate: true },
  { ext: '.css', kind: KIND_CODE, label: 'CSS', hljs: 'css', cm: 'css', associate: true },
  { ext: '.xml', kind: KIND_CODE, label: 'XML', hljs: 'xml', cm: 'html', associate: true },
  { ext: '.vue', kind: KIND_CODE, label: 'Vue', hljs: 'xml', cm: 'html', associate: true },
  { ext: '.py', kind: KIND_CODE, label: 'Python', hljs: 'python', cm: 'python', associate: true },
  { ext: '.sh', kind: KIND_CODE, label: 'Shell', hljs: 'bash', cm: 'plain', associate: true },
  { ext: '.ps1', kind: KIND_CODE, label: 'PowerShell', hljs: 'powershell', cm: 'plain', associate: true },
  { ext: '.go', kind: KIND_CODE, label: 'Go', hljs: 'go', cm: 'plain', associate: true },
  { ext: '.rs', kind: KIND_CODE, label: 'Rust', hljs: 'rust', cm: 'plain', associate: true },
  { ext: '.java', kind: KIND_CODE, label: 'Java', hljs: 'java', cm: 'plain', associate: true },
  { ext: '.c', kind: KIND_CODE, label: 'C', hljs: 'c', cm: 'plain', associate: true },
  { ext: '.h', kind: KIND_CODE, label: 'C', hljs: 'c', cm: 'plain', associate: true },
  { ext: '.cpp', kind: KIND_CODE, label: 'C++', hljs: 'cpp', cm: 'plain', associate: true },
  { ext: '.cs', kind: KIND_CODE, label: 'C#', hljs: 'csharp', cm: 'plain', associate: true },
  { ext: '.sql', kind: KIND_CODE, label: 'SQL', hljs: 'sql', cm: 'plain', associate: true },
  { ext: '.rb', kind: KIND_CODE, label: 'Ruby', hljs: 'ruby', cm: 'plain', associate: true },
  { ext: '.php', kind: KIND_CODE, label: 'PHP', hljs: 'php', cm: 'plain', associate: true },
  { ext: '.lua', kind: KIND_CODE, label: 'Lua', hljs: 'lua', cm: 'plain', associate: true },
  { ext: '.diff', kind: KIND_CODE, label: 'Diff', hljs: 'diff', cm: 'plain', associate: true },
  { ext: '.patch', kind: KIND_CODE, label: 'Diff', hljs: 'diff', cm: 'plain', associate: true },

  // Viewable, but never bound as a default handler:
  //  .cmd/.bat are executed by Windows on double-click, so rebinding them would
  //    stop batch files from running at all.
  //  .html/.htm/.svg belong to the browser and the image viewer; taking those
  //    over would turn a web page or a picture into a wall of source text.
  { ext: '.cmd', kind: KIND_CODE, label: '批处理', hljs: 'bash', cm: 'plain', associate: false },
  { ext: '.bat', kind: KIND_CODE, label: '批处理', hljs: 'bash', cm: 'plain', associate: false },
  { ext: '.vbs', kind: KIND_CODE, label: 'VBScript', hljs: '', cm: 'plain', associate: false },
  { ext: '.html', kind: KIND_CODE, label: 'HTML', hljs: 'xml', cm: 'html', associate: false },
  { ext: '.htm', kind: KIND_CODE, label: 'HTML', hljs: 'xml', cm: 'html', associate: false },
  { ext: '.svg', kind: KIND_CODE, label: 'SVG', hljs: 'xml', cm: 'html', associate: false },
];

/** Lookup table built once; keys are lower-case with the leading dot. */
const BY_EXTENSION = new Map();
for (const format of FORMATS) {
  if (BY_EXTENSION.has(format.ext)) {
    throw new Error(`duplicate extension in FORMATS: ${format.ext}`);
  }
  BY_EXTENSION.set(format.ext, format);
}

/**
 * Names that are matched whole, because they are not really extensions:
 * "Dockerfile" has none, and ".env" is a dotfile whose entire name is the
 * marker - extensionOf() reports no extension for dotfiles, which is the
 * conventional behaviour.
 */
const BY_FILENAME = new Map([
  [
    'dockerfile',
    { ext: '.dockerfile', kind: KIND_CODE, label: 'Dockerfile', hljs: 'dockerfile', cm: 'plain', associate: false },
  ],
  ['.env', { ext: '.env', kind: KIND_CODE, label: '环境变量', hljs: 'ini', cm: 'plain', associate: false }],
  ['.gitignore', { ext: '.gitignore', kind: KIND_TEXT, label: '忽略规则', hljs: '', cm: 'plain', associate: false }],
  ['.npmrc', { ext: '.npmrc', kind: KIND_CODE, label: 'INI', hljs: 'ini', cm: 'plain', associate: false }],
]);

function extensionOf(filePath) {
  if (typeof filePath !== 'string') return '';
  const base = filePath.replace(/\\/g, '/').split('/').pop() || '';
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? '' : base.slice(dot).toLowerCase();
}

/**
 * @param {string} filePath
 * @returns {{ext: string, kind: string, label: string, hljs: string, cm: string, associate: boolean}|null}
 */
function formatFor(filePath) {
  if (typeof filePath !== 'string' || !filePath) return null;

  const byExtension = BY_EXTENSION.get(extensionOf(filePath));
  if (byExtension) return byExtension;

  const base = filePath.replace(/\\/g, '/').split('/').pop().toLowerCase();
  return BY_FILENAME.get(base) || null;
}

function isSupported(filePath) {
  return formatFor(filePath) !== null;
}

function isMarkdown(filePath) {
  const format = formatFor(filePath);
  return Boolean(format && format.kind === KIND_MARKDOWN);
}

function supportedExtensions() {
  return FORMATS.map((format) => format.ext);
}

/**
 * Extensions the registry script may bind as a default handler, grouped by the
 * ProgID each one belongs to.
 */
function associationGroups() {
  const groups = new Map();

  for (const format of FORMATS) {
    if (!format.associate) continue;
    const progId = `mdbox.${format.kind[0].toUpperCase()}${format.kind.slice(1)}`;
    if (!groups.has(progId)) {
      groups.set(progId, { progId, kind: format.kind, extensions: [] });
    }
    groups.get(progId).extensions.push(format.ext);
  }

  return Array.from(groups.values());
}

module.exports = {
  KIND_MARKDOWN,
  KIND_CODE,
  KIND_TEXT,
  FORMATS,
  formatFor,
  isSupported,
  isMarkdown,
  supportedExtensions,
  associationGroups,
  extensionOf,
};
