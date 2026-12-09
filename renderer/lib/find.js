/**
 * Find bar: one UI, two search backends.
 *
 * Reading mode renders markdown into the DOM, so there is no document model to
 * ask - the matches have to be located in text nodes. Edit mode has CodeMirror,
 * which already knows how to select and scroll to a position. Sharing one bar
 * between them is the point: previously Ctrl+F only opened CodeMirror's own
 * panel, which in reading mode was invisible (the editor is hidden) and in edit
 * mode was a cramped overlay.
 */

/**
 * Case-insensitive occurrence count in a plain string.
 *
 * Used for the editor backend, where the document is a string and counting is
 * cheaper than asking CodeMirror to enumerate matches.
 */
export function countInText(text, query) {
  return findPositions(text, query).length;
}

/**
 * All case-insensitive match positions of `query` in `text`.
 *
 * Shared by the editor's decorations and its replace-all so that "what counts as
 * a match" is decided in exactly one place.
 *
 * @param {string} text
 * @param {string} query
 * @param {number} [limit] stop after this many matches
 * @returns {{from: number, to: number}[]}
 */
export function findPositions(text, query, limit = Infinity) {
  if (!text || !query) return [];

  const haystack = text.toLowerCase();
  const needle = query.toLowerCase();
  const positions = [];

  let index = haystack.indexOf(needle);
  while (index !== -1 && positions.length < limit) {
    positions.push({ from: index, to: index + needle.length });
    index = haystack.indexOf(needle, index + needle.length);
  }

  return positions;
}

/**
 * All ranges matching `query` inside `root`, in document order.
 *
 * Walks text nodes rather than using innerText so that matches never straddle an
 * element boundary (a match split across two <span>s from the syntax highlighter
 * would otherwise produce a range that cannot be highlighted).
 *
 * @param {Node} root
 * @param {string} query
 * @returns {Range[]}
 */
export function findRanges(root, query) {
  if (!root || !query) return [];

  const needle = query.toLowerCase();
  const ranges = [];
  const doc = root.ownerDocument || root;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  const skipped = new Set(['SCRIPT', 'STYLE']);

  let node = walker.nextNode();
  while (node) {
    if (node.parentElement && skipped.has(node.parentElement.tagName)) {
      node = walker.nextNode();
      continue;
    }

    const text = node.nodeValue || '';
    const haystack = text.toLowerCase();
    let index = haystack.indexOf(needle);

    while (index !== -1) {
      const range = doc.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      ranges.push(range);
      index = haystack.indexOf(needle, index + needle.length);
    }

    node = walker.nextNode();
  }

  return ranges;
}

/**
 * Returns the element to scroll so that `range` is visible.
 *
 * A range can span several elements; the deepest common ancestor is the safest
 * thing to scroll, falling back to the parent element for a single text node.
 */
export function scrollTargetFor(range) {
  if (!range) return null;
  const container = range.commonAncestorContainer;
  if (!container) return null;
  return container.nodeType === Node.TEXT_NODE ? container.parentElement : container;
}

/**
 * Find controller.
 *
 * Owns the query, the current match index and the two backends. The caller
 * supplies callbacks so this module stays free of app state.
 *
 * @param {object} options
 * @param {(index: number, total: number) => void} [options.onCount]
 * @param {(query: string) => void} [options.onQueryChange]
 */
