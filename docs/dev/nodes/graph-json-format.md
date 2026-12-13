# The collection JSON format

A collection is one JSON file: its graphs, the nodes in them, the wires between them, the wiring notes
and the descriptive metadata. The editor writes that file, and this page describes the shape an author
needs to write one by hand — a demo document, a test fixture, a bug reproduction — without the editor.

The format is deliberately small. A saved node carries **no** definition data, because everything a node
needs to draw itself — its ports, its controls, its icon, its colour, its display name, its height — is
derived from the node package's definition when the document is loaded. A hand-written document
therefore names node types, not node internals, and the shipped node packages are the only source of
truth for what a type offers.

## Check the file before you use it

```bash
npm run validate:collection-json -- path/to/collection.json
```

The command loads the file through the same reader the editor uses, hydrates it with the shipped node
packages, and prints one line per problem in the form `graph → node → detail`:

```
graph-1 → node 3 → unknown type "core.nope": no shipped node package provides it
graph-1 → connection 1:0 → 2:5 → toIndex 5 is outside the 3 inputs of core.print
```

It prints `ok` and exits `0` when the file is sound, and exits `1` when it reports anything. Run it after
every edit: the reader is forgiving on purpose (see [what an older build does](#what-an-older-build-does-with-this-document)),
so a file with a mistyped type, a dangling wire or an out-of-range connector index opens without
complaint and misbehaves later.

`npm run validate:collection-json -- --demos` runs the same checks over every shipped demo document,
and the local gate runs it that way for you.

Two of the rules are about the content of the document rather than a typo: a node id has to survive
being turned into a Python name ([identifiers in the generated code](#identifiers-in-the-generated-code)),
and a wire may not land on a port that the node's own control value hides
([which ports a selection shows](#which-ports-a-selection-shows)).

## The envelope

| Key | Value |
| --- | --- |
| `id` | A UUID string that identifies the collection. |
| `title` | The name the collection list shows. |
| `targetId` | The device target, e.g. `esp32_s3` or `generic_micropython`. It has to be a target the shipped device tree defines. |
| `deviceRuntimeId` | The runtime profile, normally `general`. It has to be a runtime the shipped device tree defines. |
| `version` | `{ major, minor, patch, dirty: { major, minor, patch } }`. The contract belongs to [collection-version-policy.md](../core/collection-version-policy.md). |
| `webAssetGenerationMode` | `compressed` (web assets deployed as `.gz`) or `plain`. |
| `metadata` | `{ description, tags, author, licence, licenceUrl, source }`, owned by [collection-metadata.md](../core/collection-metadata.md). |
| `verifiedRun` | The record of the last verified device run, or `null`. Also owned by [collection-metadata.md](../core/collection-metadata.md). |
| `wiring` | `{ version, notes }`, owned by [wiring-tab-architecture.md](../view-system/wiring-tab-architecture.md). |
| `diagram` | `{ version, fileName, caption, svg }`, the imported wiring picture, owned by the same page. |
| `graphs` | The array of graphs described below. |
| `activeGraphIdx` | Index into `graphs` of the graph the editor opens. |
| `history` | `null` in a stored document; see [the undo stack](#history-is-null). |

## The graph record

| Key | Value |
| --- | --- |
| `id` | Graph id, unique inside the collection, e.g. `graph-1`. |
| `name` | The graph's tab title. |
| `executionType` | `startup`, `continuous`, `irq`, `event` or `function`. `irq` belongs to [irq-node-system.md](irq-node-system.md), `event` to [signal-triggered-graphs.md](signal-triggered-graphs.md), `function` to [function-graphs.md](function-graphs.md). |
| `enabled` | Whether the graph is part of the deployed program. |
| `nodes` | The node records described below. |
| `connections` | The wires described below. |
| `documentationAreas` | The group boxes, owned by [graph-panel-documentation-areas.md](../view-system/graph-panel-documentation-areas.md). |
| `triggerName` | The interrupt channel of an `irq` graph; see [irq-node-system.md](irq-node-system.md). |
| `signalNames`, `signalMode`, `runOnStart` | Event-trigger settings; see [signal-triggered-graphs.md](signal-triggered-graphs.md). |
| `triggerIntervalMs` | The cadence of a `continuous` graph in milliseconds: the period between the *starts* of consecutive passes, not a sleep appended to the body. `0` (and any negative value) only yields once per pass; the value is floored and clamped into `0 … 60000`, and a missing value reads as `500`. `startup`, `irq`, `event` and `function` graphs ignore it. The generated emitter is in [transpiler-architecture.md](transpiler-architecture.md#graph-cadence-and-interval). |
| `highlightColor`, `viewportConfig` | Presentation only: the tab colour and the stored pan/zoom. |

## The minimal node

A node record holds exactly nine keys, and the writer emits all nine every time:

| Key | Value |
| --- | --- |
| `id` | Node id, unique inside the graph: a string (`"1"`) or a number. Keep it a string. |
| `type` | The fully qualified type id, e.g. `core.const`. It has to be a type a shipped node package provides. |
| `userName` | The user's own name for the node as a locale map, e.g. `{ "en": "Threshold" }`, or `null`. |
| `x`, `y` | The node's position in graph coordinates; numbers. |
| `width` | The node's stored width in pixels. |
| `collapsed` | Whether the node body is collapsed. |
| `controlValues` | A map from control id to value. Take the complete map from the generated reference and change only what you mean to change. |
| `inputDefaults` | A map from **inputId** to the value that input falls back to while nothing is wired to it. Only ids the definition declares may appear. |

Everything else is derived at load and is ignored if you write it: `typeName`, `title`, `icon`, `color`,
`height`, `inputs`, `outputs` and `controls` are read from the node package, so a hand-written file
never repeats them.

The defaults for `controlValues` are listed per type in the generated reference, together with the
connector indices of the same type.

## Where a type's behaviour is written down

Three pages answer three different questions, and a hand-written document is right when all three
agree:

| Question | Page |
| --- | --- |
| What does a document look like, and what does each key mean? | this page |
| What ports, controls and option reveals does a type have, and which values does a new node start with? | [generated/index.md](generated/index.md) |
| What does the node *do* at run time? | `user-docs/nodes/<package>/<type>.md`, named after the type id without its package prefix (`core.math` → `core/math.md`) |

The third is the page a graph's *shape* is read from, because the behaviour a pattern depends on is
described there in full. Two examples decide whether an animated graph works at all:

- `vars.array-set` writes `Period × Period Count` samples of a wave from `Start` and leaves the indices
  outside that span as they were — one period of 30 samples fills the first 30 LEDs and nothing else, so
  a strip of 60 needs at least two periods before a sine covers it. The reference's *Period Count* row
  states the same rule, because the selection decides which ports a document may wire.
- the NeoPixel output writes one frame per pass and skips a frame identical to the previous one, because
  a WS2812/SK6812 strip latches its last frame and a transmission costs about 30 µs per LED — also the
  floor for one pass, and therefore for what the graph's `triggerIntervalMs` can be. None of that is a
  property of the document format, so the reference's tables do not state it.

A type's user page is the counterpart of its generated page: same types, same names — the generated
page for what a node offers, the user page for what it does. Read both before writing connections, and
read the user page before choosing a node for a job.

When a question about a shipped type is answered on neither page, that is a gap in the documentation
rather than a detail to reverse-engineer from the generator or the device driver. Report it (the
[graph-json skill](../../../ai/skills/graph-json/SKILL.md) says how) and close it where the missing fact
belongs, instead of leaving the next author to find the same answer the same way.

## Identifiers in the generated code

A node id is not only a label on the canvas: the transpiler and the node packages build Python
names out of it. The transpiler names every output `node_<id>_out<n>` and a node that runs as a
function instance `node_<id>_impl`, and a package that keeps per-node runtime state prefixes the id
with its own scope after replacing every character outside `A-Za-z0-9_` with `_`.

An id may therefore use letters, digits and underscores, and nothing else. A leading digit is fine:
the editor names every node it creates after a counter (`"1"`, `"2"`, …), and `node_1_out0` is a
valid Python name. A dot, a space, a dash or a colon is not. The transpiler writes such an id into
the name unchanged, so `a.1` produces `node_a.1_out0` — not Python — while a package that sanitizes
the id produces `node_a_1_out0`, the name a node called `a_1` produces as well.

Ids have to be unique inside their graph, and no two of them may collapse to the same sanitized
name. The validator reports both mistakes: an id with a character outside that set, and two ids
that end up as one name. Nothing else in the document has an opinion about the shape of an id.

Only two values become Python names: the node id and the graph name. The transpiler sanitizes the
graph name itself — it lowercases it, replaces runs of other characters with one underscore, prefixes
`g_` when the result starts with a digit, and makes it unique — so `Main loop` is fine. Everything
else that looks like a name is written as a string literal and can say what it likes: a store name, a
const name and an MQTT topic reach the code quoted, not as identifiers.

## Connections and connector indices

A connection names its two ends by node id and picks the port by **position**:

```json
{ "fromNode": "1", "fromIndex": 0, "toNode": "2", "toIndex": 2 }
```

`fromNode` is the id of the node whose output feeds the wire, `toNode` the id of the node that receives
it. `fromIndex` is the position in the source's output list and `toIndex` the position in the target's
input list — **not** the connector id, which is a readable name such as `out0` or `in0`.

The positions are counted on the **hydrated** node, that is after the definition has supplied its ports.
For a type whose ports do not depend on a control value that is simply the declaration order, and the
generated reference lists it:

- [generated/index.md](generated/index.md) links one page per node package.
- `docs/dev/nodes/generated/<packageId>.md` lists, per node type, a **Connectors** table with the index
  of every input and output, and the complete **Default control values** map to paste into
  `controlValues`.

A few types build their port list from a control value — a node that grows an input per item, for
instance. Those types are flagged in the reference, and their indices depend on the control values in
the same node record. Write them last, and re-run the validator after changing the controls of such a
node.

Because an index only means something once the ports exist, write the nodes first and the connections
last, and let the validator be the judge.

## Values a node reads at run time

`controlValues` is the only map a node's generator reads, and the *Default control values* block of
the generated page is the map a new node starts with. `inputDefaults` is the fallback for an input
nothing is wired to (see the node table above); a connection always wins over it, and so does a value
in `inputDefaults` — the *Default input values* block of the same page names what an unwired port
contributes when the document says nothing, so a graph that depends on a port's resting value can
read it off the page instead of the definition. An input the block does not name has no default: the
port reaches the node empty and the node's own code decides what that means.

A control can change the meaning of a value without touching the port list. The time node of `core`
carries a `unit` dropdown — `seconds`, `milliseconds`, `microseconds` — that applies to everything
the node emits, and a math node's `angleUnit` does the same for the trigonometric operations. The
*Description* column of the control says so; read it before reading the number.

A *Types* cell is the declaration, not the whole truth: an output can take its type from the type
that arrives at another port, and the generated page says so under the connector table when it does.
The field behind it is the output's `typeInputSources`, described in
[node-definition-reference.md](node-definition-reference.md).

Two cells in the generated tables print an em dash, and both mean *nothing named here*, not
*unknown*: a *Shows ports* cell names no port, so that option narrows nothing, and a *Shown for* cell
on an output row is an em dash because the column describes input ports — where a control narrows the
output list instead, the page says so under the table. `core.const` is an example of the first: its
`valueMode` table prints an em dash in both rows because the control hides controls, not ports.

## Which ports a selection shows

A node need not show every port its definition declares. A single-choice `dropdown` control can hide
ports per option, and the editor's port list then follows the selected value. The generated reference
marks such a type three ways: a *Shown for* column on every connector row, an **Options** block whose
*Shows ports* column lists what an option leaves visible together with the declaration index, and a
sentence under the connector table saying the indices describe the declaration, not every option.

`vars.array-set` is one of them, and its `setType` decides which inputs exist:

| `setType` | Visible inputs |
| --- | --- |
| `set` | `0 in`, `1 index`, `2 value`, `17 fillValue` |
| `fill` | `0 in`, `2 value`, `4 start`, `5 width` |

A wire to input `1` is a wire to the Index port only while `setType` is `set`. Left at `fill` — or
left to the default, which the loader seeds — the panel hides that port, draws the wire nowhere, and
the validator reports it:

```
graph-1 → connection 1:0 → 4:1 → input "index" is hidden by control "setType" = "fill", which shows in, value, start, width
```

So set the control value first and take the index from the row of the value you picked. The rule
behind it is that a hidden port is not a port: a wire into one cannot be seen on the canvas, so
nobody can check it. A `multi-dropdown` is not affected — it adds values to a port that is always
there. The visibility is documentation and not a gate: the loader accepts the wire either way, so
the report can only come from a check such as `npm run validate:collection-json`.

## In-place writes

Two array types write instead of returning a fresh value: `vars.array-set` and `vars.array-modify`
both carry an `inplace` checkbox, off by default. Off, the node modifies a copy; on, it writes into
the array that arrived on its `in` input, so a node reading that same array elsewhere sees values
change without a wire between them. The `clamp` checkbox beside it is independent and pins the result
to 0..1.

An option can take those switches away: with `modifyType` set to `repeat`, `vars.array-modify` shows
`clamp` only, so the node has no `inplace` control to set and no way to write in place.

## Phases

Phases decide which wire may feed which. Every connector row carries a *Phase*: `init` for
initialization-phase data, `loop` for loop-phase data, and `both` when either side may carry it — the
value a connector that declares no phase prints, because that is what the app assumes for it. The
heading of a type names its own execution phase — `init` for a node that runs during initialization,
`loop` or `both` for one that declares either, and `run`, the historical word for the loop phase, for a
type that declares none.

An `init` output may feed an `init` or a `both` input, a `loop` output a `loop` or a `both` input,
and `both` connects to anything. A wire that crosses the two is a phase mismatch: the editor reports
it on the receiving node, naming both ends and their phases, and the deployment check counts it as an
error. The fields behind the rule are the `phase` of a connector and the `executionPhase` of a
type; [node-definition-reference.md](node-definition-reference.md) describes both.

## History is null

`history` holds the undo stack, and a stored document does not carry one: `null`. The editor keeps the
undo stack in memory, so a file loaded from disk starts with an empty history, and a shipped demo or a
hand-written file is smaller by tens of kilobytes for it. Leave it `null`; an array there is a stack
the editor would offer to undo.

## What an older build does with this document

A document written now stores no ports, no controls and no presentation data, and it relies on the
reader rebuilding them from the node packages. That rebuild is the *hydration* step, and a build older
than this format has none: it opens such a file with nodes that have no connectors and no controls. The
reverse direction is cared for — a document written by an older build, with full node snapshots, still
loads here, and the snapshots are replaced by the current definitions on load.

There is no version gate that refuses an old file, and none that refuses a new file in an old build.
Keep the constraint in mind when the same file has to open in both: a document written by this version
needs this version or later.

## A complete example

Two nodes and one wire: a constant feeds the value input of a print node. Both types are listed in
[generated/core.md](generated/core.md), whose tables supply the connector index and the control map
below. `wiring`, `diagram` and `verifiedRun` are omitted because all three are optional — the first two
appear once the user adds a note or imports a picture, the third once a run has been verified.

```json
{
    "id": "0bd1e2f4-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
    "title": "Constant demo",
    "targetId": "generic_micropython",
    "deviceRuntimeId": "general",
    "version": {
        "major": 1,
        "minor": 0,
        "patch": 0,
        "dirty": { "major": false, "minor": false, "patch": false }
    },
    "webAssetGenerationMode": "compressed",
    "metadata": {
        "description": "Prints a constant.",
        "tags": ["demo"],
        "author": "Christian Perwass",
        "licence": "GPL3.0",
        "licenceUrl": "",
        "source": ""
    },
    "graphs": [
        {
            "id": "graph-1",
            "name": "Main",
            "executionType": "continuous",
            "enabled": true,
            "triggerName": "",
            "signalNames": [],
            "signalMode": "any",
            "runOnStart": true,
            "triggerIntervalMs": 500,
            "highlightColor": "#5b7fc7",
            "nodes": [
                {
                    "id": "1",
                    "type": "core.const",
                    "userName": null,
                    "x": 80,
                    "y": 120,
                    "width": 180,
                    "collapsed": false,
                    "controlValues": {
                        "valueMode": "custom",
                        "valueType": "float",
                        "floatValue": 21.5,
                        "intValue": 50,
                        "boolValue": false,
                        "stringValue": "Hello",
                        "specialValue": "pi"
                    },
                    "inputDefaults": {}
                },
                {
                    "id": "2",
                    "type": "core.print",
                    "userName": { "en": "Console" },
                    "x": 400,
                    "y": 120,
                    "width": 150,
                    "collapsed": false,
                    "controlValues": {},
                    "inputDefaults": {}
                }
            ],
            "connections": [
                { "fromNode": "1", "fromIndex": 0, "toNode": "2", "toIndex": 2 }
            ],
            "documentationAreas": [],
            "viewportConfig": { "translateX": 0, "translateY": 0, "scale": 1 }
        }
    ],
    "activeGraphIdx": 0,
    "history": null
}
```

The stored `triggerIntervalMs` is the default cadence, 500 ms, so the loop runs twice a second. A graph
that renders frames sets its own: `20` is about 50 passes a second, and `0` runs a pass whenever the
scheduler comes back to the graph. The interval is the period between pass *starts*, so a body that
takes longer than the interval misses slots rather than drifting — a slow pass delays the next pass
instead of shortening it.

The example is asserted by the test suite: it is extracted from this page, loaded through the
collection reader, hydrated with the shipped node packages, and checked for the graph, the two node
types, the wire and the resolved connectors, so the page cannot drift from the format it documents.

