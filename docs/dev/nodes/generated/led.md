<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `led` nodes

Every node type of LED (`led`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `led` |
| Name | LED |
| Version | `0.11.0` |
| Definitions | `node_pkgs/led/node_definitions.json` |
| Node types | 3 |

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

## `led.led-neopixel-output`

**LED Strip (NeoPixel)** · category `led` · execution phase `both`

Drives an addressable WS2812/SK6812 (NeoPixel) strip from a single data pin. Set Count to match
the physical number of LEDs and set Color Order and Color Model to match the hardware. For RGBW
strips the white byte is sent last, so a three-letter Color Order is extended with W
automatically. Unconnected channels are treated as 0. Single color uses Channel 0 for all three
color bytes (a scalar or an array of length Count); RGB uses Channels 0–2; RGBW uses Channels
0–3. To drive a single multi-color addressable LED such as a board's onboard RGB LED, set Count
to 1 and feed the channels with vars.array values of length Count in the 0..1 range.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the LED output is not updated. | always |
| 1 | `channel0` | in | Channel 0 | `vars.array` | `vars.array` | `loop` | Single-color intensity or red channel. | always |
| 2 | `channel1` | in | Channel 1 | `vars.array` | `vars.array` | `loop` | Green channel. | always |
| 3 | `channel2` | in | Channel 2 | `vars.array` | `vars.array` | `loop` | Blue channel. | always |
| 4 | `channel3` | in | Channel 3 | `vars.array` | `vars.array` | `loop` | White channel (RGBW only). | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | Data pin driving the strip. | `control` |
| `count` | `number` | `1` … `4096`, step `1` | Number of LEDs in the strip. Count must match the physical LED count; array values beyond Count are truncated and missing values stay dark. | `control` |
| `order` | `dropdown` | `GRB`, `RGB`, `BRG`, `RBG`, `GBR`, `BGR` | Color order of the strip protocol. For Color Model = RGBW the white byte (W) is appended automatically as the fourth byte. | `control` |
| `colorModel` | `dropdown` | `single`, `rgb`, `rgbw` | How channel values are interpreted: Single color uses Channel 0 for all three color bytes (a scalar or an array of length Count); RGB uses Channels 0–2; RGBW uses Channels 0–3. | `control` |

### Default control values

```json
{
    "pin": 2,
    "count": 60,
    "order": "GRB",
    "colorModel": "rgb"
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

## `led.led-pwm-strip-output`

**LED RGB Strip (PWM)** · category `led` · execution phase `both`

Drives a non-addressable RGB LED or strip whose red, green, and blue channels are wired to three
separate PWM pins. Feed the R, G, and B inputs with levels in the 0..1 range. Use this for
common-anode or common-cathode RGB LEDs; for addressable WS2812/SK6812 LEDs use the NeoPixel
node instead.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the LED output is not updated. | always |
| 1 | `r` | in | Red | `float`, `int` | `float`, `int` | `loop` | Red level (0..1). | always |
| 2 | `g` | in | Green | `float`, `int` | `float`, `int` | `loop` | Green level (0..1). | always |
| 3 | `b` | in | Blue | `float`, `int` | `float`, `int` | `loop` | Blue level (0..1). | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `redPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | PWM pin for the red channel. | `control` |
| `greenPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | PWM pin for the green channel. | `control` |
| `bluePin` | `dropdown` | resolved at run time from `targetPinsForCapability` | PWM pin for the blue channel. | `control` |

### Default control values

```json
{
    "redPin": 0,
    "greenPin": 1,
    "bluePin": 2
}
```

### Default input values

```json
{
    "enabled": true,
    "r": 0,
    "g": 0,
    "b": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `led.led-single-output`

**Single LED** · category `led` · execution phase `both`

Drives a single-color LED from one PWM pin. Value sets the brightness in the 0..1 range. For a
multi-color LED use the PWM RGB Strip node (three pins), or for an addressable LED use the
NeoPixel node with Count 1.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the LED output is not updated. | always |
| 1 | `value` | in | Value | `float`, `int` | `float`, `int` | `loop` | Brightness (0..1). | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | PWM pin driving the LED. | `control` |

### Default control values

```json
{
    "pin": 2
}
```

### Default input values

```json
{
    "enabled": true,
    "value": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.
