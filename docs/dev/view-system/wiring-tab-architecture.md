# Wiring Tab Architecture

The Wiring tab answers one question a graph cannot: **what is soldered to GPIO4?** Every pin slot the
program uses becomes one row of one table, in graph order, with a free-text note beside it, and one SVG
wiring diagram the user imported can sit under the table. This page covers the five parts a change
touches — the document block, the derivation, the view, the diagram and the pinned tab — because a reader
needs all of them to change any one.

## Purpose and scope

The tab spans **all graphs of the collection**. There is no per-graph variant: the question "what is on
GPIO4?" is not a question about one graph.

Deliberate non-goals:

- **No pin number in the document.** The persisted text is keyed by node identity and control id only,
  so choosing a different pin keeps the note.
- **No remembered tab.** The workspace rebuilds its layout from code on every load, so the active tab is
  not restored; a reload lands on the graph the user was working on. The wiring tab is a view, and views
  are not persisted — reaching for a `localStorage` key here would follow the browser profile instead
  of the collection.
- **No cleanup of orphaned notes.** A note for a node that was deleted stays in the document and returns
  if the node returns; nothing in the table shows it.

## The `wiring` block

`collection.wiring` is additive and optional:

```json
{
  "wiring": {
    "version": 1,
    "notes": { "<graphId>/<nodeId>": { "<pinControlId>": "text" } }
  }
}
```

- **Only text is stored.** Pin number, pin label, capability, node name and graph name are derived on
  every render.
- **Clearing a note deletes its control key**, and a node key left without notes is deleted with it, so
  an empty block is `{ "version": 1, "notes": {} }`.
- **Text is single-line by contract** (the editor is an `<input>`): line breaks are folded to one space
  and the result is trimmed, so a pasted block cannot smuggle a line break into the document.
- **Writing is dirty-only.** `Collection#setWiringNote(graphId, nodeId, controlId, text)` normalizes the
  next block, compares it with the stored one and emits `Collection.WiringChanged.v1` only on a real
  change; the version flags are untouched, exactly like a metadata edit.
- **Loading is forgiving.** A document without the block loads as an empty one and is re-saved once as a
  shape upgrade (`normalizations`, never `repairs`), like a missing `metadata` block.

The module is `js/data/collection-wiring.ts`; `normalizeCollectionWiring()` is the single place the
shape is decided. For the event contract see [Data Backbone](../core/data-backbone-architecture.md),
and for how a document block is normalized on load see
[Collection Metadata](../core/collection-metadata.md).

## The wiring diagram

The tab can also carry **one picture**: an SVG wiring diagram the user imported from their own machine,
stored inside the collection so an exported or shared collection stays complete. It is documentation and
never a program — it does not reach the device, does not enter the undo stack and touches no version flag.

```json
{
  "diagram": { "version": 1, "fileName": "bench.svg", "caption": "Bench layout", "svg": "<svg …>" }
}
```

- **The markup is stored as text**, not as a data URL (which doubles the size and cannot be read back by
  a person) and not as a path or an object URL (dead after a reload, useless in an exported file). The
  stored string *is* the picture, byte for byte: indentation and line breaks inside `<text>` are drawing
  content, so the normaliser never reformats it.
- **256 KiB is the cap** (`DIAGRAM_MAX_SVG_CHARS` = 262144). Every stored collection is parsed into
  memory at startup, so one record must not grow without a bound; a realistic three-part drawing costs
  20–40 KB, so the cap is headroom, not a target. An over-size stored block is dropped and reported as a
  normalisation; an over-size import is refused before anything is written.
- **A missing block is a shape upgrade**, code `collection-diagram-shape-upgrade`, written back once and
  never shown in the repair dialog — the `wiring` and `metadata` rule.
- **Everything that carries the document carries the picture**: a save, an export, a backup and
  `clone()`. The **device upload does not**: `CollectionDeployment._generateCollectionMetadata()` copies
  an explicit allow-list (`graphs`, `targetId`, `deviceRuntimeId`, `activeGraphIdx`), so a key that is not
  named there cannot leak by existing.
  `tests/deployment/collection-deployment-metadata-allow-list.test.js` pins that list, because the safety
  lives in the allow-list rather than in the block.
- **Writing is dirty-only.** `Collection#setDiagram(value)` normalises, compares field by field and emits
  `Collection.DiagramChanged.v1` (payload `{ collectionId, diagram }`) only on a real change; the
  workspace's existing collection-change handler then saves the active collection, exactly as a metadata
  edit does.

