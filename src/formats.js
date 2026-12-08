'use strict';
/**
 * Supported file formats.
 *
 * Single source of truth. The main process uses it for dialogs, command-line
 * arguments and the file tree; the renderer uses it to choose a render path and
 * an editor language; scripts/list-associations.js and electron-builder.config.js
 * read it for the registry entries. Keeping the table in one place is what stops
 * the five consumers from drifting apart.
 *
 * kind decides how a file is displayed:
 *   markdown - rendered through markdown-it
 *   code     - shown as a syntax-highlighted code block
 *   text     - shown verbatim, whitespace preserved
 *
 * Rendering a .json or .js file as markdown would collapse it into a wall of
 * prose, which is why the kind exists at all.
 *
 * associate=false means "viewable but never registered as a default handler".
 * That covers two very different reasons:
 *   - Windows EXECUTES the file on double-click (.cmd, .bat, .vbs, .py, ...),
 *     so taking it over would stop those from running at all
 *   - the extension belongs to the browser or the image viewer (.html, .svg)
 *
 * Groups below share one (kind, hljs, cm, associate) tuple so that adding a
 * format is one line rather than one object.
 */

const KIND_MARKDOWN = 'markdown';
const KIND_CODE = 'code';
const KIND_TEXT = 'text';

/**
 * hljs - highlight.js language id ('' means no colouring)
 * cm   - CodeMirror language key understood by renderer/lib/editor.js
 */
function group(kind, { hljs = '', cm = 'plain', associate = true, label, exts }) {
  return { kind, hljs, cm, associate, label, exts };
}

