# Project rules

## Language of code comments: English only

All code comments in this repository MUST be written in English.

- Applies to: `.js`, `.css`, `.html`, `.vbs`, `.cmd`, `.sh`, `.json`, `.yml`, `.yaml`,
  `.npmrc` and any other source or script file.
- Chinese is NOT allowed in comments — not in line comments, block comments, JSDoc, CSS
  comments, HTML comments, or `rem` / `'` comment lines in batch and VBScript files.
- If a comment is not worth writing in English, delete it instead of leaving it in Chinese.
- Prefer no comment over a restatement of the code. Keep comments that explain *why*,
  gotchas, and non-obvious constraints.

## Chinese IS allowed (and expected) outside comments

These stay in Chinese and must NOT be translated:

- User-facing UI text: labels, buttons, placeholders, dialog copy, status messages.
- Error messages shown to the user.
- Test output labels (the strings passed to `check(...)` / `console.log` in tests).
- Documentation: `README.md` and other `*.md` files.
- Data fixtures whose content is meant to be Chinese.

## Why

Mixing Chinese comments into source files has already caused real breakage in this
workspace:

- A `.cmd` launcher written as UTF-8 with Chinese `rem` lines: `cmd.exe` reads `.cmd`
  files as ANSI/GBK on Chinese Windows, so the Chinese bytes corrupted parsing and the
  script failed with `'LECTRON_ENABLE_LOGGING' is not recognized`.
- An `.npmrc` with Chinese comments silently swallowed the following
  `node-linker=hoisted` line, because pnpm decoded it as GBK.

ASCII-only source files cannot suffer from this class of bug. UI strings are handled by
the renderer, which is UTF-8 throughout, so they are safe to keep in Chinese.

## Enforcement

`test/no-chinese-comments.js` scans the repository and fails if any comment line contains
Han characters. It runs as part of `pnpm test`.

## Architecture rules

- The renderer never touches the filesystem. Every file operation goes through
  `window.mdbox` (see `preload.js`) and is implemented in `main.js` or `src/`.
- `nodeIntegration` stays off, `contextIsolation` and `sandbox` stay on.
- Rendered markdown is always sanitized with DOMPurify before it reaches the DOM.
- `src/` modules must not require `electron`; they are unit-tested under plain node.
- `ELECTRON_RUN_AS_NODE` must never be set when launching; it makes
  `require('electron')` return a path string instead of the API. Both launchers clear it.