The block lives in `js/data/collection-diagram.ts`, which never parses markup — that keeps the collection
layer importable in a plain Node test. The parser-backed sanitiser lives in `js/data/diagram-svg.ts` and
runs in the view.

### What an import keeps and what it strips

An imported file is untrusted input, and **a stored block is untrusted too**, because a collection can be
shared. `sanitizeDiagramSvg(text, { maxChars })` parses the file, removes what follows, serialises the
rest and reports the drawing's `viewBox`; it runs on import and again before the stored markup is shown.

| Stripped | Kept |
|---|---|
| `script`, `foreignObject`, `iframe`, `object`, `embed`, `audio`, `video`, `canvas` | every drawing element: `g`, `defs`, `rect`, `path`, `text`, `use`, `image`, `linearGradient`, `marker`, … |
| every attribute starting with `on` | `class`, `id`, `fill`, `stroke`, `transform`, `d`, `viewBox`, … |
| `href` / `xlink:href` that is not a bare fragment, plus an `<image>`/`<use>` left without one | `href="#icon"` |
| any attribute value with a `url(` that is not `url(#…)` | `fill="url(#grad)"` |
| a `style` attribute with `expression(`, `@import` or a remote `url(…)` | a plain inline `style` |
| a `<style>` block whose text contains `@import` or `http` | a `<style>` with self-contained rules |

An external reference is a **privacy** problem as much as a safety one: a diagram pointing at `https://…`
would tell a third party when the user opens their own file. Only self-contained drawings survive, and the
pass is idempotent, so sanitising its own output changes nothing.

### Why the picture is shown through `<img>`

The view sets `img.src = formatDiagramDataUrl(svg)` — a `data:image/svg+xml` URL — and never writes
stored markup with `innerHTML`. An SVG inside an `<img>` is a **separate document**: no script runs and no
handler fires into this page. The hosted CSP already allows `img-src 'self' data: blob:`
(`tools/vite-hosted-csp.mjs`), so no policy change was needed.

### The view

`CollectionDiagramView` (`js/views/collection-diagram-view.ts`) owns a `ToolbarView` of four icon-only
`ButtonControl`s (*Add/Replace diagram* with `IconProvider.uploadFile`, *Download diagram* with
`download`, *Remove diagram* with `delete`, *Fit to view* with `formatSize` — the registry has no zoom or
fit glyph), a caption `<input>`, a `MessageView` for the empty state and errors, and a canvas holding the
`<img>`.

- **The buttons are created once** and re-labelled (`setLabel`) or disabled (`setDisabled`) in place, so a
  refresh never steals focus; every write goes through `Collection#setDiagram()`.
- **The caption commits on `change` only**: typing writes nothing, `Escape` restores, `Enter` blurs.
- **Wheel zooms about the pointer** (`Math.exp(-deltaY / 300)`, bounds 0.1 to 8) and a pointer drag pans;
  both write one `style.transform` and set `_userAdjustedTransform`.
- **Fit is derived from the `viewBox`**, never from a measured image: jsdom reports zero layout and a fit
  that waits for an image load cannot be tested. The sanitiser reports the box, `computeDiagramFit()` turns
  pane size into a scale and a centre offset, and a `ResizeObserver` re-fits only while the user has not
  zoomed or panned. `_userAdjustedTransform` is the only state the view keeps, and nothing is persisted.
- **Zoom and pan arithmetic is pure** (`js/views/diagram-viewport.ts`): `clampDiagramScale()`,
  `computeDiagramFit()`, `zoomDiagramAt()`, `translateDiagram()`, `diagramTransformStyle()`.
  `GraphPanelViewport` is deliberately not reused — it owns grid constants, workspace config and World
  size serialisation that a single picture does not have.
- **The import is the browser's own file chooser.** *Add/Replace diagram* opens a hidden
  `<input type="file" accept=".svg">` and calls `click()` inside its own click handler; a browser
  opens a chooser only while that click's user activation holds, so nothing is deferred and no app
  dialog stands in front of it. The chosen file is read, sanitised and written in one step, and a file
  too large to hold the character cap is refused before it is read. `WorkspaceView` opens a collection,
  a backup and a target configuration through the same hidden-input pattern.
