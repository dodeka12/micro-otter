# DataTableView

## Overview

`DataTableView` is a reusable, theme-able `ViewBase` leaf component for rendering tabular data.
It renders a native HTML `<table>` and is styled through the Standard Compact Dark theme via
`data-table-view.css`.

It supports two common layouts:

- **Key/value tables** — two columns, no header; the first column is automatically styled as a
  muted label column.
- **Multi-column tables** — an optional header row plus any number of data columns.

## Options

| Option | Type | Description |
|--------|------|-------------|
| `columns` | `DataTableColumn[]` | Column definitions (`key`, `label`, `headerClassName`, `cellClassName`, `align`). |
| `rows` | `DataTableRow[]` | Row data as positional `cells` or keyed `record`. |
| `caption` | `string \| number \| null \| undefined` | Optional `<caption>` rendered above the table. |
| `header` | `boolean \| null` | Force the header row on/off; defaults to auto (header shown when any column has a label). |
| `dense` | `boolean` | Compact padding (default `true`). |
| `striped` | `boolean` | Zebra row striping (default `false`). |
| `fixed` | `boolean` | Use `table-layout: fixed` (default `false`). |
| `sortKey` | `string \| null` | Key of the column that is currently sorted (default `null`). |
| `sortDirection` | `'asc' \| 'desc'` | Direction of the sorted column (default `'asc'`). |
| `onSortChange` | `(sort) => void` | Receives every sortable-header click. |

## Sortable headers

A column marked `sortable` renders its label inside a `button.data-table-view__sort` and its
header cell carries `aria-sort="ascending|descending|none"`, with the direction shown in
`span.data-table-view__sort-arrow`.

The contract is **reports the request, never sorts**: a click on the active column flips
`asc`/`desc`, a click on another column starts at `asc`, the view re-renders only its header state,
and `onSortChange({ key, direction })` tells the host what to do. The view never reorders or
mutates `rows`, because only the host knows the comparator. A column without `sortable` keeps the
plain `th` markup, so hosts that do not opt in render exactly as before.

The first host is the demo-collection picker dialog
([demo-collection-picker-dialog.md](demo-collection-picker-dialog.md)).

## API

- `setColumns(columns: DataTableColumn[])`
- `setRows(rows: DataTableRow[])`
- `clearRows()`
- `updateCell(rowIndex, colIndex, cell)`

## Theming

`DataTableView` is styled exclusively through the `--mo-*` CSS variables defined by the active
theme, so it follows theme switching automatically.

Key classes:

- `.data-table-view`
- `.data-table-view--dense`
- `.data-table-view--striped`
- `.data-table-view__cell--label`

## Use Cases

- Deploy view device information panel (key/value tables).
- Runtime constituent versions and node package tables.
- Any capability/configuration listing that needs label/value or columnar rendering.