export function createFinder({ onCount, onQueryChange, onHighlight } = {}) {
  let query = '';
  let index = 0;
  let total = 0;
  let ranges = [];
  let backend = 'preview';
  let view = null;
  let previewRoot = null;

  function report() {
    if (onCount) onCount(total === 0 ? 0 : index + 1, total);
    // The editor paints its own decorations, so it needs the same query and
    // active index that reading mode derives from its DOM ranges.
    if (onHighlight) onHighlight({ query, index, total });
  }

  /** Clears every highlight this module has applied. */
  function clearHighlights() {
    if (typeof CSS !== 'undefined' && CSS.highlights) {
      CSS.highlights.delete('ycnt-find');
      CSS.highlights.delete('ycnt-find-active');
    }
  }

  /**
   * Repaints the match highlights.
   *
   * The CSS Custom Highlight API is used instead of wrapping matches in <mark>
   * elements: mutating the rendered markdown would fight with the renderer and
   * would have to be undone before every re-render.
   */
  function paintHighlights() {
    clearHighlights();
    if (typeof CSS === 'undefined' || !CSS.highlights || !ranges.length) return;

    const HighlightCtor = typeof Highlight === 'function' ? Highlight : null;
    if (!HighlightCtor) return;

    try {
      CSS.highlights.set('ycnt-find', new HighlightCtor(...ranges));
      const active = ranges[index];
      if (active) CSS.highlights.set('ycnt-find-active', new HighlightCtor(active));
    } catch {
      // Ranges can go stale if the document changed underneath us; the next
      // search recomputes them.
      clearHighlights();
    }
  }

  function scrollToActive() {
    const range = ranges[index];
    const target = scrollTargetFor(range);
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }

  /** Recomputes matches for the current query in the current backend. */
  function refresh({ keepIndex = false } = {}) {
    const previous = index;

    if (backend === 'editor' && view) {
      total = countInText(view.state.doc.toString(), query);
      ranges = [];
      if (total > 0) {
        index = keepIndex ? Math.min(previous, total - 1) : 0;
      } else {
        index = 0;
      }
    } else {
      ranges = previewRoot ? findRanges(previewRoot, query) : [];
      total = ranges.length;
      index = total > 0 ? (keepIndex ? Math.min(previous, total - 1) : 0) : 0;
      paintHighlights();
    }

    if (total === 0) index = 0;
    report();
  }

  /** Selects the active match in the editor and scrolls it into view. */
  function revealInEditor() {
    if (!view || typeof view.dispatch !== 'function' || total === 0) return;

    const needle = query.toLowerCase();
    const text = view.state.doc.toString().toLowerCase();
    let position = -1;
    let seen = -1;

    // Walk to the nth occurrence; the count is small enough that this is cheap
    // and it avoids keeping a parallel position index in sync with edits.
    while ((position = text.indexOf(needle, position + 1)) !== -1) {
      seen += 1;
      if (seen === index) break;
    }
    if (position === -1) return;

    view.dispatch({
      selection: { anchor: position, head: position + query.length },
      scrollIntoView: true,
    });
  }

  return {
    get query() {
      return query;
    },

    get index() {
      return index;
    },

    get total() {
      return total;
    },

    /** Switches the backend and the container the preview search walks. */
    setContext(next) {
      backend = next.backend === 'editor' ? 'editor' : 'preview';
      view = next.view || null;
      previewRoot = next.previewRoot || null;
      if (query) refresh({ keepIndex: true });
    },

    setQuery(next) {
      query = typeof next === 'string' ? next : '';
      if (onQueryChange) onQueryChange(query);
      refresh();
      if (backend === 'editor') revealInEditor();
      return { index, total };
    },

    next() {
      if (total === 0) return { index: 0, total: 0 };
      index = (index + 1) % total;
      report();
      if (backend === 'editor') revealInEditor();
      else {
        paintHighlights();
        scrollToActive();
      }
      return { index, total };
    },

    previous() {
      if (total === 0) return { index: 0, total: 0 };
      index = (index - 1 + total) % total;
      report();
      if (backend === 'editor') revealInEditor();
      else {
        paintHighlights();
        scrollToActive();
      }
      return { index, total };
    },

    /** Re-runs the current query, e.g. after a re-render or a tab switch. */
    refresh(options) {
      if (query) refresh(options);
      else report();
    },

    clear() {
      query = '';
      index = 0;
      total = 0;
      ranges = [];
      clearHighlights();
      report();
    },
  };
}
