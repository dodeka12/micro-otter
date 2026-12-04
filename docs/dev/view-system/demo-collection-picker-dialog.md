# DemoCollectionPickerDialogView

`src/micro_otter/nodes/html/js/views/demo-collection-picker-dialog-view.ts` — a
`ModalDialogView` that lists the shipped demo collections, filters and sorts them, greys out the
ones the loaded runtime cannot host, and reports which demo file the user chose.

It is **presentational**. `Workspace.listDemoCollections()` has already fetched the catalogue and
every demo document and checked each demo against the live runtime, so the dialog opens no I/O,
knows nothing about `fetch`, and never writes anything. `Workspace.openDemoPicker()` shows it and
calls `Workspace.insertDemoCollection()` with the chosen file name; that method is the only write
path for a demo, and it is what refuses with a reason.

## Options

| Option | Type | Description |
|--------|------|-------------|
| `items` | `DemoCollectionListItem[]` | Shelf rows from `Workspace.listDemoCollections()`. |
| `title` | `string` | Defaults to `demo.picker.title`. |
| `icon` | `string` | Defaults to the open-file glyph. |
| `confirmLabel` | `string` | Defaults to `demo.picker.confirm`. |
| `cancelLabel` | `string` | Defaults to `demo.picker.cancel`. |
| `i18nService` / `logger` / `id` | — | The usual `ModalDialogView` collaborators. |

## Behaviour

- **Rows** come from a `DataTableView`: a radio selection cell, then Title, Tags, Author and Status.
  All but Status are sortable; the dialog is the first host of the table's
  [sortable headers](data-table-view.md#sortable-headers).
- **One row is one demo document.** The dialog never invents shelf text: the title, the tags and the
  author are the demo's own Collection Settings, read from the document by the inserter — see
  [demo collections](../core/demo-collections.md). There is no level column, because a level is not
  part of a collection record.
- **Sorting** starts at Title ascending. The table only reports `{ key, direction }`; the dialog
  keeps the sort state and re-renders its own rows. Title and Author sort alphabetically, Tags by
  the first tag.
- **Filtering** is a case-insensitive substring over the title, the tags and the author of the rows
  the dialog was given.
- **Greyed rows**: an item with `issues` renders a disabled radio, the row class
  `demo-picker__row--disabled`, and the translated reason in the Status cell. A blocked row can
  never become the selection.
- **Empty states** are one `MessageView` with `setText()`/`setHidden()`: `demo.picker.empty` when
  the catalogue is empty, `demo.picker.noMatch` when the filter matches nothing.
- **Confirm** starts disabled and is enabled by the first selectable radio. `getSelectedDemoFile()`
  returns `null` until then, and `confirm()` is a no-op while it is `null`. The `confirm` payload is
  `{ demoFile }`, and the radio carries the same value in `data-demo-file`.
- **Tags render as written.** The shelf carries no `demo.tag.*` table, so every language reads the
  tag the demo declared; a demo that wants readable German tags writes German tags. See the
  authored-language limitation in [demo collections](../core/demo-collections.md).

## `formatDemoIssues(issues, t)`

Exported from the same module and the single translation table for `DemoCompatibilityIssue.code`:

| Code | Key | Interpolation |
|------|-----|---------------|
| `runtime-missing` | `demo.issue.runtime-missing` | `{{detail}}` = runtime id |
| `target-missing` | `demo.issue.target-missing` | `{{detail}}` = target id |
| `node-type-missing` | `demo.issue.node-type-missing` | `{{types}}` = unknown type ids |
| `document-invalid` | `demo.issue.document-invalid` | `{{detail}}` = parser problems |

The workspace's refusal dialog reuses it, so a demo the runtime cannot host reads the same in the
picker and in the error dialog.

## Styles

`styles/standard/demo-collection-picker-dialog.css` is registered in `styles/themes.json` and in
the `DEFAULT_THEME_STYLES` fallback list. It owns only the filter row, the row states and the
Status column; the table, the message and the modal chrome come from their own stylesheets.

## Tests

`tests/views/demo-collection-picker-dialog-view.test.js` (rows, filter, empty states, sorting,
blocked rows, selection, `formatDemoIssues`) and `tests/core/workspace-demo-picker.test.js` (the
flow that shows the dialog, inserts and reports a refusal).
