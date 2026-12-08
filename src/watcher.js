'use strict';
/**
 * Detects changes made to a file by something other than this app.
 *
 * Uses fs.watchFile (stat polling) rather than fs.watch: fs.watch on Windows
 * reports a change for our own save as well, misses rapid successive writes, and
 * stops firing entirely once the file is replaced by rename - which is exactly
 * what an atomic save does. Polling costs one stat per open tab per interval and
 * is the only variant that behaves predictably here.
 */

const fs = require('node:fs');

const POLL_INTERVAL_MS = 700;

class FileWatcher {
  /**
   * @param {(event: {path: string, mtimeMs: number, size: number}) => void} onChange
   */
  constructor(onChange, { interval = POLL_INTERVAL_MS } = {}) {
    this.onChange = onChange;
    this.interval = interval;
    /** @type {Map<string, {mtimeMs: number, size: number}>} */
    this.seen = new Map();
    /** @type {Map<string, (curr: fs.Stats, prev: fs.Stats) => void>} */
    this.listeners = new Map();
  }

  /**
   * Records the current on-disk state so the next poll does not report it as an
   * external change. Called right after we read or write a file ourselves.
   */
  seed(filePath, stat) {
    let mtimeMs = stat && stat.mtimeMs;
    let size = stat && stat.size;
    if (mtimeMs === undefined) {
      try {
        const s = fs.statSync(filePath);
        mtimeMs = s.mtimeMs;
        size = s.size;
      } catch {
        mtimeMs = 0;
        size = 0;
      }
    }
    this.seen.set(filePath, { mtimeMs, size });
  }

  watch(filePath) {
    if (this.listeners.has(filePath)) return;

    const listener = (curr, prev) => {
      const last = this.seen.get(filePath);
      const mtimeMs = curr.mtimeMs || 0;
      const size = curr.size || 0;

      if (last && last.mtimeMs === mtimeMs && last.size === size) return;

      this.seen.set(filePath, { mtimeMs, size });

      // mtime 0 means the file is gone; the renderer decides what to do about it.
      this.onChange({ path: filePath, mtimeMs, size, removed: mtimeMs === 0 });
    };

    fs.watchFile(filePath, { interval: this.interval, persistent: false }, listener);
    this.listeners.set(filePath, listener);
  }

  unwatch(filePath) {
    const listener = this.listeners.get(filePath);
    if (!listener) return;
    fs.unwatchFile(filePath, listener);
    this.listeners.delete(filePath);
    this.seen.delete(filePath);
  }

  dispose() {
    for (const filePath of Array.from(this.listeners.keys())) this.unwatch(filePath);
  }
}

module.exports = { FileWatcher, POLL_INTERVAL_MS };
