<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `core` nodes

Every node type of Core Nodes (`core`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `core` |
| Name | Core Nodes |
| Version | `1.30.0` |
| Definitions | `node_pkgs/core/node_definitions.json` |
| Node types | 20 |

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

## `core.const`

**Constant** · category `data` · execution phase `run`

Emits a custom constant of the selected data type, or a built-in special constant such as Pi,
Euler's number, or a degrees / radians conversion factor.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `out0` | out | Value | `float` | `float` | `both` | Constant value of the selected data type or the selected special constant. | — |

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `valueMode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `custom` | Custom | Emits a value you type in, in the data type you pick below. | — | `valueType`, `floatValue`, `intValue`, `boolValue`, `stringValue` |
| `special` | Special | Emits a built-in constant such as Pi, Euler's number, or a degrees/radians factor. | — | `specialValue` |

#### `valueType`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `float` | Float | Emits the number in the Float Value field, fractions included. | — | `floatValue` |
| `int` | Int | Emits the number in the Int Value field with the fractional part truncated. | — | `intValue` |
| `bool` | Bool | Emits the state of the Bool Value checkbox as True or False. | — | `boolValue` |
| `string` | String | Emits the text of the String Value field unchanged. | — | `stringValue` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `valueMode` | `dropdown` | `custom`, `special` | Emit a custom value or a built-in special constant. | `control` |
| `valueType` | `dropdown` | `float`, `int`, `bool`, `string` | Data type of the emitted value. | `control` |
| `floatValue` | `number` | `-100000` … `100000`, step `0.01` | Value emitted when Float is selected. | `control` |
| `intValue` | `number` | `-100000` … `100000`, step `1` | Value emitted when Int is selected. | `control` |
| `boolValue` | `checkbox` | `true`, `false` | Value emitted when Bool is selected. | `control` |
| `stringValue` | `text` | — | Value emitted when String is selected. | `control` |
| `specialValue` | `dropdown` | `pi`, `e`, `deg_to_rad`, `rad_to_deg` | Special constant emitted in Special mode. | `control` |

### Default control values

```json
{
    "valueMode": "custom",
    "valueType": "float",
    "floatValue": 50,
    "intValue": 50,
    "boolValue": false,
    "stringValue": "Hello",
    "specialValue": "pi"
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `core.print`

**Print** · category `debugging` · execution phase `run`

Prints the latest value it receives to the console while Enabled is true.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | Print only while this input is true. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Text printed before the value. | always |
| 2 | `in0` | in | Value | `any` | `any` | `both` | Value to print. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `title` | `text` | — | — | input `title` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{}
```

### Default input values

```json
{
    "enabled": true,
    "title": "Value"
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.math`

**Math** · category `calculation` · execution phase `run`

Applies the selected math operation to the provided inputs.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `in0` | in | In 1 | `float` | — | `both` | First operand. | always |
| 1 | `in1` | in | In 2 | `float` | — | `both` | Second operand. | `operation=add`, `operation=subtract`, `operation=multiply`, `operation=divide`, `operation=modulus`, `operation=power`, `operation=root`, `operation=log`, `operation=atan2` |
| 0 | `out0` | out | Out | `float` | — | `both` | Result of the selected operation. | — |

The connector set depends on `operation`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `operation`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `add` | Add | Adds the second operand to the first. | `0 in0`, `1 in1` | — |
| `subtract` | Subtract | Subtracts the second operand from the first. | `0 in0`, `1 in1` | — |
| `multiply` | Multiply | Multiplies the two operands. | `0 in0`, `1 in1` | — |
| `divide` | Divide | Divides the first operand by the second; a divisor of zero is an error at run time. | `0 in0`, `1 in1` | — |
| `modulus` | Modulus | Returns the remainder of the first operand divided by the second. | `0 in0`, `1 in1` | — |
| `power` | Power | Raises the first operand to the power of the second. | `0 in0`, `1 in1` | — |
| `root` | Nth Root | Returns the root of the first operand whose degree is the second operand. | `0 in0`, `1 in1` | — |
| `sqrt` | Square Root | Returns the square root of the first operand. | `0 in0` | — |
| `square` | Square | Multiplies the first operand by itself. | `0 in0` | — |
| `fraction` | Fraction | Returns the fractional part of the first operand. | `0 in0` | — |
| `round` | Round | Rounds the first operand to the number of decimal places you set. | `0 in0` | `decimalPlaces` |
| `floor` | Floor | Rounds the first operand down to the next whole number. | `0 in0` | — |
| `ceil` | Ceiling | Rounds the first operand up to the next whole number. | `0 in0` | — |
| `exp` | Exponential | Raises Euler's number to the first operand. | `0 in0` | — |
| `ln` | Natural Log | Returns the natural logarithm of the first operand. | `0 in0` | — |
| `log` | Logarithm | Returns the logarithm of the first operand to the base of the second. | `0 in0`, `1 in1` | — |
| `sin` | sin | Returns the sine of the first operand, read in the angle unit you set. | `0 in0` | `angleUnit` |
| `cos` | cos | Returns the cosine of the first operand, read in the angle unit you set. | `0 in0` | `angleUnit` |
| `tan` | tan | Returns the tangent of the first operand, read in the angle unit you set. | `0 in0` | `angleUnit` |
| `asin` | asin | Returns the arc sine of the first operand, reported in the angle unit you set. | `0 in0` | `angleUnit` |
| `acos` | acos | Returns the arc cosine of the first operand, reported in the angle unit you set. | `0 in0` | `angleUnit` |
| `atan` | atan | Returns the arc tangent of the first operand, reported in the angle unit you set. | `0 in0` | `angleUnit` |
| `atan2` | atan2 | Returns the arc tangent of the first operand over the second, in the angle unit you set. | `0 in0`, `1 in1` | `angleUnit` |
| `sinh` | sinh | Returns the hyperbolic sine of the first operand, in radians. | `0 in0` | — |
| `cosh` | cosh | Returns the hyperbolic cosine of the first operand, in radians. | `0 in0` | — |
| `tanh` | tanh | Returns the hyperbolic tangent of the first operand, in radians. | `0 in0` | — |
| `asinh` | asinh | Returns the inverse hyperbolic sine of the first operand. | `0 in0` | — |
| `acosh` | acosh | Returns the inverse hyperbolic cosine of the first operand. | `0 in0` | — |
| `atanh` | atanh | Returns the inverse hyperbolic tangent of the first operand. | `0 in0` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `operation` | `dropdown` | `add`, `subtract`, `multiply`, `divide`, `modulus`, `power`, `root`, `sqrt` … (+21) | Math operation to apply. | `control` |
| `angleUnit` | `dropdown` | `degrees`, `radians`, `percent` | Unit for trigonometric operations. | `control` |
| `decimalPlaces` | `number` | `0` … `6`, step `1` | Number of decimal places kept by the Round operation. | `control` |

### Default control values

```json
{
    "operation": "add",
    "angleUnit": "degrees",
    "decimalPlaces": 0
}
```

### Default input values

```json
{
    "in0": 0,
    "in1": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.range-adapt`

**Range Adapt** · category `calculation` · execution phase `run`

Adapts a numeric value to a range using clamp, wrap, ping-pong, or to-default mode. Clamp,
ping-pong, and to-default include both bounds; wrap maps the upper bound back to the lower
bound. The Minimum, Maximum, and Invert inputs drive the range and the optional mirroring; the
Default input is only read in To Default mode.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `value` | in | Value | `float`, `int` | `float`, `int` | `both` | Input value to adapt. | always |
| 1 | `default` | in | Default | `float`, `int` | `float`, `int` | `both` | Fallback value for To Default mode. | `mode=to-default` |
| 2 | `min` | in | Minimum | `float`, `int` | `float`, `int` | `both` | Lower bound of the output range. | always |
| 3 | `max` | in | Maximum | `float`, `int` | `float`, `int` | `both` | Upper bound of the output range. | always |
| 4 | `invert` | in | Invert | `bool` | — | `both` | Mirror the input across the range before applying the mode. | always |
| 0 | `value` | out | Value | `float` | `float`, `int` | `both` | Adapted output value. | — |

The connector set depends on `mode`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

Some port types follow the type that arrives at another port, so the types above are
the declaration and not the only ones a connection can carry. The *Types* cell states
what the declaration accepts.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `mode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `clamp` | Clamp | Limits the value to the Minimum..Maximum range, both bounds included. | `0 value`, `2 min`, `3 max`, `4 invert` | — |
| `wrap` | Wrap | Shifts a value outside the range by whole range widths, so the upper bound maps back to the lower one. | `0 value`, `2 min`, `3 max`, `4 invert` | — |
| `ping-pong` | Ping-Pong | Mirrors a value outside the range at each bound, so it bounces back and forth. | `0 value`, `2 min`, `3 max`, `4 invert` | — |
| `to-default` | To Default | Replaces a value outside the range with the Default input. | `0 value`, `1 default`, `2 min`, `3 max`, `4 invert` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `mode` | `dropdown` | `clamp`, `wrap`, `ping-pong`, `to-default` | How values outside the range are handled. | `control` |

### Default control values

```json
{
    "mode": "clamp"
}
```

### Default input values

```json
{
    "value": 0,
    "default": 0,
    "min": 0,
    "max": 100,
    "invert": false
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.range-convert`

**Range Convert** · category `calculation` · execution phase `run`

Maps a value from the input range to the output range with a linear, power (gamma), exponential,
or stepped transfer. Values outside the input range are clamped, so the output never leaves the
output range. Reversed bounds invert the transfer and equal input bounds map everything to Out
Min. The stepped transfer keeps a level until the next one starts, switches to the nearest
level, or switches to the next level early, as selected by Quantization.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `value` | in | Value | `float`, `int` | `float`, `int` | `both` | Input value to convert. | always |
| 1 | `inMin` | in | In Min | `float`, `int` | `float`, `int` | `both` | Lower bound of the input range. | always |
| 2 | `inMax` | in | In Max | `float`, `int` | `float`, `int` | `both` | Upper bound of the input range. | always |
| 3 | `outMin` | in | Out Min | `float`, `int` | `float`, `int` | `both` | Lower bound of the output range. | always |
| 4 | `outMax` | in | Out Max | `float`, `int` | `float`, `int` | `both` | Upper bound of the output range. | always |
| 5 | `power` | in | Exponent | `float`, `int` | `float`, `int` | `both` | Exponent applied to the normalized position, which gives gamma correction. | `conversion=power` |
| 6 | `sigma` | in | Sigma | `float`, `int` | `float`, `int` | `both` | Steepness of the exponential transfer. Small values concentrate the change near the lower bound. | `conversion=exponential` |
| 7 | `steps` | in | Steps | `float`, `int` | `float`, `int` | `both` | Number of discrete steps between the output bounds. | `conversion=stepped` |
| 0 | `value` | out | Value | `float` | `float` | `both` | Converted output value. | — |

The connector set depends on `conversion`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `conversion`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `linear` | Linear | Maps the value proportionally onto the output range. | `0 value`, `1 inMin`, `2 inMax`, `3 outMin`, `4 outMax` | — |
| `power` | Power | Shapes the mapped position with the Exponent input, which gives a gamma curve. | `0 value`, `1 inMin`, `2 inMax`, `3 outMin`, `4 outMax`, `5 power` | — |
| `exponential` | Exponential | Shapes the mapped position with an exponential curve whose steepness is the Sigma input. | `0 value`, `1 inMin`, `2 inMax`, `3 outMin`, `4 outMax`, `6 sigma` | — |
| `stepped` | Stepped | Splits the output range into the Steps levels and holds each one, with Quantization deciding where the next level starts. | `0 value`, `1 inMin`, `2 inMax`, `3 outMin`, `4 outMax`, `7 steps` | `quantization` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `conversion` | `dropdown` | `linear`, `power`, `exponential`, `stepped` | Transfer function used to map the input range onto the output range. | `control` |
| `quantization` | `dropdown` | `floor`, `nearest`, `ceil` | Level selection for the stepped transfer. Floor keeps a level until the next step starts, Nearest picks the closest level, and Ceiling switches to the next level as soon as the step starts. | `control` |

### Default control values

```json
{
    "conversion": "linear",
    "quantization": "floor"
}
```

### Default input values

```json
{
    "value": 0,
    "inMin": 0,
    "inMax": 100,
    "outMin": 0,
    "outMax": 100,
    "power": 2,
    "sigma": 0.51,
    "steps": 4
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.compare`

**Compare** · category `logic` · execution phase `run`

Compares two numeric inputs with the selected comparison operator.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `in0` | in | A | `int`, `float`, `double` | — | `both` | First value to compare. | always |
| 1 | `in1` | in | B | `int`, `float`, `double` | — | `both` | Second value to compare. | always |
| 0 | `out0` | out | Result | `bool` | — | `both` | True when the comparison is satisfied. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `operation` | `dropdown` | `less_than`, `less_than_equal`, `equal`, `greater_than`, `greater_than_equal` | Comparison operator. | `control` |
| `epsilon` | `number` | `0` … `100000`, step `0.0001` | Tolerance for equality comparisons. | `control` |

### Default control values

```json
{
    "operation": "equal",
    "epsilon": 0
}
```

### Default input values

```json
{
    "in0": 0,
    "in1": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.logic`

**Logic** · category `logic` · execution phase `run`

Applies boolean logic operations to input values.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `in0` | in | A | `bool` | — | `both` | First boolean operand. | always |
| 1 | `in1` | in | B | `bool` | — | `both` | Second boolean operand. | `operation=and`, `operation=or`, `operation=nor`, `operation=nand`, `operation=xor` |
| 0 | `out0` | out | Result | `bool` | — | `both` | Result of the selected logic operation. | — |

The connector set depends on `operation`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `operation`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `and` | AND | Emits True only when both operands are true. | `0 in0`, `1 in1` | — |
| `or` | OR | Emits True when either operand is true. | `0 in0`, `1 in1` | — |
| `not` | NOT | Emits the inverse of the first operand and ignores the second. | `0 in0` | — |
| `nor` | NOR | Emits True only when neither operand is true. | `0 in0`, `1 in1` | — |
| `nand` | NAND | Emits True unless both operands are true. | `0 in0`, `1 in1` | — |
| `xor` | XOR | Emits True when exactly one operand is true. | `0 in0`, `1 in1` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `operation` | `dropdown` | `and`, `or`, `not`, `nor`, `nand`, `xor` | Logic operation to apply. | `control` |

### Default control values

```json
{
    "operation": "and"
}
```

### Default input values

```json
{
    "in0": false,
    "in1": false
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.time`

**Time** · category `time` · execution phase `run`

Emits uptime and delta time in selected units.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `out0` | out | Now | `float` | — | `both` | Uptime since startup. | — |
| 1 | `out1` | out | Delta | `float` | — | `both` | Time since the previous loop. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `unit` | `dropdown` | `seconds`, `milliseconds`, `microseconds` | Time unit of the outputs. | `control` |

### Default control values

```json
{
    "unit": "seconds"
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `core.memoryInfo`

**Memory Info** · category `debugging` · execution phase `run`

Reports free heap memory in KB and optionally triggers GC before reading.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `out0` | out | Free KB | `int` | `int` | `both` | Free heap memory in kilobytes. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `runGcBeforeRead` | `checkbox` | `true`, `false` | Run garbage collection before reading. | `control` |

### Default control values

```json
{
    "runGcBeforeRead": true
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `core.adc-input`

**ADC Input** · category `hardware` · execution phase `both`

Reads an analog pin via the ADC and outputs the measured voltage (0-3.3 V).

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `voltage` | out | Voltage | `float` | `float` | `both` | Measured voltage at the ADC pin (0-3.3 V). | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | ADC pin to read. | `control` |

### Default control values

```json
{
    "pin": 1
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `core.adc-array`

**ADC Block** · category `hardware` · execution phase `both`

Captures a block of ADC samples at a fixed rate and outputs the block as an array. The capture
blocks the rest of the graph for samples / rate seconds (64 samples at 5 kHz ≈ 13 ms); keep the
block short for a responsive Web View.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `samples` | out | Samples | `vars.array` | `vars.array` | `loop` | Captured voltages (0-3.3 V), oldest sample first. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | ADC pin to sample. | `control` |
| `sampleRate` | `dropdown` | `1000`, `2000`, `5000`, `10000` | Samples per second. Block time = samples / rate. | `control` |
| `blockSamples` | `dropdown` | `16`, `32`, `64`, `128` | Array length. Long blocks block the graph longer. | `control` |

### Default control values

```json
{
    "pin": 1,
    "sampleRate": 5000,
    "blockSamples": 64
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `core.dac-output`

**DAC Output** · category `hardware` · execution phase `both`

Writes an analog voltage (0-3.3 V) to a DAC pin.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the DAC output is not updated. | always |
| 1 | `value` | in | Value | `float`, `int`, `double` | — | `both` | Voltage to write (0-3.3 V). | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | DAC pin to write. | `control` |

### Default control values

```json
{
    "pin": 25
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

## `core.digital-input`

**Digital Input** · category `hardware` · execution phase `both`

Reads a digital pin and outputs its boolean value.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `value` | out | Value | `bool` | `bool` | `both` | Current digital pin value. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | Digital pin to read. | `control` |
| `pull` | `dropdown` | resolved at run time from `targetPinPull` | Optional internal pull resistor. | `control` |

### Default control values

```json
{
    "pin": 0
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `core.digital-output`

**Digital Output** · category `hardware` · execution phase `both`

Writes a boolean value to a digital output pin.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the digital output is not driven. | always |
| 1 | `value` | in | Value | `bool` | — | `both` | Value to write to the pin. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pin` | `dropdown` | resolved at run time from `targetPinsForCapability` | Digital pin to write. | `control` |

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
    "value": false
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.voltage-divider`

**Voltage Divider** · category `calculation` · execution phase `run`

Scales an input voltage by a resistor divider ratio to recover the source voltage.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `value` | in | Value | `float`, `int`, `double` | — | `both` | Measured voltage at the divider midpoint. | always |
| 0 | `voltage` | out | Voltage | `float` | `float` | `both` | Recovered source voltage. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `topK` | `number` | `1` … `1000`, step `1` | Top divider resistor in kΩ (toward the source). | `control` |
| `bottomK` | `number` | `1` … `1000`, step `1` | Bottom divider resistor in kΩ (toward ground). | `control` |

### Default control values

```json
{
    "topK": 100,
    "bottomK": 22
}
```

### Default input values

```json
{
    "value": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.select`

**Select** · category `logic` · execution phase `run`

Chooses one of two values from a boolean condition; unconnected values become None.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `condition` | in | Condition | `bool` | `bool` | `both` | True picks the true value, false picks the false value. | always |
| 1 | `trueValue` | in | True Value | `any` | `any` | `both` | Value used while the condition is true. | always |
| 2 | `falseValue` | in | False Value | `any` | `any` | `both` | Value used while the condition is false. | always |
| 0 | `value` | out | Value | `any` | `bool`, `int`, `float`, `string`, `core.tuple` | `both` | — | — |

Some port types follow the type that arrives at another port, so the types above are
the declaration and not the only ones a connection can carry. The *Types* cell states
what the declaration accepts.

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "condition": true,
    "trueValue": "ON",
    "falseValue": "OFF"
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.select-index`

**Select by Index** · category `logic` · execution phase `run`

Forwards one of up to eight values chosen by a zero-based index; an index outside the active
range becomes None and an unconnected value forwards its integer default.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `index` | in | Index | `int`, `float` | `int`, `float` | `both` | Zero-based index of the value to forward; fractions are truncated and an index below 0 or at/above the active value count yields None. | always |
| 1 | `value_1` | in | Value 1 | `any` | `any` | `both` | Value forwarded at index 0; unconnected it forwards its integer default (0 unless changed). | always |
| 2 | `value_2` | in | Value 2 | `any` | `any` | `both` | Value forwarded at index 1; unconnected it forwards its integer default (0 unless changed). | always |
| 3 | `value_3` | in | Value 3 | `any` | `any` | `both` | Value forwarded at index 2; unconnected it forwards its integer default (0 unless changed). | `count=3`, `count=4`, `count=5`, `count=6`, `count=7`, `count=8` |
| 4 | `value_4` | in | Value 4 | `any` | `any` | `both` | Value forwarded at index 3; unconnected it forwards its integer default (0 unless changed). | `count=4`, `count=5`, `count=6`, `count=7`, `count=8` |
| 5 | `value_5` | in | Value 5 | `any` | `any` | `both` | Value forwarded at index 4; unconnected it forwards its integer default (0 unless changed). | `count=5`, `count=6`, `count=7`, `count=8` |
| 6 | `value_6` | in | Value 6 | `any` | `any` | `both` | Value forwarded at index 5; unconnected it forwards its integer default (0 unless changed). | `count=6`, `count=7`, `count=8` |
| 7 | `value_7` | in | Value 7 | `any` | `any` | `both` | Value forwarded at index 6; unconnected it forwards its integer default (0 unless changed). | `count=7`, `count=8` |
| 8 | `value_8` | in | Value 8 | `any` | `any` | `both` | Value forwarded at index 7; unconnected it forwards its integer default (0 unless changed). | `count=8` |
| 0 | `value` | out | Value | `any` | `bool`, `int`, `float`, `string`, `core.tuple` | `both` | Value at the selected index; None when the index is out of range and the integer default when that value is unconnected. | — |

The connector set depends on `count`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

Some port types follow the type that arrives at another port, so the types above are
the declaration and not the only ones a connection can carry. The *Types* cell states
what the declaration accepts.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `count`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `2` | 2 | Forwards one of the 2 value inputs, chosen by the zero-based index. | `0 index`, `1 value_1`, `2 value_2` | — |
| `3` | 3 | Forwards one of the 3 value inputs, chosen by the zero-based index. | `0 index`, `1 value_1`, `2 value_2`, `3 value_3` | — |
| `4` | 4 | Forwards one of the 4 value inputs, chosen by the zero-based index. | `0 index`, `1 value_1`, `2 value_2`, `3 value_3`, `4 value_4` | — |
| `5` | 5 | Forwards one of the 5 value inputs, chosen by the zero-based index. | `0 index`, `1 value_1`, `2 value_2`, `3 value_3`, `4 value_4`, `5 value_5` | — |
| `6` | 6 | Forwards one of the 6 value inputs, chosen by the zero-based index. | `0 index`, `1 value_1`, `2 value_2`, `3 value_3`, `4 value_4`, `5 value_5`, `6 value_6` | — |
| `7` | 7 | Forwards one of the 7 value inputs, chosen by the zero-based index. | `0 index`, `1 value_1`, `2 value_2`, `3 value_3`, `4 value_4`, `5 value_5`, `6 value_6`, `7 value_7` | — |
| `8` | 8 | Forwards one of the 8 value inputs, chosen by the zero-based index. | `0 index`, `1 value_1`, `2 value_2`, `3 value_3`, `4 value_4`, `5 value_5`, `6 value_6`, `7 value_7`, `8 value_8` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `count` | `dropdown` | `2`, `3`, `4`, `5`, `6`, `7`, `8` | — | `control` |

### Default control values

```json
{
    "count": 2
}
```

### Default input values

```json
{
    "index": 0,
    "value_1": 0,
    "value_2": 0,
    "value_3": 0,
    "value_4": 0,
    "value_5": 0,
    "value_6": 0,
    "value_7": 0,
    "value_8": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `core.compose`

**Compose** · category `data` · execution phase `run`

Collects connected values into one immutable heterogeneous tuple; unconnected positions become
None.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `item_1` | in | Item 1 | `any` | `any` | `both` | Value placed at tuple position 1; left unconnected it becomes None. | always |
| 1 | `item_2` | in | Item 2 | `any` | `any` | `both` | Value placed at tuple position 2; left unconnected it becomes None. | always |
| 2 | `item_3` | in | Item 3 | `any` | `any` | `both` | Value placed at tuple position 3; left unconnected it becomes None. | `count=3`, `count=4`, `count=5`, `count=6`, `count=7`, `count=8` |
| 3 | `item_4` | in | Item 4 | `any` | `any` | `both` | Value placed at tuple position 4; left unconnected it becomes None. | `count=4`, `count=5`, `count=6`, `count=7`, `count=8` |
| 4 | `item_5` | in | Item 5 | `any` | `any` | `both` | Value placed at tuple position 5; left unconnected it becomes None. | `count=5`, `count=6`, `count=7`, `count=8` |
| 5 | `item_6` | in | Item 6 | `any` | `any` | `both` | Value placed at tuple position 6; left unconnected it becomes None. | `count=6`, `count=7`, `count=8` |
| 6 | `item_7` | in | Item 7 | `any` | `any` | `both` | Value placed at tuple position 7; left unconnected it becomes None. | `count=7`, `count=8` |
| 7 | `item_8` | in | Item 8 | `any` | `any` | `both` | Value placed at tuple position 8; left unconnected it becomes None. | `count=8` |
| 0 | `tuple` | out | Tuple | `core.tuple` | `core.tuple` | `both` | The composed tuple holding the selected number of positions. | — |

The connector set depends on `count`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `count`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `2` | 2 | Collects the 2 item inputs into one tuple; an unconnected position becomes None. | `0 item_1`, `1 item_2` | — |
| `3` | 3 | Collects the 3 item inputs into one tuple; an unconnected position becomes None. | `0 item_1`, `1 item_2`, `2 item_3` | — |
| `4` | 4 | Collects the 4 item inputs into one tuple; an unconnected position becomes None. | `0 item_1`, `1 item_2`, `2 item_3`, `3 item_4` | — |
| `5` | 5 | Collects the 5 item inputs into one tuple; an unconnected position becomes None. | `0 item_1`, `1 item_2`, `2 item_3`, `3 item_4`, `4 item_5` | — |
| `6` | 6 | Collects the 6 item inputs into one tuple; an unconnected position becomes None. | `0 item_1`, `1 item_2`, `2 item_3`, `3 item_4`, `4 item_5`, `5 item_6` | — |
| `7` | 7 | Collects the 7 item inputs into one tuple; an unconnected position becomes None. | `0 item_1`, `1 item_2`, `2 item_3`, `3 item_4`, `4 item_5`, `5 item_6`, `6 item_7` | — |
| `8` | 8 | Collects the 8 item inputs into one tuple; an unconnected position becomes None. | `0 item_1`, `1 item_2`, `2 item_3`, `3 item_4`, `4 item_5`, `5 item_6`, `6 item_7`, `7 item_8` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `count` | `dropdown` | `2`, `3`, `4`, `5`, `6`, `7`, `8` | Number of active tuple positions. | `control` |

### Default control values

```json
{
    "count": 2
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `core.decompose`

**Decompose** · category `data` · execution phase `run`

Reads one tuple position by position; positions the tuple does not have become None.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `tuple` | in | Tuple | `core.tuple` | `core.tuple` | `both` | Tuple whose positions are read. | always |
| 0 | `item_1` | out | Item 1 | `any` | `any` | `both` | Position 1 of the tuple, or None when the tuple is shorter. | — |
| 1 | `item_2` | out | Item 2 | `any` | `any` | `both` | Position 2 of the tuple, or None when the tuple is shorter. | — |
| 2 | `item_3` | out | Item 3 | `any` | `any` | `both` | Position 3 of the tuple, or None when the tuple is shorter. | — |
| 3 | `item_4` | out | Item 4 | `any` | `any` | `both` | Position 4 of the tuple, or None when the tuple is shorter. | — |
| 4 | `item_5` | out | Item 5 | `any` | `any` | `both` | Position 5 of the tuple, or None when the tuple is shorter. | — |
| 5 | `item_6` | out | Item 6 | `any` | `any` | `both` | Position 6 of the tuple, or None when the tuple is shorter. | — |
| 6 | `item_7` | out | Item 7 | `any` | `any` | `both` | Position 7 of the tuple, or None when the tuple is shorter. | — |
| 7 | `item_8` | out | Item 8 | `any` | `any` | `both` | Position 8 of the tuple, or None when the tuple is shorter. | — |

The connector set depends on `count`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

An output row prints an em dash in *Shown for*, because `count` narrows the output
list: the option table of that control below states which outputs each option keeps.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `count`

| Value | Label | Description | Shows ports | Shows controls | Shows outputs |
| --- | --- | --- | --- | --- | --- |
| `2` | 2 | — | — | — | `item_1`, `item_2` |
| `3` | 3 | — | — | — | `item_1`, `item_2`, `item_3` |
| `4` | 4 | — | — | — | `item_1`, `item_2`, `item_3`, `item_4` |
| `5` | 5 | — | — | — | `item_1`, `item_2`, `item_3`, `item_4`, `item_5` |
| `6` | 6 | — | — | — | `item_1`, `item_2`, `item_3`, `item_4`, `item_5`, `item_6` |
| `7` | 7 | — | — | — | `item_1`, `item_2`, `item_3`, `item_4`, `item_5`, `item_6`, `item_7` |
| `8` | 8 | — | — | — | `item_1`, `item_2`, `item_3`, `item_4`, `item_5`, `item_6`, `item_7`, `item_8` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `count` | `dropdown` | `2`, `3`, `4`, `5`, `6`, `7`, `8` | Number of active tuple positions. | `control` |

### Default control values

```json
{
    "count": 2
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `core.tuple-select`

**Tuple Select** · category `data` · execution phase `run`

Returns the value at one zero-based tuple position; the selected index mode decides what an
out-of-range position reads.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `tuple` | in | Tuple | `core.tuple` | `core.tuple` | `both` | Tuple whose position is read. | always |
| 1 | `index` | in | Index | `int`, `float` | `int`, `float` | `both` | Zero-based position to read; fractions are truncated and the selected index mode decides how a position outside the tuple is resolved. | always |
| 2 | `default` | in | Default | `int` | `int` | `both` | Value read instead of the element when the position is out of range in Default Value mode. | `indexMode=default` |
| 0 | `value` | out | Value | `any` | `any` | `both` | Value at the selected position; Default Value mode falls back to the Default connector when the tuple is missing, not a tuple, or too short. | — |

The connector set depends on `indexMode`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `indexMode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `default` | Default Value | Reads the Default input for a position outside the tuple. | `0 tuple`, `1 index`, `2 default` | — |
| `clamp` | Clamp | Reads the first or last element for a position outside the tuple. | `0 tuple`, `1 index` | — |
| `wrap` | Wrap | Wraps a position outside the tuple around its length. | `0 tuple`, `1 index` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `indexMode` | `dropdown` | `default`, `clamp`, `wrap` | How a position outside 0..len-1 is resolved: return the default value, clamp to the first or last position, or wrap around the tuple. | `control` |

### Default control values

```json
{
    "indexMode": "default"
}
```

### Default input values

```json
{
    "index": 0,
    "default": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.
