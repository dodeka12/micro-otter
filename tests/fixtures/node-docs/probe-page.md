<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `probe` nodes

Every node type of Probe Nodes (`probe`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `probe` |
| Name | Probe Nodes |
| Version | `1.2.3` |
| Definitions | `node_pkgs/probe/node_definitions.json` |
| Node types | 2 |

Control values are the defaults a new node starts with; a control the type does not declare
cannot appear in a document. See [the graph JSON format](../graph-json-format.md) for the
document that holds a node and its values.

**Default input values** is the second seeded map: an input row's own default, which an
unwired port contributes. It is written into `inputDefaults`, the counterpart of
`controlValues`.

A connector's *Phase* cell and the execution phase in a type's heading follow one rule: an
`init` port carries initialization-phase data, a `loop` port loop-phase data, and `both`
either, so a wire may not cross from `init` to `loop`. The heading names the type's own
phase — `init` for a node that runs during initialization, `run` for the default, one in the
main loop. [The graph JSON format](../graph-json-format.md#phases) states that rule, and why a
control value decides which ports a document may wire.

## `probe.split`

**Split** · category `logic` · execution phase `run`

Routes one value to the port the mode names.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `in` | in | In | `float` | `float` | `both` | Value to route. | always |
| 1 | `left` | in | Left | `float` | `float` | `both` | Receives the value when the mode is left. | `mode=left` |
| 2 | `right` | in | Right | `float` | `float` | `both` | Receives the value when the mode is right. | `mode=right` |
| 0 | `out` | out | Out | `float` | `float` | `loop` | The routed value. | — |

The connector set depends on `mode`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `mode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `left` | Left | Sends the value to the left port. | `0 in`, `1 left` | — |
| `right` | Right | Sends the value to the right port. | `0 in`, `2 right` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `mode` | `dropdown` | `left`, `right` | Which port receives the value. | `control` |

### Default control values

```json
{
    "mode": "left"
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `probe.plain`

**Plain** · category `data` · execution phase `run`

Keeps one value.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `value` | in | Value | `float` | — | `both` | — | always |
| 0 | `value` | out | Value | `float` | — | `both` | — | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.
