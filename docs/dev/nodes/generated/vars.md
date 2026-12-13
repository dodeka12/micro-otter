<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `vars` nodes

Every node type of Variables (`vars`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `vars` |
| Name | Variables |
| Version | `0.72.1` |
| Definitions | `node_pkgs/vars/node_definitions.json` |
| Node types | 12 |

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

## `vars.var-read`

**Variable Read** · category `data` · execution phase `run`

Reads the current value of a named store entry, or the fallback input when missing.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `store` | in | Store | `string` | `string` | `loop` | Name of the store namespace to read from. | always |
| 1 | `value` | in | Default | `float`, `int`, `bool`, `string`, `vars.array` | `float`, `int`, `bool`, `string`, `vars.array` | `loop` | Value used when the store entry does not exist. | always |
| 0 | `value` | out | Value | `any` | `any` | `loop` | Current value of the store entry. | — |

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `name`

The option list of `name` is resolved at run time from `varNames`: the definition declares no option to print here, and a document writes one of the values that source offers.

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `name` | `dropdown` | resolved at run time from `varNames` | Use an existing variable of the selected store, or declare a new one. | `control` |
| `customStore` | `text` | — | Namespace used when “New store…” is selected above. Empty falls back to "default". | `control` |
| `customName` | `text` | — | Name of the variable this node declares, used when “Declare variable…” is selected above. | `control` |

### Default control values

```json
{
    "name": "",
    "customStore": "",
    "customName": ""
}
```

### Default input values

```json
{
    "store": "default",
    "value": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.var-write`

**Variable Write** · category `data` · execution phase `run`

Writes a value to a named store entry, creating it on first write.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the variable store is not updated. | always |
| 1 | `store` | in | Store | `string` | `string` | `loop` | Name of the store namespace to write to. | always |
| 2 | `value` | in | Value | `float`, `int`, `bool`, `string`, `vars.array` | `float`, `int`, `bool`, `string`, `vars.array` | `loop` | Value to store. | always |

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `name`

The option list of `name` is resolved at run time from `varNames`: the definition declares no option to print here, and a document writes one of the values that source offers.

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `name` | `dropdown` | resolved at run time from `varNames` | Use an existing variable of the selected store, or declare a new one. | `control` |
| `customStore` | `text` | — | Namespace used when “New store…” is selected above. Empty falls back to "default". | `control` |
| `customName` | `text` | — | Name of the variable this node declares, used when “Declare variable…” is selected above. | `control` |

### Default control values

```json
{
    "name": "",
    "customStore": "",
    "customName": ""
}
```

### Default input values

```json
{
    "enabled": true,
    "store": "default",
    "value": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.array-generate`

**Array Generate** · category `data` · execution phase `run`

Provides a float array of the given length and reuses its buffer between loop passes.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `count` | in | Length | `float`, `int` | `float`, `int` | `loop` | Number of elements to generate. | always |
| 0 | `out` | out | Array | `vars.array` | `vars.array` | `loop` | Generated array. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "count": 60
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.array-math`

**Array Math** · category `data` · execution phase `run`

Applies an element-wise operation or a reduction to scalar and/or array operands.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `a` | in | A | `float`, `int`, `bool`, `vars.array` | `float`, `int`, `bool`, `vars.array` | `loop` | First operand (scalar or array). | always |
| 1 | `b` | in | B | `float`, `int`, `bool`, `vars.array` | `float`, `int`, `bool`, `vars.array` | `loop` | Second operand (scalar or array). | `operation=add`, `operation=subtract`, `operation=multiply`, `operation=divide`, `operation=modulus`, `operation=power`, `operation=root`, `operation=log`, `operation=atan2` |
| 0 | `out` | out | Result | `vars.array` | `vars.array` | `loop` | Result array or scalar reduction. | — |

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
| `add` | Add | Adds the two operands element-wise. | `0 a`, `1 b` | `clamp` |
| `subtract` | Subtract | Subtracts the second operand from the first element-wise. | `0 a`, `1 b` | `clamp` |
| `multiply` | Multiply | Multiplies the two operands element-wise. | `0 a`, `1 b` | `clamp` |
| `divide` | Divide | Divides the first operand by the second element-wise; a divisor of zero yields 0. | `0 a`, `1 b` | `clamp` |
| `modulus` | Modulus | Returns the remainder of the division element-wise; a divisor of zero yields 0. | `0 a`, `1 b` | `clamp` |
| `power` | Power | Raises the first operand to the power of the second element-wise. | `0 a`, `1 b` | `clamp` |
| `root` | Nth Root | Returns the element-wise root of the first operand whose degree is the second. | `0 a`, `1 b` | `clamp` |
| `sqrt` | Square Root | Returns the square root of every element. | `0 a` | `clamp` |
| `square` | Square | Multiplies every element by itself. | `0 a` | `clamp` |
| `fraction` | Fraction | Returns the fractional part of every element. | `0 a` | `clamp` |
| `exp` | Exponential | Raises Euler's number to every element. | `0 a` | `clamp` |
| `ln` | Natural Log | Returns the natural logarithm of every element. | `0 a` | `clamp` |
| `log` | Logarithm | Returns the logarithm of the first operand to the base of the second element-wise. | `0 a`, `1 b` | `clamp` |
| `floor` | Floor | Rounds every element down to the next whole number. | `0 a` | `clamp` |
| `ceil` | Ceiling | Rounds every element up to the next whole number. | `0 a` | `clamp` |
| `round` | Round | Rounds every element to the number of decimal places you set. | `0 a` | `clamp`, `decimalPlaces` |
| `sin` | sin | Returns the sine of every element, read in the angle unit you set. | `0 a` | `clamp`, `angleUnit` |
| `cos` | cos | Returns the cosine of every element, read in the angle unit you set. | `0 a` | `clamp`, `angleUnit` |
| `tan` | tan | Returns the tangent of every element, read in the angle unit you set. | `0 a` | `clamp`, `angleUnit` |
| `asin` | asin | Returns the arc sine of every element, reported in the angle unit you set. | `0 a` | `clamp`, `angleUnit` |
| `acos` | acos | Returns the arc cosine of every element, reported in the angle unit you set. | `0 a` | `clamp`, `angleUnit` |
| `atan` | atan | Returns the arc tangent of every element, reported in the angle unit you set. | `0 a` | `clamp`, `angleUnit` |
| `atan2` | atan2 | Returns the element-wise arc tangent of the first operand over the second. | `0 a`, `1 b` | `clamp`, `angleUnit` |
| `sinh` | sinh | Returns the hyperbolic sine of every element, in radians. | `0 a` | `clamp` |
| `cosh` | cosh | Returns the hyperbolic cosine of every element, in radians. | `0 a` | `clamp` |
| `tanh` | tanh | Returns the hyperbolic tangent of every element, in radians. | `0 a` | `clamp` |
| `asinh` | asinh | Returns the inverse hyperbolic sine of every element. | `0 a` | `clamp` |
| `acosh` | acosh | Returns the inverse hyperbolic cosine of every element. | `0 a` | `clamp` |
| `atanh` | atanh | Returns the inverse hyperbolic tangent of every element. | `0 a` | `clamp` |
| `length` | Length | Returns the element count as a one-element array. | `0 a` | — |
| `min` | Minimum | Returns the lowest value among the highest Percent percent of the elements, so 100 reads the plain minimum. | `0 a` | `clamp`, `percent` |
| `max` | Maximum | Returns the highest value among the lowest Percent percent of the elements, so 100 reads the plain maximum. | `0 a` | `clamp`, `percent` |
| `mean` | Mean | Returns the arithmetic mean as a one-element array. | `0 a` | `clamp` |
| `median` | Median | Returns the median as a one-element array and averages the two middle values of an even element count. | `0 a` | `clamp` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `operation` | `dropdown` | `add`, `subtract`, `multiply`, `divide`, `modulus`, `power`, `root`, `sqrt` … (+26) | Operation to apply (element-wise or reduction). | `control` |
| `angleUnit` | `dropdown` | `degrees`, `radians`, `percent` | Unit for trigonometric operations. | `control` |
| `decimalPlaces` | `number` | `0` … `6`, step `1` | Number of decimal places kept by the Round operation. | `control` |
| `percent` | `number` | `0` … `100`, step `1` | Portion of the array used by Minimum/Maximum; 100 uses the full array and 0 selects one element. | `control` |
| `clamp` | `checkbox` | `true`, `false` | Clamp the result to 0..1. | `control` |

### Default control values

```json
{
    "operation": "add",
    "angleUnit": "degrees",
    "decimalPlaces": 0,
    "percent": 100,
    "clamp": false
}
```

### Default input values

```json
{
    "a": 0,
    "b": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.var-store-save`

**Store Save** · category `data` · execution phase `loop`

Saves a store namespace to var_store/<name>.json on a rising edge of the save input.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the variable store is not updated. | always |
| 1 | `save` | in | Save | `bool` | `bool` | `loop` | Trigger saving on a rising edge. | always |
| 2 | `name` | in | Store | `string` | `string` | `loop` | Name of the store namespace to save. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `save` | `checkbox` | `true`, `false` | — | input `save` |
| `name` | `text` | — | — | input `name` |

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
    "save": false,
    "name": "default"
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.var-store-load`

**Store Load** · category `data` · execution phase `loop`

Loads a store namespace from var_store/<name>.json on a rising edge of the load input.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `load` | in | Load | `bool` | `bool` | `loop` | Trigger loading on a rising edge. | always |
| 1 | `name` | in | Store | `string` | `string` | `loop` | Name of the store namespace to load. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `load` | `checkbox` | `true`, `false` | — | input `load` |
| `name` | `text` | — | — | input `name` |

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
    "load": false,
    "name": "default"
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.array-modify`

**Array Modify** · category `data` · execution phase `run`

Shifts, repeats, ping-pongs, concatenates, or interlaces an array; shift can wrap or pad with
zero, in place or on a copy.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `in` | in | Array | `vars.array` | `vars.array` | `loop` | Array to modify. | always |
| 1 | `amount` | in | Amount | `float`, `int` | `float`, `int` | `loop` | Number of positions to shift (can be negative). | `modifyType=shift` |
| 2 | `other` | in | Other Array | `vars.array` | `vars.array` | `loop` | Array concatenated after or interleaved into the first array. | `modifyType=concat`, `modifyType=interlace` |
| 3 | `count` | in | Count | `float`, `int` | `float`, `int` | `loop` | Number of repetitions (repeat) or ping-pong blocks. | `modifyType=repeat`, `modifyType=pingPong` |
| 4 | `step` | in | Step | `float`, `int` | `float`, `int` | `loop` | Insert one value of the other array every n positions. | `modifyType=interlace` |
| 5 | `offset` | in | Offset | `float`, `int` | `float`, `int` | `loop` | Output index of the first inserted value. | `modifyType=interlace` |
| 0 | `out` | out | Array | `vars.array` | `vars.array` | `loop` | Modified array. | — |

The connector set depends on `modifyType`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `modifyType`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `shift` | Shift | Slides the elements by Amount positions, either wrapping around or padding the vacated slots with zero. | `0 in`, `1 amount` | `wrap`, `clamp`, `inplace` |
| `repeat` | Repeat | Repeats the array Count times as consecutive copies. | `0 in`, `3 count` | `clamp` |
| `pingPong` | Ping-Pong | Repeats the array Count times, alternating forward and backward. | `0 in`, `3 count` | `clamp` |
| `concat` | Concat | Appends the Other Array input after this array. | `0 in`, `2 other` | `clamp` |
| `interlace` | Interlace | Merges the Other Array input in, placing one of its values every Step output slots and the first one at Offset. | `0 in`, `2 other`, `4 step`, `5 offset` | `clamp` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `modifyType` | `dropdown` | `shift`, `repeat`, `pingPong`, `concat`, `interlace` | How the array is modified. | `control` |
| `wrap` | `checkbox` | `true`, `false` | Wrap elements around the edges instead of filling with zero. | `control` |
| `clamp` | `checkbox` | `true`, `false` | Clamp the result to 0..1. | `control` |
| `inplace` | `checkbox` | `true`, `false` | Write into the input array instead of modifying a copy. | `control` |

### Default control values

```json
{
    "modifyType": "shift",
    "wrap": true,
    "clamp": false,
    "inplace": false
}
```

### Default input values

```json
{
    "amount": 0,
    "count": 1,
    "step": 2,
    "offset": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.array-select`

**Array Select** · category `data` · execution phase `run`

Returns one array element, or resolves an out-of-range index through the Index Mode setting.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `array` | in | Array | `vars.array` | `vars.array` | `loop` | Array to read from. | always |
| 1 | `index` | in | Index | `float`, `int` | `float`, `int` | `loop` | Element position to read; fractions are truncated. | always |
| 2 | `default` | in | Default | `float`, `int` | `float`, `int` | `loop` | Value returned for an out-of-range index when Index Mode is 'Default Value'. | `indexMode=default` |
| 0 | `value` | out | Value | `float` | `float` | `loop` | Element at the index, resolved according to Index Mode. | — |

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
| `default` | Default Value | Reads the Default input for an index outside the array. | `0 array`, `1 index`, `2 default` | — |
| `clamp` | Clamp | Reads the first or last element for an index outside the array. | `0 array`, `1 index` | — |
| `wrap` | Wrap | Wraps an index outside the array around its length. | `0 array`, `1 index` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `indexMode` | `dropdown` | `default`, `clamp`, `wrap` | How an index outside 0..len-1 is resolved: read the default value, clamp to the first or last element, or wrap around the array. | `control` |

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

## `vars.array-set`

**Array Set** · category `data` · execution phase `run`

Sets values into an array (set, set at indices, fill, ramp, steps, hat, sine, square, sawtooth,
random uniform or random normal), either in place or on a copy.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `in` | in | Array | `vars.array` | `vars.array` | `loop` | Array to write into. | always |
| 1 | `index` | in | Index | `float`, `int` | `float`, `int` | `loop` | Start index for the set operation. | `setType=set` |
| 2 | `value` | in | Value | `float`, `int`, `vars.array` | `float`, `int`, `vars.array` | `loop` | Value or array of values to write. | `setType=set`, `setType=setIndices`, `setType=fill` |
| 3 | `indices` | in | Indices | `vars.array` | `vars.array` | `loop` | Array of target indices (floored to integers). | `setType=setIndices` |
| 4 | `start` | in | Start | `float`, `int` | `float`, `int` | `loop` | First index of the range (floored to an integer). | `setType=fill`, `setType=ramp`, `setType=steps`, `setType=hat`, `setType=sin`, `setType=square`, `setType=sawtooth` |
| 5 | `width` | in | Width | `float`, `int` | `float`, `int` | `loop` | Number of indices, or -1 for up to the last index, -2 for the penultimate, etc. (floored to an integer). | `setType=fill`, `setType=ramp`, `setType=hat` |
| 6 | `stepWidth` | in | Step Width | `float`, `int` | `float`, `int` | `loop` | Width of each step in indices (floored to an integer). | `setType=steps` |
| 7 | `numSteps` | in | Steps | `float`, `int` | `float`, `int` | `loop` | Number of steps (floored to an integer). | `setType=steps` |
| 8 | `min` | in | Min | `float`, `int` | `float`, `int` | `loop` | Lower value (ramp start, hat base, steps start or random range/cut). | `setType=ramp`, `setType=steps`, `setType=hat`, `setType=randomUniform`, `setType=randomNormal` |
| 9 | `max` | in | Max | `float`, `int` | `float`, `int` | `loop` | Upper value (ramp end, hat top, steps end or random range/cut). | `setType=ramp`, `setType=steps`, `setType=hat`, `setType=randomUniform`, `setType=randomNormal` |
| 10 | `period` | in | Period | `float`, `int` | `float`, `int` | `loop` | Length of one period in samples (float, so partial periods are possible). | `setType=sin`, `setType=square`, `setType=sawtooth` |
| 11 | `periodCount` | in | Period Count | `float`, `int` | `float`, `int` | `loop` | Number of periods to generate. A wave writes Period × Period Count samples from Start and stops at the end of the array; indices outside that span keep their previous value. | `setType=sin`, `setType=square`, `setType=sawtooth` |
| 12 | `phase` | in | Phase | `float`, `int` | `float`, `int` | `loop` | Wave phase offset in radians. | `setType=sin`, `setType=square`, `setType=sawtooth` |
| 13 | `amplitude` | in | Amplitude | `float`, `int` | `float`, `int` | `loop` | Wave amplitude around the offset. | `setType=sin`, `setType=square`, `setType=sawtooth` |
| 14 | `offset` | in | Offset | `float`, `int` | `float`, `int` | `loop` | Wave centre value. | `setType=sin`, `setType=square`, `setType=sawtooth` |
| 15 | `mean` | in | Mean | `float`, `int` | `float`, `int` | `loop` | Mean of the normal distribution. | `setType=randomNormal` |
| 16 | `stdDev` | in | Std. Dev. | `float`, `int` | `float`, `int` | `loop` | Standard deviation of the normal distribution. | `setType=randomNormal` |
| 17 | `fillValue` | in | Fill Value | `float`, `int` | `float`, `int` | `loop` | Value written into the slots a multi-place shift vacates. Ignored unless Index Mode is Shift. | `setType=set`, `setType=setIndices` |
| 0 | `out` | out | Array | `vars.array` | `vars.array` | `loop` | Array with values set. | — |

The connector set depends on `setType`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `setType`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `set` | Set | Writes one value at one index; every other entry keeps its value. | `0 in`, `1 index`, `2 value`, `17 fillValue` | `indexMode`, `inplace`, `clamp` |
| `setIndices` | Set at Indices | Writes one value at each index listed in the Indices array. | `0 in`, `3 indices`, `2 value`, `17 fillValue` | `indexMode`, `inplace`, `clamp` |
| `fill` | Fill | Writes the same value into every slot of the range. | `0 in`, `2 value`, `4 start`, `5 width` | `inplace`, `clamp` |
| `ramp` | Ramp | Rises linearly from the minimum to the maximum across the range. | `0 in`, `4 start`, `5 width`, `8 min`, `9 max` | `inplace`, `clamp` |
| `steps` | Steps | Writes a staircase of evenly spaced values, each repeated for one step width. | `0 in`, `4 start`, `6 stepWidth`, `7 numSteps`, `8 min`, `9 max` | `inplace`, `clamp` |
| `hat` | Hat | Rises from the minimum to the maximum at the centre and falls back, forming a hat. | `0 in`, `4 start`, `5 width`, `8 min`, `9 max` | `inplace`, `clamp` |
| `sin` | Sine | Writes a sine over Period × Period Count samples from Start, phase in radians around the offset. | `0 in`, `4 start`, `10 period`, `11 periodCount`, `12 phase`, `13 amplitude`, `14 offset` | `inplace`, `clamp` |
| `square` | Square | Writes a square wave over Period × Period Count samples from Start, phase in radians around the offset. | `0 in`, `4 start`, `10 period`, `11 periodCount`, `12 phase`, `13 amplitude`, `14 offset` | `inplace`, `clamp` |
| `sawtooth` | Sawtooth | Writes a sawtooth over Period × Period Count samples from Start, phase in radians around the offset. | `0 in`, `4 start`, `10 period`, `11 periodCount`, `12 phase`, `13 amplitude`, `14 offset` | `inplace`, `clamp` |
| `randomUniform` | Random Uniform | Fills the range with values drawn uniformly between the minimum and the maximum. | `0 in`, `8 min`, `9 max` | `inplace`, `clamp` |
| `randomNormal` | Random Normal | Fills the range with normally distributed values, clamped to the minimum and maximum. | `0 in`, `8 min`, `9 max`, `15 mean`, `16 stdDev` | `inplace`, `clamp` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `setType` | `dropdown` | `set`, `setIndices`, `fill`, `ramp`, `steps`, `hat`, `sin`, `square` … (+3) | How values are written into the array. | `control` |
| `indexMode` | `dropdown` | `clamp`, `wrap`, `shift` | How an out-of-range index is resolved, and whether an overrunning sub-array wraps to the beginning or stops at the end. Shift slides the array by the full deficit of an out-of-range index, writes on the edge it slid towards, and fills only the slots the slide vacates with Fill Value. | `control` |
| `inplace` | `checkbox` | `true`, `false` | Write into the input array instead of modifying a copy. | `control` |
| `clamp` | `checkbox` | `true`, `false` | Clamp the result to 0..1. | `control` |

### Default control values

```json
{
    "setType": "set",
    "indexMode": "clamp",
    "inplace": false,
    "clamp": false
}
```

### Default input values

```json
{
    "index": 0,
    "value": 0,
    "start": 0,
    "width": -1,
    "stepWidth": 1,
    "numSteps": 2,
    "min": 0,
    "max": 1,
    "period": 30,
    "periodCount": 1,
    "phase": 0,
    "amplitude": 0.5,
    "offset": 0.5,
    "mean": 0.5,
    "stdDev": 0.15,
    "fillValue": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.random-value`

**Random Value** · category `data` · execution phase `run`

Emits one uniform or normal sample per pass, as a float or a rounded integer.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `min` | in | Min | `float`, `int` | `float`, `int` | `loop` | Lowest output value (uniform range or normal cut). | always |
| 1 | `max` | in | Max | `float`, `int` | `float`, `int` | `loop` | Highest output value (uniform range or normal cut). | always |
| 2 | `mean` | in | Mean | `float`, `int` | `float`, `int` | `loop` | Mean of the normal distribution. | `distribution=normal` |
| 3 | `stdDev` | in | Std. Dev. | `float`, `int` | `float`, `int` | `loop` | Standard deviation of the normal distribution. | `distribution=normal` |
| 0 | `out` | out | Value | `float`, `int` | `float` | `loop` | One random sample per pass. | — |

The connector set depends on `distribution`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `distribution`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `uniform` | Uniform | Draws one value evenly distributed between Min and Max. | `0 min`, `1 max` | — |
| `normal` | Normal | Draws one value around Mean with the spread of Std. Dev., cut to the Min..Max range. | `0 min`, `1 max`, `2 mean`, `3 stdDev` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `distribution` | `dropdown` | `uniform`, `normal` | Distribution to sample from: a uniform range or a normal distribution cut to the range. | `control` |
| `valueType` | `dropdown` | `float`, `int` | Float returns the raw sample, Integer rounds it to the nearest whole number. | `control` |

### Default control values

```json
{
    "distribution": "uniform",
    "valueType": "float"
}
```

### Default input values

```json
{
    "min": 0,
    "max": 1,
    "mean": 0.5,
    "stdDev": 0.15
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.random-seed`

**Random Seed** · category `data` · execution phase `loop`

Seeds the random generator all random nodes share, once per enabled/seed change.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | Applies the seed while enabled. | always |
| 1 | `seed` | in | Seed | `float`, `int` | `float`, `int` | `both` | Seed value for the shared random generator. | always |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "enabled": true,
    "seed": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `vars.signal-post`

**Post Signal** · category `data` · execution phase `run`

Posts a named pulse signal that event-triggered graphs can wait on.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When off, the node neither posts nor advances its edge state. | always |
| 1 | `fire` | in | Fire | `bool` | `bool` | `loop` | Value whose rising edge posts the signal. | always |

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `signal`

The option list of `signal` is resolved at run time from `signalNames`: the definition declares no option to print here, and a document writes one of the values that source offers.

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `signal` | `dropdown` | resolved at run time from `signalNames` | Use an existing signal, leave it unset to disable the node, or define a new one. | `control` |
| `customSignal` | `text` | — | Signal name used when "Define signal…" is selected above. | `control` |
| `once` | `checkbox` | `true`, `false` | When unchecked, the signal posts on every run while fire is true. | `control` |

### Default control values

```json
{
    "signal": "",
    "customSignal": "",
    "once": true
}
```

### Default input values

```json
{
    "enabled": true,
    "fire": false
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.