- **Dialogs are the shared ones** where a dialog is the answer: `ErrorDialogView` through
  `ViewManager#showModal()` reports a refused file, and `ViewManager#showConfirmation()` with a
  destructive confirm guards *Remove*.

### The split in the tab

`CollectionWiringView.render()` mounts one vertical `SplitView` inside a
`collection-wiring-view__split-host` wrapper, itself inside a `collection-wiring-view` root element,
with a `CollapsibleView` per pane:

- the **table section** (`headerTitle` = `collection.wiring.tabTitle`, `sizeToContent: true`) holds a
  content-sized `StackView` with the message host and the table host, so the table takes exactly its own
  height;
- the **diagram section** (`headerTitle` = `collection.wiring.diagram.title`) holds the
  `CollectionDiagramView`.

The two wrapper elements are not decoration: the tab strip hands a view a block of a definite height, and
`.split-view` sizes itself with `height: 100%`. A percentage needs a definite basis, so the root declares
`height: 100%` and the split host is a flex child of it — the same chain the Firmware, Deployment and
Settings tabs use. Skip it and the split falls back to its own content height, its panes to their
minimum, and `.split-view`'s `overflow: hidden` clips the panes to a thin strip.

The table section's content must stay content-sized for a second reason: `sizeToContent` measures that
root, so a `height: 100%` stack would report the room the pane happens to have instead of the table's
height, and the section would cap itself at whatever it first measured.

Both sections are collapsible, so either can shrink to its header while the other has the room. The table
and the diagram keep their own refresh rules: `setCollection()` hands a new collection to both panes, and
`applyVisibilityState(true)` refreshes both — `TabbedView` activates the wiring view and never its
children, so the child pane gets no activation hook of its own. No ratio, collapsed flag or zoom is
persisted: the layout is rebuilt from code on every load.

A section that is unfolded has to show its content, and a `sizeToContent` section reports the header
height as its own minimum, so a pane carrying only that minimum can end up showing a title and nothing
else. Two rules keep the table visible:

- the table section passes `minExpandedHeight: WIRING_MIN_PANE_HEIGHT`, so while it is expanded the pane's
  minimum is the same 120 px the split uses as its `minPaneSize` — about a header plus a table header and
  two rows — instead of the 28 px section header. The floor is clamped to the measured content height, so
  a table shorter than that still reports only its content height;
