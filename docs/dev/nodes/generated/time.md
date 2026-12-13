<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `time` nodes

Every node type of Time (`time`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `time` |
| Name | Time |
| Version | `0.13.1` |
| Definitions | `node_pkgs/time/node_definitions.json` |
| Node types | 6 |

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

## `time.time-service`

**Time Service** · category `time` · execution phase `loop`

Fetches the time via NTP, sets the device clock to local time and runs in its own background
task. The node has no outputs: the loop only updates its configuration.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `server` | in | Server | `string` | `string` | `loop` | SNTP server host name. An empty value falls back to pool.ntp.org. | always |
| 1 | `interval` | in | Interval (min) | `int`, `float` | `int`, `float` | `loop` | Minutes between two NTP fetches (1 to 1440). | always |
| 2 | `timezone` | in | Timezone | `float` | `float` | `loop` | UTC offset in whole hours for this collection (-12 to +14, half hours allowed). | always |
| 3 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | Enable the background time synchronisation. | always |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "server": "pool.ntp.org",
    "interval": 60,
    "timezone": 0,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `time.time-status`

**Time Status** · category `time` · execution phase `loop`

Reports the epoch, the sync flag and the age of the last successful sync of the time service. It
reads the running service, so it needs no inputs.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `epoch` | out | Epoch | `int` | `int` | `loop` | Current UTC epoch in seconds (derived from the last NTP sync). | — |
| 1 | `synced` | out | Synced | `bool` | `bool` | `loop` | True once the service has synchronised at least once. | — |
| 2 | `age` | out | Age | `int` | `int` | `loop` | Seconds since the last successful sync, or -1 before the first sync. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `time.time-clock-parts`

**Clock Parts** · category `time` · execution phase `loop`

Outputs hour, minute and second for an epoch, by default for the device clock.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `epoch` | in | Epoch | `int` | `int` | `loop` | UTC epoch in seconds. -1 uses the device clock (the default). | always |
| 1 | `timezone` | in | Timezone | `float` | `float` | `loop` | UTC offset in hours (-12 to +14). -100 inherits the timezone of the time-service node (the default). | always |
| 0 | `hour` | out | Hour | `int` | `int` | `loop` | Local hour (0 to 23). | — |
| 1 | `minute` | out | Minute | `int` | `int` | `loop` | Local minute (0 to 59). | — |
| 2 | `second` | out | Second | `int` | `int` | `loop` | Local second (0 to 59). | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "epoch": -1,
    "timezone": -100
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `time.time-date-parts`

**Date Parts** · category `time` · execution phase `loop`

Outputs year, month, day and weekday for an epoch, by default for the device clock. The weekday
is 0 for Monday to 6 for Sunday.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `epoch` | in | Epoch | `int` | `int` | `loop` | UTC epoch in seconds. -1 uses the device clock (the default). | always |
| 1 | `timezone` | in | Timezone | `float` | `float` | `loop` | UTC offset in hours (-12 to +14). -100 inherits the timezone of the time-service node (the default). | always |
| 0 | `year` | out | Year | `int` | `int` | `loop` | Local year. | — |
| 1 | `month` | out | Month | `int` | `int` | `loop` | Local month (1 to 12). | — |
| 2 | `day` | out | Day | `int` | `int` | `loop` | Local day of month (1 to 31). | — |
| 3 | `weekday` | out | Weekday | `int` | `int` | `loop` | Local weekday (0 = Monday, 6 = Sunday). | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "epoch": -1,
    "timezone": -100
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `time.time-between`

**Time Between** · category `time` · execution phase `loop`

True while the local time is inside an HH:MM window. The end is exclusive and a window past
midnight (for example 22:00 to 06:00) is supported.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `epoch` | in | Epoch | `int` | `int` | `loop` | UTC epoch in seconds. -1 uses the device clock (the default). | always |
| 1 | `timezone` | in | Timezone | `float` | `float` | `loop` | UTC offset in hours (-12 to +14). -100 inherits the timezone of the time-service node (the default). | always |
| 0 | `active` | out | Active | `bool` | `bool` | `loop` | True while the local time is inside the window. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `start` | `text` | — | HH:MM in local time; the start instant is inside the window. | `control` |
| `end` | `text` | — | HH:MM in local time, exclusive; earlier than the start means the window runs past midnight. | `control` |

### Default control values

```json
{
    "start": "08:00",
    "end": "17:00"
}
```

### Default input values

```json
{
    "epoch": -1,
    "timezone": -100
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `time.time-format`

**Format Time** · category `time` · execution phase `loop`

Formats an epoch with a small strftime-like pattern. Supported specifiers: %Y %m %d %H %M %S %j
%%.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `epoch` | in | Epoch | `int` | `int` | `loop` | UTC epoch in seconds. -1 uses the device clock (the default). | always |
| 1 | `timezone` | in | Timezone | `float` | `float` | `loop` | UTC offset in hours (-12 to +14). -100 inherits the timezone of the time-service node (the default). | always |
| 0 | `text` | out | Text | `string` | `string` | `loop` | The formatted local time. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pattern` | `text` | — | Pattern with %Y %m %d %H %M %S %j %% support. | `control` |

### Default control values

```json
{
    "pattern": "%Y-%m-%d %H:%M:%S"
}
```

### Default input values

```json
{
    "epoch": -1,
    "timezone": -100
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.
