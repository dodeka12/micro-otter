# Demo collections

A demo collection is an exported collection that ships inside the app, so a new user can open a
working program instead of an empty canvas. This page describes the folder the demos live in, the
catalogue the shelf is built from, the contract a demo document must meet, and what an insert
writes.

## Where the demos live

```
device/
├── manifest.json                 # graphsPath: "graphs"
└── graphs/
    └── demo/
        ├── catalog.json          # generated list of demo files — never hand-edited
        └── <demo-name>.json      # one exported collection per demo
```

The demo folder is the only thing under the graphs root: the repository ships no graph samples and no
copyable non-format, so an author has one shape to imitate — a real export.

The whole `device` tree is copied into every bundle, so adding a demo file adds it to the app; there
is no second registry to update. `catalog.json` is generated from the folder by
`npm run generate:demo-catalog` (`tools/generate-demo-catalog.mjs`) and checked in, so the app reads
one document instead of probing a directory it cannot list over HTTP.

The inserter does not hard-code that path: it reads `manifest.json` → `graphsPath` (falling back to
`graphs` when the manifest is missing or unusable) and loads
`/device/<graphsPath>/demo/catalog.json`. A build that renames the graphs folder keeps working.

## The catalogue

```json
{
    "schemaVersion": 2,
    "starter": "welcome.json",
    "demos": ["welcome.json"]
}
```

| Field | Meaning |
|-------|---------|
| `schemaVersion` | `2`. The parser understands only this shape; anything else reads as an empty catalogue. |
| `starter` | File the first-run welcome dialog offers, or `null`. The generator picks `welcome.json`, otherwise the first demo in alphabetical order, otherwise `null`. |
| `demos` | Demo file names, sorted. Each must be a plain sibling `.json` name. |

What the catalogue deliberately does **not** carry is any presentation text. A demo's title, tags,
author and licence are its own Collection Settings, written once by its author in the app and read
back from the document, so there is no second description that can drift away from the demo it
describes.

`parseDemoCatalog()` never throws. It drops a name that is not a plain sibling `.json` name (no path
separator, no `..`, no absolute path) or a repeat of one already listed, reports it as a problem, and
resolves a `starter` that names no listed demo to `null` — a welcome dialog with nothing to offer is
still a working app.

## Adding a demo

1. Build the collection, on the target and runtime the demo is for. The app is the natural place for a
   human to do it; the document may also be written by hand from
   [graph-json-format.md](../nodes/graph-json-format.md) and the generated node reference, which is what
   an agent does and what an author without the hardware has to do.
2. Export it: hamburger menu → **Collection → Export Collection as JSON**.
3. Save the file into `src/micro_otter/nodes/device/graphs/demo/` under the name it will keep.
   Neither the file name nor the collection title is translated; see the limitation below.
4. Fill in Collection Settings — description, tags, author, licence, licence URL — because that is
   what the shelf shows.
5. Run `npm run generate:demo-documents` and `npm run generate:demo-catalog`. The first rewrites every
   demo document through the real loader and writer, so the committed file carries the current stored
   shape (the nine node keys, no definition snapshot, `history: null`) whatever build exported it; the
   second rebuilds the catalogue.
6. Run `npm run test:node`. The library test re-reads the folder and fails if the committed catalogue
   and the folder disagree.
7. Start the app (`uv run micro-otter serve`), choose **Browse Demos** at the top of the hamburger
   menu, and insert the new demo to see it as a user would.

Two rules keep demos maintainable:

- **A demo built in the app is the version to trust.** A human author builds the collection in the
  app, sees it on the canvas and exports it; a document edited afterwards is a different program from
  the one the app showed. A demo the app cannot build for you — one written by an agent from the
  format and the node reference, or one for hardware the author does not have — may be written as
  JSON directly. The steps above are then what stands in for the app: the validator reads the
  document, the writer normalises it, and the demo ships without `verifiedRun` until somebody has run
  it on a device.
- **Never rename a node or graph id.** A placed function-call node's type id is
  `function_graph.<graphId>`; renaming the graph leaves the call dangling.

## The demo-document contract

A demo document *is* `Collection.toData()`, written with a trailing `history: null`. It is a normal
collection document in the current stored shape — see
[graph-json-format.md](../nodes/graph-json-format.md) — and `npm run generate:demo-documents` keeps it
that way. The inserter checks the parts a broken file would silently damage:

| Rule | Why it is checked |
|------|-------------------|
| `graphs` is a non-empty list, `activeGraphIdx` is in range | the collection has to open on a real graph |
| graph ids and node ids are unique | the deserialiser drops a duplicate wholesale |
| every connection names nodes of its own graph | `Collection.fromData()` silently drops an unknown end, which would insert a graph with missing wires |
| `targetId` and `deviceRuntimeId` are non-empty | the compatibility gate has nothing to probe otherwise |

