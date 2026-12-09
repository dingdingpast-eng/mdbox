/**
 * CodeMirror 6 editor setup.
 *
 * All colours come from CSS custom properties, so the light/dark switch is a
 * single attribute change on <html> instead of rebuilding the editor state.
 */

import {
  EditorState,
  Compartment,
  Transaction,
  StateEffect,
  StateField,
  RangeSetBuilder,
} from '@codemirror/state';
import {
  EditorView,
  Decoration,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  HighlightStyle,
} from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { yaml } from '@codemirror/lang-yaml';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { python } from '@codemirror/lang-python';
import { searchKeymap, highlightSelectionMatches, openSearchPanel } from '@codemirror/search';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';

import { findPositions } from './find.js';

const highlightStyle = HighlightStyle.define([
  // Markdown tokens
  { tag: tags.heading1, fontSize: '1.45em', fontWeight: '700', lineHeight: '1.3' },
  { tag: tags.heading2, fontSize: '1.3em', fontWeight: '700', lineHeight: '1.3' },
  { tag: tags.heading3, fontSize: '1.18em', fontWeight: '700', lineHeight: '1.3' },
  { tag: tags.heading4, fontSize: '1.08em', fontWeight: '700' },
  { tag: tags.heading5, fontWeight: '700' },
  { tag: tags.heading6, fontWeight: '700' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.link, color: 'var(--accent)', textDecoration: 'underline' },
  { tag: tags.url, color: 'var(--accent-muted)' },
  { tag: tags.monospace, color: 'var(--code-fg)', fontFamily: 'var(--font-mono)' },
  { tag: tags.quote, color: 'var(--text-muted)', fontStyle: 'italic' },
  { tag: tags.meta, color: 'var(--text-muted)' },
  { tag: tags.processingInstruction, color: 'var(--text-muted)' },
  { tag: tags.contentSeparator, color: 'var(--text-muted)' },
  { tag: tags.list, color: 'var(--accent)' },

  // Code tokens. Without these a .json or .js file opens with no colour at all,
  // because a HighlightStyle only emits a class for tags it has a rule for.
  // Colours reuse the --hl-* variables so the editor and the preview agree.
  { tag: tags.keyword, color: 'var(--hl-keyword)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--hl-string)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--hl-number)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--hl-comment)', fontStyle: 'italic' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--hl-attr)' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--hl-type)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--hl-function)' },
  { tag: tags.definition(tags.variableName), color: 'var(--text)' },
  { tag: tags.variableName, color: 'var(--text)' },
  { tag: tags.operator, color: 'var(--hl-keyword)' },
  { tag: [tags.punctuation, tags.bracket, tags.separator], color: 'var(--text-muted)' },
  { tag: tags.regexp, color: 'var(--hl-string)' },
  { tag: tags.tagName, color: 'var(--hl-keyword)' },
  { tag: tags.invalid, color: 'var(--danger)' },
]);

const baseTheme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: 'var(--editor-font-size)',
    backgroundColor: 'var(--bg)',
    color: 'var(--text)',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    lineHeight: '1.7',
  },
  '.cm-content': {
    padding: '16px 0 40vh',
    caretColor: 'var(--accent)',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--bg-subtle)',
    color: 'var(--text-faint)',
    border: 'none',
    paddingRight: '4px',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--bg-active)',
    color: 'var(--text-muted)',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--bg-active)',
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--selection)',
  },
  '.cm-selectionMatch': {
    backgroundColor: 'var(--selection-match)',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--accent)',
  },
  '.cm-searchMatch': {
    backgroundColor: 'var(--selection-match)',
  },
  '.cm-panels': {
    backgroundColor: 'var(--bg-subtle)',
    color: 'var(--text)',
  },
  '.cm-panels.cm-panels-top': {
    borderBottom: '1px solid var(--border)',
  },
  '.cm-textfield': {
    backgroundColor: 'var(--bg)',
    color: 'var(--text)',
    border: '1px solid var(--border)',
    borderRadius: '4px',
    padding: '2px 6px',
  },
  '.cm-button': {
    backgroundColor: 'var(--bg-active)',
    color: 'var(--text)',
    backgroundImage: 'none',
    border: '1px solid var(--border)',
    borderRadius: '4px',
  },
});

/**
 * Maps a format's cm key (see src/formats.js) to a CodeMirror language
 * extension. Anything unrecognised falls back to plain text.
 */
function languageExtension(key) {
  switch (key) {
    case 'markdown':
      return markdown({ base: markdownLanguage, addKeymap: true });
    case 'javascript':
      return javascript({ jsx: true, typescript: false });
    case 'json':
      return json();
    case 'yaml':
      return yaml();
    case 'css':
      return css();
    case 'html':
      return html();
    case 'python':
      return python();
    default:
      return [];
  }
}

/**
 * Find highlighting inside the editor.
 *
 * CodeMirror's own search extension would do this, but it tracks a "current
 * match" through its own panel state, which this app never opens. Owning the
 * decorations keeps the editor visually identical to reading mode: every match
 * highlighted, the active one in the accent colour.
 */
const setFindState = StateEffect.define();