const GROUPS = [
  /* ---------------- documents ---------------- */
  group(KIND_MARKDOWN, {
    label: 'Markdown',
    hljs: 'markdown',
    cm: 'markdown',
    exts: ['.md', '.markdown', '.mdown', '.mkd', '.mdx', '.mdc'],
  }),
  // R Markdown / Quarto are markdown with a different front matter.
  group(KIND_MARKDOWN, {
    label: 'R Markdown',
    hljs: 'markdown',
    cm: 'markdown',
    exts: ['.rmd', '.qmd'],
  }),
  group(KIND_TEXT, {
    label: '文本',
    exts: ['.txt', '.text', '.log', '.out', '.nfo', '.me', '.1st', '.err'],
  }),

  /* ---------------- data and configuration ---------------- */
  group(KIND_CODE, {
    label: 'JSON',
    hljs: 'json',
    cm: 'json',
    exts: ['.json', '.jsonc', '.json5', '.ndjson', '.jsonl', '.geojson', '.avsc', '.har', '.webmanifest'],
  }),
  group(KIND_CODE, {
    label: 'YAML',
    hljs: 'yaml',
    cm: 'yaml',
    exts: ['.yml', '.yaml'],
  }),
  group(KIND_CODE, {
    label: 'TOML',
    hljs: 'ini',
    exts: ['.toml', '.lock'],
  }),
  group(KIND_CODE, {
    label: 'INI',
    hljs: 'ini',
    exts: ['.ini', '.cfg', '.conf', '.config', '.properties', '.prefs', '.desktop'],
  }),
  group(KIND_CODE, {
    label: 'CSV',
    exts: ['.csv', '.tsv', '.psv'],
  }),

  /* ---------------- markup and web ---------------- */
  group(KIND_CODE, {
    label: 'HTML',
    hljs: 'xml',
    cm: 'html',
    exts: ['.xml', '.xsd', '.xsl', '.xslt', '.plist', '.rss', '.atom'],
  }),
  group(KIND_CODE, {
    label: 'Vue',
    hljs: 'xml',
    cm: 'html',
    exts: ['.vue', '.svelte', '.astro'],
  }),
  group(KIND_CODE, {
    label: '模板',
    hljs: 'xml',
    cm: 'html',
    exts: ['.hbs', '.handlebars', '.ejs', '.pug', '.jade', '.njk', '.twig', '.liquid', '.mustache', '.jsp', '.cshtml', '.razor', '.erb', '.haml'],
  }),
  group(KIND_CODE, {
    label: 'CSS',
    hljs: 'css',
    cm: 'css',
    exts: ['.css', '.scss', '.sass', '.less', '.styl'],
  }),

  /* ---------------- scripts and source ---------------- */
  group(KIND_CODE, {
    label: 'JavaScript',
    hljs: 'javascript',
    cm: 'javascript',
    exts: ['.js', '.mjs', '.cjs', '.jsx', '.mts', '.cts'],
  }),
  group(KIND_CODE, {
    label: 'TypeScript',
    hljs: 'typescript',
    cm: 'javascript',
    exts: ['.ts', '.tsx'],
  }),
  group(KIND_CODE, {
    label: 'Python',
    hljs: 'python',
    cm: 'python',
    exts: ['.py', '.pyi', '.pyx'],
  }),
  group(KIND_CODE, {
    label: 'Kotlin',
    hljs: 'kotlin',
    exts: ['.kt', '.kts'],
  }),
  group(KIND_CODE, {
    label: 'Swift',
    hljs: 'swift',
    exts: ['.swift'],
  }),
  group(KIND_CODE, {
    label: 'Dart',
    hljs: 'dart',
    exts: ['.dart'],
  }),
  group(KIND_CODE, {
    label: 'Scala',
    hljs: 'scala',
    exts: ['.scala', '.sc'],
  }),
  group(KIND_CODE, {
    label: 'Groovy',
    hljs: 'groovy',
    exts: ['.groovy', '.gradle'],
  }),
  group(KIND_CODE, {
    label: 'Clojure',
    hljs: 'clojure',
    exts: ['.clj', '.cljs', '.cljc', '.edn'],
  }),
  group(KIND_CODE, {
    label: 'Elixir',
    hljs: 'elixir',
    exts: ['.ex', '.exs', '.eex', '.leex'],
  }),
  group(KIND_CODE, {
    label: 'Erlang',
    hljs: 'erlang',
    exts: ['.erl', '.hrl'],
  }),
  group(KIND_CODE, {
    label: 'Haskell',
    hljs: 'haskell',
    exts: ['.hs', '.lhs'],
  }),
  group(KIND_CODE, {
    label: 'OCaml',
    hljs: 'ocaml',
    exts: ['.ml', '.mli'],
  }),
  group(KIND_CODE, {
    label: 'F#',
    hljs: 'fsharp',
    exts: ['.fs', '.fsi', '.fsx'],
  }),
  group(KIND_CODE, {
    label: 'R',
    hljs: 'r',
    exts: ['.r'],
  }),
  group(KIND_CODE, {
    label: 'Julia',
    hljs: 'julia',
    exts: ['.jl'],
  }),
  group(KIND_CODE, {
    label: 'Go',
    hljs: 'go',
    exts: ['.go'],
  }),
  group(KIND_CODE, {
    label: 'Rust',
    hljs: 'rust',
    exts: ['.rs'],
  }),
  group(KIND_CODE, {
    label: 'Zig',
    hljs: '',
    exts: ['.zig'],
  }),
  group(KIND_CODE, {
    label: 'Nim',
    hljs: 'nim',
    exts: ['.nim'],
  }),
  group(KIND_CODE, {
    label: 'Java',
    hljs: 'java',
    exts: ['.java'],
  }),
  group(KIND_CODE, {
    label: 'C',
    hljs: 'c',
    exts: ['.c', '.h'],
  }),
  group(KIND_CODE, {
    label: 'C++',
    hljs: 'cpp',
    exts: ['.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx', '.ino'],
  }),
  group(KIND_CODE, {
    label: 'C#',
    hljs: 'csharp',
    exts: ['.cs'],
  }),
  group(KIND_CODE, {
    label: 'Visual Basic',
    hljs: 'vbnet',
    exts: ['.vb', '.bas'],
  }),
  group(KIND_CODE, {
    label: 'Pascal',
    hljs: 'delphi',
    exts: ['.pas', '.dpr'],
  }),
  group(KIND_CODE, {
    label: 'Fortran',
    hljs: 'fortran',
    exts: ['.f', '.f90', '.f95', '.f03'],
  }),
  group(KIND_CODE, {
    label: '汇编',
    hljs: 'x86asm',
    exts: ['.asm', '.s'],
  }),
  group(KIND_CODE, {
    label: 'Verilog',
    hljs: 'verilog',
    exts: ['.v', '.sv', '.svh', '.vhd', '.vhdl'],
  }),
  group(KIND_CODE, {
    label: 'Solidity',
    hljs: '',
    exts: ['.sol'],
  }),
  group(KIND_CODE, {
    label: 'SQL',
    hljs: 'sql',
    exts: ['.sql', '.psql', '.plsql'],
  }),
  group(KIND_CODE, {
    label: 'GraphQL',
    hljs: 'graphql',
    exts: ['.graphql', '.gql'],
  }),
  group(KIND_CODE, {
    label: 'Protobuf',
    hljs: 'protobuf',
    exts: ['.proto', '.thrift'],
  }),
  group(KIND_CODE, {
    label: 'Ruby',
    hljs: 'ruby',
    exts: ['.rb', '.rake', '.gemspec'],
  }),
  group(KIND_CODE, {
    label: 'PHP',
    hljs: 'php',
    exts: ['.php', '.phtml'],
  }),
  group(KIND_CODE, {
    label: 'Lua',
    hljs: 'lua',
    exts: ['.lua'],
  }),
  group(KIND_CODE, {
    label: 'Perl',
    hljs: 'perl',
    exts: ['.pl', '.pm', '.t'],
  }),
  group(KIND_CODE, {
    label: 'Tcl',
    hljs: 'tcl',
    exts: ['.tcl'],
  }),
  group(KIND_CODE, {
    label: 'Shell',
    hljs: 'bash',
    exts: ['.sh', '.bash', '.zsh', '.fish', '.ksh', '.zshrc'],
  }),
  group(KIND_CODE, {
    label: 'PowerShell',
    hljs: 'powershell',
    exts: ['.ps1', '.psm1', '.psd1'],
  }),
  group(KIND_CODE, {
    label: '批处理',
    hljs: 'dos',
    // Executed by Windows on double-click; must never become the handler.
    associate: false,
    exts: ['.bat', '.cmd'],
  }),

  /* ---------------- build, infra, docs ---------------- */
  group(KIND_CODE, {
    label: 'Makefile',
    hljs: 'makefile',
    exts: ['.mk', '.mak', '.make'],
  }),
  group(KIND_CODE, {
    label: 'CMake',
    hljs: 'cmake',
    exts: ['.cmake'],
  }),
  group(KIND_CODE, {
    label: 'Dockerfile',
    hljs: 'dockerfile',
    exts: ['.dockerfile'],
  }),
  group(KIND_CODE, {
    label: 'Nginx',
    hljs: 'nginx',
    exts: ['.nginx'],
  }),
  group(KIND_CODE, {
    label: 'Terraform',
    hljs: 'ini',
    exts: ['.tf', '.tfvars', '.hcl'],
  }),
  group(KIND_CODE, {
    label: 'Diff',
    hljs: 'diff',
    exts: ['.diff', '.patch'],
  }),
  group(KIND_CODE, {
    label: 'LaTeX',
    hljs: 'latex',
    exts: ['.tex', '.sty', '.cls', '.bib'],
  }),
  group(KIND_CODE, {
    label: 'reStructuredText',
    exts: ['.rst'],
  }),
  group(KIND_CODE, {
    label: 'AsciiDoc',
    exts: ['.adoc', '.asciidoc'],
  }),
  group(KIND_CODE, {
    label: 'Org',
    exts: ['.org'],
  }),
  group(KIND_CODE, {
    label: 'Wiki',
    exts: ['.wiki', '.mediawiki', '.textile'],
  }),
  group(KIND_CODE, {
    label: 'Man page',
    hljs: 'markdown',
    exts: ['.man', '.1', '.2', '.3', '.5', '.8'],
  }),

  /* ---------------- executable: viewable, never bound ---------------- */
  // Windows runs these on double-click. Rebinding them would stop scripts from
  // working, so they are viewable through the dialog or a drag but never
  // registered as a default handler.
  group(KIND_CODE, {
    label: 'VBScript',
    hljs: 'vbscript',
    associate: false,
    exts: ['.vbs', '.vbe', '.wsf'],
  }),
  group(KIND_CODE, {
    label: 'Python 脚本',
    hljs: 'python',
    cm: 'python',
    associate: false,
    exts: ['.pyw'],
  }),
  group(KIND_CODE, {
    label: '注册表',
    hljs: 'ini',
    associate: false,
    exts: ['.reg'],
  }),
  // Belong to the browser and the image viewer.
  group(KIND_CODE, {
    label: 'HTML',
    hljs: 'xml',
    cm: 'html',
    associate: false,
    exts: ['.html', '.htm', '.xhtml'],
  }),
  group(KIND_CODE, {
    label: 'SVG',
    hljs: 'xml',
    cm: 'html',
    associate: false,
    exts: ['.svg'],
  }),
];