Node *types* are not checked at parse time: whether a type resolves is a property of the loaded
runtime, which `checkDemoCompatibility()` decides.

The demo's `metadata` block is normalised at parse time by `normalizeCollectionMetadata()`, so the
shelf and the inserted copy read one already-sanitised block; a document without a usable block
reads as the empty block rather than being refused.

## What an insert writes

The insert builds the record as data and loads it through `Collection.fromDataWithRepair()` — the
same reader an import uses — so a demo inherits whatever migration that reader performs.

| Field | Value |
|-------|-------|
| `id` | a fresh collection id |
| `title` | the demo's own title, or the humanised file name (`weather-board.json` → `Weather board`) when the author left it empty |
| `version` | the clean `0.0.0` a new collection starts at |
| `history` | dropped — an undo stack belongs to the collection it was recorded in |
| `verifiedRun` | dropped — the record is the author's evidence about their own machine, and a demo claiming a successful run would have the app vouch for code nobody ran |
| `metadata` | the demo's own description, tags, author, licence and licence URL, with `source` replaced by the localised provenance note |

Graph ids and node type ids pass through untouched. A demo never overwrites an existing collection:
a taken title gets a counter (`Basics`, `Basics (2)`), computed at insert time from the titles the
manager holds.

Nothing is written before every check has passed, so a refused insert leaves no collection behind.

## The compatibility gate

`checkDemoCompatibility()` decides whether the loaded runtime can host the demo, from the data alone
— there is no app-version field:

| Code | Meaning |
|------|---------|
| `runtime-missing` | the runtime the demo was authored for is not loaded |
| `target-missing` | the loaded runtime does not offer the demo's target |
| `node-type-missing` | a node type in one of the graphs does not resolve |
| `document-invalid` | the file could not be fetched or parsed (raised by the inserter, not the check) |

The connected board plays no part in the verdict: `target-missing` is about the loaded runtime's
target catalogue, not about the firmware on a plugged-in device. A demo the flashed image cannot run
can still be inserted; the pairing is refused when it is deployed.

A blocked demo still gets a shelf row — greyed out, with the reason in the Status column — so a
missing runtime never hides what the build ships.

## The picker and the welcome dialog

`Workspace.listDemoCollections()` returns one row per catalogue file, in catalogue order, with the
compatibility verdict of that file. `Workspace.openDemoPicker()` shows
[`DemoCollectionPickerDialogView`](../view-system/demo-collection-picker-dialog.md) and inserts the
file the user chose; a refusal is reported in the error dialog with the same issue table the Status
column uses.

An insert ends by activating the collection through `Workspace.setActiveCollectionId()`, so the graph
canvas switches to the demo, the title bar names it, and `activeCollectionId` is persisted with the
workspace config — the demo survives a reload. The activation has to happen on the workspace: the
inserter writes through the `CollectionManager`, whose events only the manager-side consumers watch,
while the canvas and the title bar listen on the workspace's `activeCollectionChanged`. A failing
activation is not a failed insert: the collection is already saved, so the failure is logged as
`demo-activation-failed` (warn) and the insert still resolves.

`Workspace.showFirstRunWelcome()` offers the `starter` demo once per `major.minor` app version, and
remembers the version it was offered for in the workspace config key `demoWelcomeVersion`. Patch
releases do not re-show it. Startup never waits on the dialog: the call is fire-and-forget with a
`catch`, and every failure is logged instead of thrown.

## The authored-language limitation

A demo's title, description and tags are free text written by its author, so they read the same in
every interface language. The app translates the dialog chrome — column headers, status reasons,
buttons — but it does not translate a demo's own words, and the catalogue carries no per-language
variant. A demo author who wants readable German tags writes German tags, and a project that later
needs per-language demo text has to add a localised catalogue field and the resolution chain that
goes with it.

This is a deliberate trade: one description per demo, written where the demo is built, instead of
two descriptions that must be kept in step.

## Tests

| Test | Covers |
|------|--------|
| `tests/data/demo-collection-library.test.js` | catalogue parsing, the shipped catalogue against its folder, document validation, compatibility, the build, the title counter |
| `tests/core/demo-collection-inserter.test.js` | the fetches, the shelf rows, the write-once guarantee, the logging |
| `tests/views/demo-collection-picker-dialog-view.test.js` | the table, filter, sorting, blocked rows, selection |
| `tests/core/workspace-demo-picker.test.js`, `tests/core/workspace-demo-welcome.test.js` | the two flows the workspace owns |
| `tests/core/workspace-demo-activation.test.js` | the insert activating through the workspace: the emitted event, the persisted id, the demo's own settings, the refusal, the log-only activation failure |
| `npm run check:demo-catalog` | the committed catalogue matches the folder (part of `check:ci-local`) |
| `npm run check:demo-documents` | the committed demo documents match what the writer produces from them (part of `check:ci-local`) |