// A very large file would otherwise pay for thousands of decorations on every
// keystroke, and nobody scrolls through that many hits anyway.
const MAX_FIND_MATCHES = 5000;

function buildFindDecorations(doc, query, activeIndex) {
  const builder = new RangeSetBuilder();
  const positions = findPositions(doc.toString(), query, MAX_FIND_MATCHES);

  positions.forEach((position, index) => {
    builder.add(
      position.from,
      position.to,
      Decoration.mark({ class: index === activeIndex ? 'cm-ycnt-find-active' : 'cm-ycnt-find' }),
    );
  });

  return builder.finish();
}

const findHighlightField = StateField.define({
  create: () => ({ query: '', activeIndex: 0, decorations: Decoration.none }),

  update(value, tr) {
    let query = value.query;
    let activeIndex = value.activeIndex;
    let needsRebuild = tr.docChanged;

    for (const effect of tr.effects) {
      if (effect.is(setFindState)) {
        query = effect.value.query || '';
        activeIndex = effect.value.activeIndex || 0;
        needsRebuild = true;
      }
    }

    if (!needsRebuild) return value;
    if (!query) return { query: '', activeIndex: 0, decorations: Decoration.none };

    return {
      query,
      activeIndex,
      decorations: buildFindDecorations(tr.state.doc, query, activeIndex),
    };
  },

  provide: (field) => EditorView.decorations.from(field, (value) => value.decorations),
});

/**
 * @param {object} options
 * @param {HTMLElement} options.parent container element
 * @param {string} [options.doc] initial text
 * @param {string} [options.language] initial language key (see src/formats.js)
 * @param {(text: string) => void} [options.onChange]
 * @param {(pos: {line: number, col: number, selected: number}) => void} [options.onCursor]
 * @param {() => void} [options.onSaveRequested] fired on Ctrl+S from inside the editor
 */
export function createEditor({
  parent,
  doc = '',
  language = 'markdown',
  onChange,
  onCursor,
  onSaveRequested,
} = {}) {
  // Language is swapped per file, so it has to live in a compartment rather
  // than in the initial extension list.
  const languageCompartment = new Compartment();
  const updateListener = EditorView.updateListener.of((update) => {
    if (update.docChanged && onChange) onChange(update.state.doc.toString());
    if ((update.docChanged || update.selectionSet) && onCursor) {
      const head = update.state.selection.main.head;
      const line = update.state.doc.lineAt(head);
      onCursor({
        line: line.number,
        col: head - line.from + 1,
        selected: update.state.selection.main.to - update.state.selection.main.from,
      });
    }
  });

  // Ctrl+S must reach the app instead of CodeMirror's default browser handling.
  const saveKeymap = keymap.of([
    {
      key: 'Mod-s',
      preventDefault: true,
      run: () => {
        if (onSaveRequested) onSaveRequested();
        return true;
      },
    },
  ]);

  const view = new EditorView({
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        findHighlightField,
        EditorView.lineWrapping,
        languageCompartment.of(languageExtension(language)),
        syntaxHighlighting(highlightStyle),
        baseTheme,
        saveKeymap,
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          // Mod-f is dropped from the search keymap: the app owns Ctrl+F and
          // opens its own find bar, which also works in reading mode where this
          // editor is hidden. Leaving the binding in would swallow the key.
          ...searchKeymap.filter((binding) => binding.key !== 'Mod-f'),
          ...historyKeymap,
          ...foldKeymap,
          indentWithTab,
        ]),
        updateListener,
      ],
    }),
    parent,
  });

  return {
    view,

    /**
     * Replaces the whole document for a tab switch.
     *
     * The change is kept out of the undo history: undoing across a tab switch
     * would otherwise splice one file's content into another.
     */
    setDoc(text) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor: 0 },
        scrollIntoView: true,
        annotations: Transaction.addToHistory.of(false),
      });
    },

    getDoc() {
      return view.state.doc.toString();
    },

    /** Swaps the syntax mode, e.g. when switching to a .json tab. */
    setLanguage(key) {
      view.dispatch({
        effects: languageCompartment.reconfigure(languageExtension(key)),
      });
    },

    focus() {
      view.focus();
    },

    openSearch() {
      openSearchPanel(view);
    },

    /**
     * Highlights every match of `query`, with the one at `activeIndex` in the
     * accent colour. Pass an empty query to clear.
     */
    setFindHighlights(query, activeIndex = 0) {
      view.dispatch({ effects: setFindState.of({ query, activeIndex }) });
    },

    /**
     * Replaces every case-insensitive occurrence in one transaction, so the
     * whole replace-all is a single undo step.
     *
     * @returns {number} how many replacements were made
     */
    replaceAll(query, replacement) {
      if (!query) return 0;

      const positions = findPositions(view.state.doc.toString(), query);
      if (!positions.length) return 0;

      // One transaction for every replacement, so the whole replace-all is a
      // single undo step rather than N of them.
      view.dispatch({
        changes: positions.map((position) => ({
          from: position.from,
          to: position.to,
          insert: replacement,
        })),
        userEvent: 'input.replace',
        scrollIntoView: true,
      });

      return positions.length;
    },

    undo() {
      undo(view);
    },

    redo() {
      redo(view);
    },

    destroy() {
      view.destroy();
    },
  };
}