/** Flattened, one entry per extension. */
const FORMATS = [];
for (const entry of GROUPS) {
  for (const ext of entry.exts) {
    FORMATS.push({
      ext: ext.toLowerCase(),
      kind: entry.kind,
      label: entry.label,
      hljs: entry.hljs,
      cm: entry.cm,
      associate: entry.associate,
    });
  }
}

/** Lookup table built once; keys are lower-case with the leading dot. */
const BY_EXTENSION = new Map();
for (const format of FORMATS) {
  if (BY_EXTENSION.has(format.ext)) {
    throw new Error(`duplicate extension in FORMATS: ${format.ext}`);
  }
  BY_EXTENSION.set(format.ext, format);
}

/**
 * Names matched whole.
 *
 * Dotfiles belong here rather than in the extension table: extensionOf() reports
 * no extension for ".gitignore" (the leading dot is part of the name, not a
 * separator), so an entry keyed on the extension would never match.
 */
const FILE_KIND_CODE = { kind: KIND_CODE, cm: 'plain', associate: false };
const FILE_KIND_TEXT = { kind: KIND_TEXT, cm: 'plain', hljs: '', associate: false };

function filenameEntry(name, ext, label, hljs, kind = FILE_KIND_CODE) {
  return [
    name,
    { ext, kind: kind.kind, label, hljs: hljs || '', cm: kind.cm, associate: kind.associate },
  ];
}