- `SplitView` re-equalizes the panes when a fixed pane is released, so unfolding a section that had been
  collapsed gives it back an equal share instead of the tiny ratio it held at header height (see
  [Split View Sizing](split-view-sizing.md#regression)).


## Derivation

`deriveWiringPins({ collection, getNodeType, getDeviceTarget, locale })` in
`js/data/wiring-pin-derivation.ts` is the only place that decides which controls are wiring slots and
what each column contains. It returns `{ rows, skippedNodes }`, ordered **graph order → node order →
control order**; nothing is sorted, because the table mirrors the graph.

A row carries `graphId`, `graphName`, `nodeId`, `nodeName`, `nodeTypeId`, `controlId`, `slotLabel`,
`slotDescription`, `capability`, `optional`, `pin`, `pinLabel`, `pinAvailable`, `note`. Every field
except `note` is recomputed on each call.

- **A slot is a pin picker**: a control whose `dynamicOptions.source` is `targetPinsForCapability`
  (served by `js/nodes/node-control-dynamic-resolver.ts`) with a non-empty `capabilityKey`. The
  `resourceUsage` entries of a definition are *not* the slot source — they omit optional pins, and a
  wiring table has to show a pin the user may have wired. See
  [Node Definition Reference](../nodes/node-definition-reference.md#resourceusage-array).
- **The table shows the stored pin**, not the value the picker would display: `targetPinsForCapability`
  substitutes the first offered pin when the stored one is not on offer, which would hide a pin the
  current target does not advertise. Such a row is reported as an off-target pin instead.
- **No target, no error.** With no device target loaded every row reports an empty label and
  `pinAvailable: true`; only a loaded target that does not offer the pin makes a row unavailable.
- **A node whose type the runtime does not know contributes no rows** and increments `skippedNodes`
  (nodes, not rows). The view needs no message for it.

## The view

`CollectionWiringView` (`js/views/collection-wiring-view.ts`) hosts one `MessageView` (the empty state)
and one `DataTableView` — see [Data Table View](data-table-view.md). Columns: **Graph**, **Node**,
**Pin**, **Function**, **Note**; the Note cell is the only editable one, a plain `<input>` carrying the
three ids in `data-wiring-*` attributes.

- **Commit on `change`, never on `input`.** Typing writes nothing; leaving the field writes at most
  once, through `Collection#setWiringNote()`. `Enter` blurs to commit, `Escape` restores the stored
  text.
- **Refresh triggers**: `afterAttach()`, `applyVisibilityState(true)` on every activation
  (`TabbedView` never re-attaches a hidden tab, so this is the only hook), plus the collection events
  `wiring` and `graph` and the graph events `node-added`, `node-removed`, `node-updated` and
  `graph-updated`. A pin change arrives as `node-updated`.
- **Two guards** keep the table from fighting the user: a refresh is deferred while a note field has
  focus (flushed once on `focusout`), and a refresh whose derived rows are unchanged does not touch the
  DOM. A commit also updates the in-memory row, so the resulting `wiring` event is a no-op.

## The pinned tab

`CollectionView._ensureWiringTab()` appends the tab with id `collection-wiring`, last in the strip, with
`closable: false` and `movable: false`. That is the whole implementation of "pinned": `TabbedView` hides
the close affordance and refuses the drag, and `_createTabPlaceholder()` inserts graph tabs before the
first immovable tab, so graph tabs keep forming a contiguous leading block.

- **Rename is refused** by `CollectionView.beginTabRename()`, the single entry point behind the
  double-click handler and any context-menu rename. No `TabbedView` flag was added.
- **The label is plain text**, like the graph tabs beside it. `TabbedView._createIconElement()` draws a
  metadata `icon` only when `IconProvider.isImageSource()` accepts it; any other value is printed as a
  text glyph. Passing the registry name `cable` therefore rendered the word, not the glyph — an icon
  here has to be the resolved `IconProvider` value, and the tab currently passes none.
- **A context menu on the tab is ignored** before the graph lookup, so it neither opens a menu nor logs
  a missing-graph warning.
- **Nothing is serialised.** `CollectionView.serialize()` filters the tab out of `views` and reports a
  graph id in `activeGraphId` even while the pinned tab is visible.

See [TabbedView Tab Reordering](tabbed-view-reordering.md) for the pinned-slot rules this relies on and
[Collection View Architecture](collection-view-architecture.md) for the mount point.

## A target switch is not an event

`Collection#setTargetId()` and `#setDeviceRuntimeId()` emit nothing, and the Settings pane lives in the
other tab strip, so switching the target leaves this tab active and no activation fires. The table
therefore reflects a new target **on the next activation or the next graph edit** — the same behaviour as
the graph panel's pin pickers, which read the runtime when they need it.

This is deliberate. Adding two collection events would close that window but change the event contract
for every listener, and the graph panel would still be the odd one out unless it were changed too; that
is a bigger change than this feature earns. If a future change needs the table to repaint instantly, it
belongs in the event system, not in the view.

## Tests

- `tests/data/collection-wiring.test.js` — the block: keys, normalization, write and clear, the event,
  the shape upgrade.
- `tests/data/wiring-pin-derivation.test.js` — order, slot selection, optional slots, stale pins,
  unknown node types, note keying per graph and node, purity.
- `tests/views/collection-wiring-view.test.js` — the two hosts, the columns, note editing, the refresh
  triggers and both guards, the empty state, one end-to-end case through the real derivation.
- `tests/views/collection-view-wiring-tab.test.js` — the pinned tab: creation, flags, rename refusal,
  serialization, graph removal, no move, collection switch.
- `tests/i18n/collection-wiring-locales.test.js` — the strings exist in both locales with the same
  placeholders.
- `tests/data/collection-diagram.test.js` — the `diagram` block: the normalisation table and its
  idempotence, the byte-for-byte rule, copies and equality, the event, the round trip through
  `toData()`/`fromData()`, the shape upgrade.
- `tests/deployment/collection-deployment-metadata-allow-list.test.js` — the device metadata keys, so the
  picture cannot reach a board.
- `tests/data/diagram-svg.test.js` — one case per stripped construct and per kept construct, the four
  refusals, the box fallback, idempotence, the data URL and the download name.
- `tests/views/diagram-viewport.test.js` — fit, clamp, cursor-anchored zoom, drag translation, the printed
  transform.
- `tests/views/collection-diagram-view.test.js` — the hosts, both states, refresh, caption, remove,
  import, download, zoom, pan, fit, the stylesheet registration.

