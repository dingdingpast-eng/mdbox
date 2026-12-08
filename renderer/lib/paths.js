/**
 * Pure path helpers for the renderer.
 *
 * The renderer cannot use node:path, so the small amount of path logic it needs
 * lives here. It mirrors the absolute-path rules in src/images.js, which is what
 * the main process uses when serving the peekimg:// scheme.
 */

const IMAGE_SCHEME = 'peekimg';
const IMAGE_HOST = 'local';

// Anything with a scheme, or protocol-relative, is already loadable.
const PASSTHROUGH = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/** Splits on both separators so markdown written on any platform works. */
function splitSegments(value) {
  return value.split(/[\\/]+/).filter((part) => part.length > 0);
}

function dirname(filePath) {
  const normalized = filePath.replace(/\//g, '\\');
  const index = normalized.lastIndexOf('\\');
  if (index <= 0) return normalized.slice(0, index + 1) || '.';
  // Keep the drive root ("C:\") intact.
  if (/^[a-zA-Z]:\\?$/.test(normalized.slice(0, index))) return normalized.slice(0, index + 1);
  return normalized.slice(0, index);
}

function basename(filePath) {
  const parts = splitSegments(filePath);
  return parts.length ? parts[parts.length - 1] : filePath;
}

/**
 * Resolves `relative` against `baseDir`, collapsing "." and ".." segments.
 * Windows drive letters are preserved; the separator follows the base dir.
 */
function resolvePath(baseDir, relative) {
  const base = baseDir.replace(/\//g, '\\');
  const isWindows = /^[a-zA-Z]:/.test(base) || base.includes('\\');
  const sep = isWindows ? '\\' : '/';

  const rel = relative.replace(/[\\/]+/g, sep);
  const drive = /^([a-zA-Z]:)/.exec(base);
  const prefix = drive ? drive[1] : isWindows && base.startsWith('\\\\') ? '\\\\' : '';

  const segments = splitSegments(base.replace(/^[a-zA-Z]:/, '').replace(/^\\\\/, ''));
  for (const part of splitSegments(rel)) {
    if (part === '.') continue;
    if (part === '..') {
      if (segments.length) segments.pop();
      continue;
    }
    segments.push(part);
  }

  return prefix + sep + segments.join(sep);
}

function isAbsolutePath(value) {
  return /^[a-zA-Z]:[\\/]/.test(value) || value.startsWith('\\\\') || value.startsWith('/');
}

/**
 * Turns a markdown image reference into an peekimg:// URL.
 *
 * @param {string} docPath absolute path of the markdown file
 * @param {string} src the raw src attribute
 * @returns {string|null} URL to use, or null to leave the src untouched
 */
function imageUrl(docPath, src) {
  if (!src || typeof src !== 'string') return null;
  const raw = src.trim();
  if (!raw) return null;

  // Order matters: "C:\..." would otherwise match the scheme test below, because
  // a drive letter looks exactly like a one-letter URI scheme. Protocol-relative
  // "//host/x" is checked before the absolute test for the same reason.
  let target = raw;
  if (/^file:\/\//i.test(target)) {
    try {
      target = decodeURIComponent(target.replace(/^file:\/\/\/?/i, ''));
    } catch {
      return null;
    }
  } else if (target.startsWith('//')) {
    return null;
  } else if (!isAbsolutePath(target) && PASSTHROUGH.test(target)) {
    return null;
  }

  let absolute;
  if (isAbsolutePath(target)) absolute = target.replace(/\//g, '\\');
  else if (docPath) absolute = resolvePath(dirname(docPath), target);
  else return null;

  return `${IMAGE_SCHEME}://${IMAGE_HOST}/${encodeKey(absolute)}`;
}

function encodeKey(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export { dirname, basename, resolvePath, isAbsolutePath, imageUrl, encodeKey, IMAGE_SCHEME };
