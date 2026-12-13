# The collection envelope

Every top-level key a collection document may carry, and the page that owns each contract. The first
group is required; the second is optional and appears when the user does something that fills it.

## Required

| Key | Type | Value |
| --- | --- | --- |
| `id` | string | A UUID that identifies the collection. Copy one; it needs to be unique in a workspace, not in the world. |
| `title` | string | The name the collection list shows. |
| `targetId` | string | The device target. Must be one the shipped device tree defines: `esp32_s2`, `esp32_s3`, `esp32_s3_mini`, `esp32_wroom` or `generic_micropython`. The validator lists them when you get it wrong. |
| `deviceRuntimeId` | string | The runtime profile; `general` unless the document targets an add-on runtime. |
| `version` | object | `{ major, minor, patch, dirty: { major, minor, patch } }`. [collection-version-policy.md](../../../../docs/dev/core/collection-version-policy.md) owns it. |
| `webAssetGenerationMode` | string | `compressed` (web assets deployed as `.gz`) or `plain`. |
| `metadata` | object | `{ description, tags, author, licence, licenceUrl, source }`. [collection-metadata.md](../../../../docs/dev/core/collection-metadata.md) owns it. |
| `graphs` | array | The graph records; see below. |
| `activeGraphIdx` | number | Index into `graphs` of the graph the editor opens. An out-of-range value is a real fault and reaches the startup repair dialog. |
| `history` | `null` | A stored document carries no undo stack. |

## Optional

| Key | Type | Value |
| --- | --- | --- |
| `verifiedRun` | object or `null` | The record of the last verified device run. Omitted and `null` mean the same thing. Owned by [collection-metadata.md](../../../../docs/dev/core/collection-metadata.md). |
| `wiring` | object | `{ version: 1, notes }`, where `notes` maps `<graph id>/<node id>` to a map of pin control id → free text. Owned by [wiring-tab-architecture.md](../../../../docs/dev/view-system/wiring-tab-architecture.md). |
| `diagram` | object | `{ version: 1, fileName, caption, svg }`, the imported wiring picture. Same page. |

A missing optional block is a silent shape upgrade, never a repair: the reader fills it in and the
collection stays clean.

## The graph record

| Key | Type | Value |
| --- | --- | --- |
| `id` | string | Unique inside the collection, e.g. `graph-1`. `wiring` notes and function-graph ids use it. |
| `name` | string | The graph's tab title. |
| `executionType` | string | `startup`, `continuous`, `event`, `irq` or `function`. See [signal-triggered-graphs.md](../../../../docs/dev/nodes/signal-triggered-graphs.md), [irq-node-system.md](../../../../docs/dev/nodes/irq-node-system.md) and [function-graphs.md](../../../../docs/dev/nodes/function-graphs.md). |
| `enabled` | boolean | Whether the graph is part of the deployed program. |
| `nodes` | array | The node records of [minimal-node.md](minimal-node.md). |
| `connections` | array | `{ fromNode, fromIndex, toNode, toIndex }`, see [connector-indices.md](connector-indices.md). |
| `documentationAreas` | array | The group boxes; each is `{ id, title, markdown, color, contentAlign, fontSize, bounds }`. Owned by [graph-panel-documentation-areas.md](../../../../docs/dev/view-system/graph-panel-documentation-areas.md). |
| `triggerName`, `signalNames`, `signalMode`, `runOnStart`, `triggerIntervalMs` | mixed | Event-trigger settings, plus the loop cadence: `triggerIntervalMs` is the period between the starts of two consecutive passes of a `continuous` graph (default `500`, clamped `0…60000`) and the other execution types ignore it. Write the defaults unless the document needs another cadence or is about signals. |
| `highlightColor` | string | The tab colour, e.g. `#5b7fc7`. |
| `viewportConfig` | object | `{ translateX, translateY, scale }`, the stored pan and zoom. |

The defaults for a plain graph are `triggerName: ""`, `signalNames: []`, `signalMode: "any"`,
`runOnStart: true`, `triggerIntervalMs: 500`, `documentationAreas: []` and
`viewportConfig: { "translateX": 0, "translateY": 0, "scale": 1 }`.
