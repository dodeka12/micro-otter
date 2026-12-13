# The nine stored keys

A node record holds exactly these nine keys, in this order, and nothing else:

| Key | Type | Value |
| --- | --- | --- |
| `id` | string | Node id, unique inside its graph. The writer emits a string; a number loads too, but do not mix the two styles in one graph. |
| `type` | string | The fully qualified type id, e.g. `core.const`. Must be a type a shipped node package provides — the generated reference lists them all. |
| `userName` | object or `null` | The user's own name as a locale map, e.g. `{ "en": "Threshold" }`. `null` when the user never renamed the node; a locale without an entry falls back to the type's title. |
| `x`, `y` | number | The node's position in graph coordinates. |
| `width` | number | The stored width in pixels. A node the user resized keeps this value; the definition's default and its `maxWidth` clamp apply when it is absent or too large. |
| `collapsed` | boolean | Whether the node body is collapsed. |
| `controlValues` | object | Map from control id to value. Paste the type's **Default control values** block from the generated reference and change only what you mean to change. |
| `inputDefaults` | object | Map from **input id** to the value that input uses while nothing is wired to it. Keys the definition does not declare are pruned on load. `{}` is correct when the document has no opinion. |

Minimal node:

```json
{
    "id": "1",
    "type": "core.const",
    "userName": null,
    "x": 80,
    "y": 120,
    "width": 180,
    "collapsed": false,
    "controlValues": { "valueMode": "custom", "valueType": "float", "floatValue": 21.5 },
    "inputDefaults": {}
}
```

A partial `controlValues` map is legal: a control the document leaves out is seeded from the
definition's default, so only the values that matter have to be written. A *misspelled* control id is
a different case — the loader drops the key silently and the validator reports it.

## What is not stored, and why

Everything a node draws comes from its definition at load — hydration:

| Derived at load | Source |
| --- | --- |
| `inputs`, `outputs` | the type's connectors, in declaration order, which is what a connection's index counts |
| `controls` | the type's control declarations |
| `typeName`, `title` | the type's localized title (plus `userName` for the display name) |
| `icon`, `color` | the type's presentation fields |
| `height` | the type's declared height, given the control rows that survived |

Writing any of them is ignored at load, so a document that carries them is larger than necessary and
misleading to the next reader. The one exception is a *legacy* document written by an older build: it
still carries those blocks, and they are replaced by the current definitions on load.

A node whose `type` no package provides is a placeholder: it keeps its position, width and wires,
draws the message from `core/missing-node-type-issue.ts`, and blocks transpile and deploy with that one
message.
