# Collection view

The left pane of the editor shows the graphs of the active collection as tabs, one graph per tab,
with the add-graph control in the tab bar and the collection selector in the title bar.

## Tabs

| Control | What it does |
|---|---|
| Tab | switches to that graph |
| Add Graph | adds a graph with a unique default name and opens it |
| Tab context menu | Rename Graph, Enabled, Copy Graph, Paste Graph, Delete Graph |

- Graph names must be unique inside a collection; a rename to an existing name is rejected.
- `Enabled` is a check mark: disabled graphs stay in the tab strip but are skipped by code
  generation.
- `Copy Graph` puts a deep copy of the graph on an internal clipboard, so later edits of the source
  do not leak into the paste. `Paste Graph` is disabled until something has been copied.
- `Delete Graph` asks for confirmation and is disabled when the collection holds a single graph.
- A collection auto-creates an empty graph when it would otherwise have none, and refuses more than
  64 graphs.

Tabs are coloured by execution type, so the Startup/Loop/Interrupt/Event/Function mix of a collection
is visible without opening each graph.

## Working in a tab

The tab body is the [graph panel](graph-panel.md): node palette on the right, canvas in the middle,
graph toolbar above it.

| Task | Where |
|---|---|
| Add a node | Palette → node package → node |
| Wire nodes | drag from an output port to a compatible input port |
| Edit node settings | directly on the node body (text fields, dropdowns, sliders, colour and icon pickers) |
| Show node documentation | node context menu → Show Information, or `F1`, or the palette's info icon |

## Wiring tab

The last tab of every collection is **Wiring**. It lists every pin the program uses, across all graphs
of the collection, one row per pin slot in tab order — so it answers "what is on GPIO4?" without
opening each graph.

| Column | Shows |
|---|---|
| Graph | the graph the node lives in |
| Node | the name of the node |
| Pin | the pin the node is set to, or `not set` |
| Function | what the slot is for, e.g. `pwm.output` |
| Note | the text you type for that slot |

- **Note is the only cell you type in.** It belongs to the node and its slot, not to the pin number:
  choosing a different pin for that node keeps the text and the row simply shows the new pin.
- **The note is part of the collection**, so it is exported, imported and backed up with the collection.
- **The tab cannot be closed, renamed or dragged.** It is always there, last in the strip.
- **The table refreshes when you open the tab, when you edit a graph, and after a collection change.** A
  pin whose name comes from the target — `GPIO4` on one board, another number on the next — therefore
  shows the new target's names on your next visit to the tab.
- A pin the selected target does not offer for that function stays in the row and is marked as a
  warning, so a target change cannot silently hide a pin you wired.

### Wiring diagram

Under the table you can keep one picture of your setup, so the collection says not only which pin
carries the LED but also where the LED, the resistor and the connector sit. The picture is stored
**inside** the collection, so it travels with an export and a backup.

- **Add diagram** (or **Replace diagram**) takes an SVG file from your machine. A file that is not an
  SVG drawing, a broken file and a file larger than 256 KiB are refused with a message.
- The caption line under the toolbar is optional; it is the picture's name inside the collection.
- **Download diagram** writes the stored picture back out as an `.svg` file.
- The mouse wheel zooms around the pointer, dragging pans, and **Fit to view** returns to the whole
  picture.
- The table and the diagram each have a header that collapses them, so a wide table and a large drawing
  share the tab without fighting.
- The picture is never sent to the device: deployment uploads the program, not the documentation.
- Zoom and pan are not remembered — reopening the collection shows the whole picture again.

## Collections

The collection selector in the title bar switches graphs, target, runtime and version together. Menu
→ Collection export/import moves a collection between browsers as JSON.

| Action | Effect |
|---|---|
| Add Collection | adds an empty collection and switches to it |
| Export | writes the collection as JSON |
| Delete | removes the collection; the last one cannot be deleted |

The collection's name, runtime, target, version, description, tags and licence are edited in the
Settings tab; see [Settings view](settings-view.md). To start from a finished program instead of an
empty collection, open **Browse Demos** in the hamburger menu; see [Demo collections](demos.md).

## Related

- [Graph panel](graph-panel.md) — editing the open graph.
- [Demo collections](demos.md) — starting from a shipped program.
- [Deploy view](deploy-view.md) — sending the collection to a device.
