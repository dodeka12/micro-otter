<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `irq` nodes

Every node type of Interrupts (`irq`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `irq` |
| Name | Interrupts |
| Version | `0.2.2` |
| Definitions | `node_pkgs/irq/node_definitions.json` |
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

## `irq.interrupt-input`

**Interrupt Input** · category `hardware` · execution phase `both`

Binds a digital pin to a GPIO interrupt and exposes the arriving edges as a boolean, a running
edge count and the current pin level. The interrupt name connects this input to the irq-mode
graphs and enable nodes that use the same name.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `triggered` | out | Triggered | `bool` | `bool` | `both` | True when an edge arrived since the last read. | — |
| 1 | `count` | out | Count | `int` | `int` | `both` | Edges seen since the program started. | — |
| 2 | `state` | out | State | `bool` | `bool` | `both` | Current pin level. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | Digital pin observed by the interrupt. | `control` |
| `trigger` | `dropdown` | `rising`, `falling`, `change`, `low`, `high` | Signal edge or level that fires the interrupt. | `control` |
| `pull` | `dropdown` | resolved at run time from `targetPinPull` | Optional internal pull resistor. | `control` |
| `debounceMs` | `number` | `0` … `10000`, step `1` | Minimum time between two accepted edges; 0 disables debouncing. | `control` |
| `triggerName` | `text` | — | Name that irq-mode graphs and interrupt-enable nodes use to reach this input. | `control` |

### Default control values

```json
{
    "pin": 0,
    "trigger": "rising",
    "debounceMs": 0,
    "triggerName": ""
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `irq.interrupt-enable`

**Interrupt Enable** · category `hardware` · execution phase `loop`

Enables or disables the interrupt input selected by name. A disabled interrupt still latches
edges, but irq-mode graphs waiting on that name stay suspended.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When off, waiting irq-mode graphs do not wake up. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `triggerName` | `dropdown` | resolved at run time from `irqTriggerNames` | Interrupt input this node enables or disables. | `control` |

### Default control values

```json
{
    "triggerName": ""
}
```

### Default input values

```json
{
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.