const BY_FILENAME = new Map([
  filenameEntry('dockerfile', '.dockerfile', 'Dockerfile', 'dockerfile'),
  filenameEntry('makefile', '.makefile', 'Makefile', 'makefile'),
  filenameEntry('makefile.am', '.mk', 'Makefile', 'makefile'),
  filenameEntry('cmakelists.txt', '.cmake', 'CMake', 'cmake'),
  filenameEntry('readme', '.md', 'Markdown', 'markdown', {
    kind: KIND_MARKDOWN,
    cm: 'markdown',
    associate: false,
  }),
  filenameEntry('license', '.txt', '文本', '', FILE_KIND_TEXT),
  filenameEntry('licence', '.txt', '文本', '', FILE_KIND_TEXT),
  filenameEntry('changelog', '.md', 'Markdown', 'markdown', {
    kind: KIND_MARKDOWN,
    cm: 'markdown',
    associate: false,
  }),
  // Dotfiles: configuration, all shown as INI-ish key/value text.
  ...['.env', '.env.local', '.env.example', '.gitignore', '.gitattributes', '.gitmodules',
    '.gitconfig', '.npmrc', '.nvmrc', '.yarnrc', '.dockerignore', '.editorconfig',
    '.htaccess', '.tool-versions', '.python-version', '.ruby-version', '.prettierrc',
    '.eslintrc', '.babelrc', '.stylelintrc', '.npmignore', '.ignore', '.mailmap',
  ].map((name) => filenameEntry(name, name, '配置文件', 'ini')),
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

  // Whole names win over extensions: CMakeLists.txt is CMake, not plain text.
  const base = filePath.replace(/\\/g, '/').split('/').pop().toLowerCase();
  const byName = BY_FILENAME.get(base);
  if (byName) return byName;

  return BY_EXTENSION.get(extensionOf(filePath)) || null;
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
    const progId = `peek.${format.kind[0].toUpperCase()}${format.kind.slice(1)}`;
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
  GROUPS,
  formatFor,
  isSupported,
  isMarkdown,
  supportedExtensions,
  associationGroups,
  extensionOf,
};
