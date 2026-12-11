'use strict';
/**
 * Local image handling.
 *
 * A markdown preview loads images through <img src>, and Chromium refuses to
 * fetch file:// URLs from a page served over another scheme. The usual shortcut
 * is to disable webSecurity, which turns the renderer into an open door for any
 * injected HTML. Instead a custom ycntimg:// scheme is registered and only image
 * extensions are served through it.
 */

const path = require('node:path');

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
};

const SCHEME = 'ycntimg';
const HOST = 'local';

// Schemes that are already resolvable by the renderer without our help.
const PASSTHROUGH = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * Resolves a markdown image reference against the document that contains it.
 *
 * @param {string} docPath absolute path of the .md file
 * @param {string} src the raw src attribute
 * @returns {string|null} absolute path, or null when it should be left alone
 */
function resolveImagePath(docPath, src) {
  if (!src || typeof src !== 'string') return null;

  const raw = src.trim();
  if (!raw) return null;

  let target = raw;
  if (/^file:\/\//i.test(target)) {
    try {
      target = decodeURIComponent(new URL(target).pathname.replace(/^\//, ''));
    } catch {
      return null;
    }
  }

  // Windows drive letters and UNC paths must not be treated as URIs: "C:\x"
  // matches the scheme pattern below, so the absolute check has to come first.
  // Protocol-relative "//host/x" is a URI, not a POSIX absolute path.
  if (target.startsWith('//') && !target.startsWith('\\\\')) return null;

  const isWindowsAbsolute = /^[a-zA-Z]:[\\/]/.test(target) || target.startsWith('\\\\');
  const isPosixAbsolute = target.startsWith('/') && !isWindowsAbsolute;

  if (isWindowsAbsolute || isPosixAbsolute) return path.normalize(target);

  // Everything else with a scheme (http:, data:, ycntimg:) is already loadable.
  if (PASSTHROUGH.test(target)) return null;

  if (!docPath) return null;

  return path.resolve(path.dirname(docPath), target);
}

function encodeImageKey(absolutePath) {
  return Buffer.from(absolutePath, 'utf8').toString('base64url');
}

function decodeImageKey(key) {
  if (!key || typeof key !== 'string') return null;
  try {
    const decoded = Buffer.from(key, 'base64url').toString('utf8');
    // A decoded key has to look like a path; anything else is a bad request.
    if (!decoded || decoded.includes('\u0000')) return null;
    return path.normalize(decoded);
  } catch {
    return null;
  }
}

function imageUrl(absolutePath) {
  return `${SCHEME}://${HOST}/${encodeImageKey(absolutePath)}`;
}

function mimeFor(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || null;
}

/**
 * Turns an incoming ycntimg:// request URL into an absolute path.
 *
 * Lives here rather than in main.js so the scheme's URL format is described in
 * one place, and so the malformed-input path can be tested without electron.
 *
 * @param {string} requestUrl
 * @returns {string|null} absolute path, or null when the URL cannot be decoded
 */
function requestPath(requestUrl) {
  if (typeof requestUrl !== 'string' || !requestUrl) return null;

  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${SCHEME}:`) return null;

  // decodeURIComponent throws on a malformed escape such as "%zz". A broken
  // image reference has to come back as a bad request, not as an exception
  // escaping the protocol handler.
  let key;
  try {
    key = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  } catch {
    return null;
  }

  return decodeImageKey(key);
}

module.exports = {
  MIME,
  SCHEME,
  HOST,
  resolveImagePath,
  encodeImageKey,
  decodeImageKey,
  imageUrl,
  mimeFor,
  requestPath,
};
