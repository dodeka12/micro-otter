# Changes since version 1.50.0

## New Features

- **The node reference is generated** — `npm run generate:node-reference` writes
  `docs/dev/nodes/generated/`, one page per node package plus an index, listing every shipped type with
  its connector index, its controls and a complete default control-values map that can be copied into a
  document. `npm run check:node-reference` fails the build when the pages and the definitions disagree.
- **`npm run validate:collection-json -- <file>`** — reads a collection document with the real loader
  and names every problem in it: an unknown node type, a connection to a node that does not exist, a
  connector index outside the node's ports, a control key the type does not declare, a target the
  shipped tree does not define. It prints `ok` and exits zero on a sound document, and lists every
  problem it found, exiting non-zero, on a broken one.
- **A hand-authoring page and an agent skill** — `docs/dev/nodes/graph-json-format.md` documents the
  document a demo, a fixture or a bug reproduction is written in, with a complete two-node example that
  the test suite loads, so the page cannot drift from the format. The `graph-json` skill carries the
  same procedure for an agent, with the envelope, the minimal node and the connector indices as
  references.

## Breaking Changes

- **A document written by this version needs this version or later** — a node now stores nine keys
  instead of a full snapshot: identity, type, user name, position, width, collapsed flag, control
  values and input defaults. Everything a node draws or validates — ports, controls, title, icon,
  colour, height — is rebuilt from the node definition on load. An older build reading such a document
  sees nodes without ports, so a document that is meant to be opened by an older release has to be
  saved by that release.

## Bug Fixes

- **A node whose package is missing now says so** — a type the lookup cannot resolve loads as a
  placeholder that carries the missing-type message instead of inventing ports, and both the transpiler
  and the deploy validation refuse it with an error naming the type and the node, instead of failing
  later in the generated code.
- **Loading a document no longer bumps its version** — hydration is silent: it emits no graph event and
  never marks a collection dirty, so a clean document keeps its version across a reload instead of
  being rewritten because a node package's definition changed.

## Refactor

- **The minimal node record and the hydration invariant** — `NodeData` writes the nine authored keys,
  and every materialisation path (`Collection.fromData()`, `NodeGraph.addNode()`, `restoreNode()`,
  `addGraph()`, the installation of a definition lookup) hydrates from the definition before an
  observer sees the node. The shipped demo documents are generated through the same writer, so they
  carry the minimal shape as well.
