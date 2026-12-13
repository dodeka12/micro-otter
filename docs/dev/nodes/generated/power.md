<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `power` nodes

Every node type of Power (`power`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `power` |
| Name | Power |
| Version | `0.5.1` |
| Definitions | `node_pkgs/power/node_definitions.json` |
| Node types | 1 |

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

## `power.battery-monitor`

**Battery Monitor** · category `power` · execution phase `both`

Reads a resistor-divided pack voltage via ADC and outputs the pack voltage plus warning and
low-battery flags.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `voltage` | out | Voltage | `float` | `float` | `both` | Measured pack voltage in volts. | — |
| 1 | `warn` | out | Warn | `bool` | `bool` | `both` | True when the pack is at or below the warning threshold (per-cell). | — |
| 2 | `low` | out | Low | `bool` | `bool` | `both` | True when the pack is at or below the cutoff threshold. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `adcPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | ADC pin connected to the voltage-divider midpoint. | `control` |
| `topK` | `number` | `1` … `1000`, step `1` | Top divider resistor in kΩ (toward the pack). | `control` |
| `bottomK` | `number` | `1` … `1000`, step `1` | Bottom divider resistor in kΩ (toward ground). | `control` |
| `cells` | `number` | `1` … `8`, step `1` | Number of series cells in the pack. | `control` |
| `warnVPerCell` | `number` | `2.5` … `4.5`, step `0.05` | Per-cell voltage below which the pack is flagged low (warning). | `control` |
| `cutVPerCell` | `number` | `2.5` … `4.5`, step `0.05` | Per-cell voltage at which the pack is considered empty (cutoff). | `control` |

### Default control values

```json
{
    "adcPin": 1,
    "topK": 100,
    "bottomK": 22,
    "cells": 4,
    "warnVPerCell": 3.4,
    "cutVPerCell": 3.1
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.
