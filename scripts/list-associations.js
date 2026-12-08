'use strict';

// Prints the extensions that may be bound as default handlers, grouped by the
// ProgID they belong to. scripts/set-file-association.ps1 reads this so the
// extension list lives only in src/formats.js.
//
// Output: JSON on stdout, one object:
//   { "progIds": [ { "progId": "mdbox.Markdown", "kind": "markdown",
//                    "extensions": [".md", ".markdown"] } ] }

const formats = require('../src/formats');

const groups = formats.associationGroups().map((group) => ({
  progId: group.progId,
  kind: group.kind,
  extensions: group.extensions,
}));

process.stdout.write(JSON.stringify({ progIds: groups }, null, 2));
