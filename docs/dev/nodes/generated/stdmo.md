<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `stdmo` nodes

Every node type of Standard Motion (`stdmo`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `stdmo` |
| Name | Standard Motion |
| Version | `1.4.0` |
| Definitions | `node_pkgs/stdmo/node_definitions.json` |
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

## `stdmo.servo`

**Servo** · category `hardware` · execution phase `run`

Sets the angle of a servo motor via PWM.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the servo is not driven. | always |
| 1 | `angle` | in | Angle | `float`, `int`, `double` | — | `both` | Desired servo angle (range min..max). | always |
| 0 | `angleOut` | out | Angle | `float` | — | `both` | Current servo angle. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | PWM pin driving the servo. | `control` |
| `minUs` | `number` | `500` … `2500`, step `10` | Pulse width for the minimum angle, in µs. | `control` |
| `maxUs` | `number` | `1500` … `3000`, step `10` | Pulse width for the maximum angle, in µs. | `control` |
| `rangeMin` | `number` | `-180` … `0`, step `1` | Angle mapped to the minimum pulse width. | `control` |
| `rangeMax` | `number` | `0` … `180`, step `1` | Angle mapped to the maximum pulse width. | `control` |
| `maxRate` | `number` | `1` … `720`, step `1` | Maximum rate of change in degrees per second. | `control` |

### Default control values

```json
{
    "pin": 0,
    "minUs": 1000,
    "maxUs": 2000,
    "rangeMin": -90,
    "rangeMax": 90,
    "maxRate": 180
}
```

### Default input values

```json
{
    "enabled": true,
    "angle": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.
