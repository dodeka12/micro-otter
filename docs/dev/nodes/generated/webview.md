<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `webview` nodes

Every node type of Web View (`webview`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `webview` |
| Name | Web View |
| Version | `1.44.0` |
| Definitions | `node_pkgs/webview/node_definitions.json` |
| Node types | 21 |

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

## `webview.web-root`

**Web Root** · category `webview` · execution phase `init`

Defines the root of a web view tree and creates the default root page.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `root` | out | Root | `web.element` | `web.element` | `init` | The root web element of the page. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `title` | `text` | — | Title shown in the browser tab. | `control` |
| `refreshIntervalMs` | `number` | `100` … `60000`, step `100` | How often the page pulls fresh values from the device, in milliseconds. | `control` |

### Default control values

```json
{
    "title": "Micro Otter",
    "refreshIntervalMs": 1000
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `webview.web-page`

**Web Page** · category `webview` · execution phase `init`

Defines an explicit page under the root page.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `element` | out | Element | `web.element` | `web.element` | `init` | The rendered web element. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `pageName` | `text` | — | Unique page path shown in the URL. | `control` |

### Default control values

```json
{
    "pageName": ""
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `webview.row`

**Row** · category `webview` · execution phase `init`

Defines a row layout element.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `init` | Parent element to place this element into. | always |
| 0 | `column_1` | out | Column 1 | `web.element` | `web.element` | `init` | Column 1 layout slot. | — |
| 1 | `column_2` | out | Column 2 | `web.element` | `web.element` | `init` | Column 2 layout slot. | — |
| 2 | `column_3` | out | Column 3 | `web.element` | `web.element` | `init` | Column 3 layout slot. | — |
| 3 | `column_4` | out | Column 4 | `web.element` | `web.element` | `init` | Column 4 layout slot. | — |

The connector set depends on `columnCount`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

An output row prints an em dash in *Shown for*, because `columnCount` narrows the output
list: the option table of that control below states which outputs each option keeps.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `columnCount`

| Value | Label | Description | Shows ports | Shows controls | Shows outputs |
| --- | --- | --- | --- | --- | --- |
| `1` | 1 | — | — | — | `column_1` |
| `2` | 2 | — | — | — | `column_1`, `column_2` |
| `3` | 3 | — | — | — | `column_1`, `column_2`, `column_3` |
| `4` | 4 | — | — | — | `column_1`, `column_2`, `column_3`, `column_4` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `columnCount` | `dropdown` | `1`, `2`, `3`, `4` | Number of visible columns. | `control` |

### Default control values

```json
{
    "columnCount": 1
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `webview.column`

**Column** · category `webview` · execution phase `init`

Defines a column layout element.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `init` | Parent element to place this element into. | always |
| 0 | `row_1` | out | Row 1 | `web.element` | `web.element` | `init` | Row 1 layout slot. | — |
| 1 | `row_2` | out | Row 2 | `web.element` | `web.element` | `init` | Row 2 layout slot. | — |
| 2 | `row_3` | out | Row 3 | `web.element` | `web.element` | `init` | Row 3 layout slot. | — |
| 3 | `row_4` | out | Row 4 | `web.element` | `web.element` | `init` | Row 4 layout slot. | — |
| 4 | `row_5` | out | Row 5 | `web.element` | `web.element` | `init` | Row 5 layout slot. | — |
| 5 | `row_6` | out | Row 6 | `web.element` | `web.element` | `init` | Row 6 layout slot. | — |
| 6 | `row_7` | out | Row 7 | `web.element` | `web.element` | `init` | Row 7 layout slot. | — |
| 7 | `row_8` | out | Row 8 | `web.element` | `web.element` | `init` | Row 8 layout slot. | — |
| 8 | `row_9` | out | Row 9 | `web.element` | `web.element` | `init` | Row 9 layout slot. | — |
| 9 | `row_10` | out | Row 10 | `web.element` | `web.element` | `init` | Row 10 layout slot. | — |

The connector set depends on `rowCount`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

An output row prints an em dash in *Shown for*, because `rowCount` narrows the output
list: the option table of that control below states which outputs each option keeps.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `rowCount`

| Value | Label | Description | Shows ports | Shows controls | Shows outputs |
| --- | --- | --- | --- | --- | --- |
| `1` | 1 | — | — | — | `row_1` |
| `2` | 2 | — | — | — | `row_1`, `row_2` |
| `3` | 3 | — | — | — | `row_1`, `row_2`, `row_3` |
| `4` | 4 | — | — | — | `row_1`, `row_2`, `row_3`, `row_4` |
| `5` | 5 | — | — | — | `row_1`, `row_2`, `row_3`, `row_4`, `row_5` |
| `6` | 6 | — | — | — | `row_1`, `row_2`, `row_3`, `row_4`, `row_5`, `row_6` |
| `7` | 7 | — | — | — | `row_1`, `row_2`, `row_3`, `row_4`, `row_5`, `row_6`, `row_7` |
| `8` | 8 | — | — | — | `row_1`, `row_2`, `row_3`, `row_4`, `row_5`, `row_6`, `row_7`, `row_8` |
| `9` | 9 | — | — | — | `row_1`, `row_2`, `row_3`, `row_4`, `row_5`, `row_6`, `row_7`, `row_8`, `row_9` |
| `10` | 10 | — | — | — | `row_1`, `row_2`, `row_3`, `row_4`, `row_5`, `row_6`, `row_7`, `row_8`, `row_9`, `row_10` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `rowCount` | `dropdown` | `1`, `2`, `3`, `4`, `5`, `6`, `7`, `8` … (+2) | Number of visible rows. | `control` |

### Default control values

```json
{
    "rowCount": 1
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `webview.content`

**Content** · category `webview` · execution phase `both`

Defines content within a web element.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Text displayed for the content. | always |
| 2 | `value` | in | Value | `float` | `float` | `both` | Numeric value displayed for the content. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `title` | `text` | — | — | input `title` |
| `value` | `number` | step `1` | — | input `value` |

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
    "title": "",
    "value": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.value-table`

**Value Table** · category `webview` · execution phase `both`

Displays up to five label/value rows with dynamic row visibility.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `label_1` | in | Label 1 | `string` | `string` | `both` | Label for row 1. | always |
| 2 | `value_1` | in | Value 1 | `float` | `float` | `both` | Value for row 1. | always |
| 3 | `label_2` | in | Label 2 | `string` | `string` | `both` | Label for row 2. | `rowCount=2`, `rowCount=3`, `rowCount=4`, `rowCount=5` |
| 4 | `value_2` | in | Value 2 | `float` | `float` | `both` | Value for row 2. | `rowCount=2`, `rowCount=3`, `rowCount=4`, `rowCount=5` |
| 5 | `label_3` | in | Label 3 | `string` | `string` | `both` | Label for row 3. | `rowCount=3`, `rowCount=4`, `rowCount=5` |
| 6 | `value_3` | in | Value 3 | `float` | `float` | `both` | Value for row 3. | `rowCount=3`, `rowCount=4`, `rowCount=5` |
| 7 | `label_4` | in | Label 4 | `string` | `string` | `both` | Label for row 4. | `rowCount=4`, `rowCount=5` |
| 8 | `value_4` | in | Value 4 | `float` | `float` | `both` | Value for row 4. | `rowCount=4`, `rowCount=5` |
| 9 | `label_5` | in | Label 5 | `string` | `string` | `both` | Label for row 5. | `rowCount=5` |
| 10 | `value_5` | in | Value 5 | `float` | `float` | `both` | Value for row 5. | `rowCount=5` |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |

The connector set depends on `rowCount`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `rowCount`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `1` | 1 | Shows one label/value row and hides the remaining row inputs. | `0 parent`, `1 label_1`, `2 value_1` | — |
| `2` | 2 | Shows the first two label/value rows and hides the remaining row inputs. | `0 parent`, `1 label_1`, `2 value_1`, `3 label_2`, `4 value_2` | — |
| `3` | 3 | Shows the first three label/value rows and hides the remaining row inputs. | `0 parent`, `1 label_1`, `2 value_1`, `3 label_2`, `4 value_2`, `5 label_3`, `6 value_3` | — |
| `4` | 4 | Shows the first four label/value rows and hides the remaining row inputs. | `0 parent`, `1 label_1`, `2 value_1`, `3 label_2`, `4 value_2`, `5 label_3`, `6 value_3`, `7 label_4`, `8 value_4` | — |
| `5` | 5 | Shows all five label/value rows. | `0 parent`, `1 label_1`, `2 value_1`, `3 label_2`, `4 value_2`, `5 label_3`, `6 value_3`, `7 label_4`, `8 value_4`, `9 label_5`, `10 value_5` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `rowCount` | `dropdown` | `1`, `2`, `3`, `4`, `5` | Number of visible rows. | `control` |
| `decimalPlaces` | `number` | `0` … `6`, step `1` | Number of decimal places shown for values. | `control` |
| `defaultLabel1` | `text` | — | — | input `label_1` |
| `defaultValue1` | `number` | step `1` | — | input `value_1` |
| `defaultLabel2` | `text` | — | — | input `label_2` |
| `defaultValue2` | `number` | step `1` | — | input `value_2` |
| `defaultLabel3` | `text` | — | — | input `label_3` |
| `defaultValue3` | `number` | step `1` | — | input `value_3` |
| `defaultLabel4` | `text` | — | — | input `label_4` |
| `defaultValue4` | `number` | step `1` | — | input `value_4` |
| `defaultLabel5` | `text` | — | — | input `label_5` |
| `defaultValue5` | `number` | step `1` | — | input `value_5` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "rowCount": 1,
    "decimalPlaces": 2
}
```

### Default input values

```json
{
    "label_1": "",
    "value_1": 0,
    "label_2": "",
    "value_2": 0,
    "label_3": "",
    "value_3": 0,
    "label_4": "",
    "value_4": 0,
    "label_5": "",
    "value_5": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.radar-display`

**Radar Display** · category `webview` · execution phase `both`

Displays a configurable partial-disk radar visualization with up to 360 slices.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `pieceIndex` | in | Piece Index | `int`, `float` | `int`, `float` | `both` | Index of the radar piece to highlight. | always |
| 2 | `pieceRadiusNormalized` | in | Piece Radius | `int`, `float` | `int`, `float` | `both` | Normalized radius (0..1) of the radar piece. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `maxRadiusPx` | `number` | ≥ `1`, step `1` | Maximum radius of the radar disk in pixels. | `control` |
| `startAngleDeg` | `number` | step `1` | Start angle of the visible arc in degrees. | `control` |
| `endAngleDeg` | `number` | step `1` | End angle of the visible arc in degrees. | `control` |
| `pieceCount` | `number` | `1` … `360`, step `1` | Number of segments in the radar disk. | `control` |
| `fillColor` | `color` | — | Fill color of the segments. | `control` |
| `initialRadiusNormalized` | `number` | `0` … `1`, step `0.01` | Initial normalized radius (0..1) of the displayed pieces. | `control` |
| `pieceIndex` | `number` | step `1` | — | input `pieceIndex` |
| `pieceRadiusNormalized` | `number` | `0` … `1`, step `0.01` | — | input `pieceRadiusNormalized` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "maxRadiusPx": 64,
    "startAngleDeg": -90,
    "endAngleDeg": 90,
    "pieceCount": 24,
    "fillColor": "#70d6ff",
    "initialRadiusNormalized": 0
}
```

### Default input values

```json
{
    "pieceIndex": 0,
    "pieceRadiusNormalized": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.joystick-display`

**Joystick Display** · category `webview` · execution phase `both`

Displays joystick direction and magnitude with configurable outer and inner disk styling.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `useUserInput` | in | Use User Input | `bool` | `bool` | `both` | When true, user input updates the joystick; otherwise only the axis inputs drive it. | always |
| 2 | `axis1` | in | Axis 1 | `int`, `float` | `int`, `float` | `both` | Horizontal axis value in the -1..1 range. | always |
| 3 | `axis2` | in | Axis 2 | `int`, `float` | `int`, `float` | `both` | Vertical axis value in the -1..1 range. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |
| 1 | `axis1` | out | Axis 1 | `float` | `float` | `both` | Current horizontal axis value. | — |
| 2 | `axis2` | out | Axis 2 | `float` | `float` | `both` | Current vertical axis value. | — |
| 3 | `changed` | out | Changed | `bool` | `bool` | `both` | True for one tick when the resolved value changes. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `outerRadiusPx` | `number` | ≥ `1`, step `1` | Outer disk radius in pixels. | `control` |
| `outerStrokeWidthPx` | `number` | ≥ `0`, step `0.5` | Outer ring stroke width in pixels. | `control` |
| `outerStrokeColor` | `color` | — | Outer ring stroke color. | `control` |
| `outerFillColor` | `color` | — | Outer ring fill color. | `control` |
| `innerRadiusPx` | `number` | ≥ `1`, step `1` | Inner disk radius in pixels. | `control` |
| `innerFillColor` | `color` | — | Inner disk fill color. | `control` |
| `showDegreeMarks` | `checkbox` | `true`, `false` | Show degree tick marks around the outer ring. | `control` |
| `degreeMarkIntervalDeg` | `dropdown` | `15`, `30`, `45`, `90` | Spacing between degree marks in degrees. | `control` |
| `degreeMarkColor` | `color` | — | Color of the degree marks. | `control` |
| `recenterOnRelease` | `checkbox` | `true`, `false` | Return the joystick to center when released. | `control` |
| `useUserInput` | `checkbox` | `true`, `false` | — | input `useUserInput` |
| `axis1` | `number` | `-1` … `1`, step `0.01` | — | input `axis1` |
| `axis2` | `number` | `-1` … `1`, step `0.01` | — | input `axis2` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "outerRadiusPx": 64,
    "outerStrokeWidthPx": 2,
    "outerStrokeColor": "#8db5ff",
    "outerFillColor": "#0f1526",
    "innerRadiusPx": 10,
    "innerFillColor": "#70d6ff",
    "showDegreeMarks": true,
    "degreeMarkIntervalDeg": 30,
    "degreeMarkColor": "#7fa1d6",
    "recenterOnRelease": true
}
```

### Default input values

```json
{
    "useUserInput": false,
    "axis1": 0,
    "axis2": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.graph-display`

**Line Graph** · category `webview` · execution phase `both`

Plots a single-series line graph from a y array or an x/y array pair, with a title input,
automatic or manual axis ranges, labels, and a configurable height.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Graph title; the control value is used while the input is unconnected. | always |
| 2 | `x` | in | X Values | `vars.array` | `vars.array` | `both` | Optional x values; unconnected falls back to the original y indices. | always |
| 3 | `y` | in | Y Values | `vars.array` | `vars.array` | `both` | Values to plot; an empty or unconnected array draws an empty graph instead of failing. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `yRangeMode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `auto` | Automatic | Derives the y axis range from the plotted values. | — | — |
| `manual` | Manual | Fixes the y axis range to the Minimum Y and Maximum Y controls. | — | `minY`, `maxY` |

#### `xRangeMode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `auto` | Automatic | Derives the x axis range from the plotted values. | — | — |
| `manual` | Manual | Fixes the x axis range to the Minimum X and Maximum X controls. | — | `minX`, `maxX` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `yRangeMode` | `dropdown` | `auto`, `manual` | Derive the y axis range from the data or use the manual bounds below. | `control` |
| `minY` | `number` | `-100000` … `100000`, step `0.1` | Lower y axis bound; only used when the y range mode is manual. | `control` |
| `maxY` | `number` | `-100000` … `100000`, step `0.1` | Upper y axis bound; only used when the y range mode is manual. | `control` |
| `xRangeMode` | `dropdown` | `auto`, `manual` | Derive the x axis range from the data or use the manual bounds below. | `control` |
| `minX` | `number` | `-100000` … `100000`, step `0.1` | Lower x axis bound; only used when the x range mode is manual. | `control` |
| `maxX` | `number` | `-100000` … `100000`, step `0.1` | Upper x axis bound; only used when the x range mode is manual. | `control` |
| `heightPx` | `number` | `80` … `1200`, step `10` | Canvas height in CSS pixels. | `control` |
| `xLabel` | `text` | — | X axis caption; put units in the text. | `control` |
| `yLabel` | `text` | — | Y axis caption; put units in the text. | `control` |
| `lineColor` | `color` | — | Colour of the plotted line and points. | `control` |
| `tickCount` | `number` | `2` … `12`, step `1` | Target tick count per axis. | `control` |
| `maxPoints` | `number` | `2` … `2048`, step `1` | Number of newest points kept per series; older points are dropped on the device. | `control` |
| `title` | `text` | — | — | input `title` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "yRangeMode": "auto",
    "minY": -1,
    "maxY": 1,
    "xRangeMode": "auto",
    "minX": 0,
    "maxX": 1,
    "heightPx": 240,
    "xLabel": "",
    "yLabel": "",
    "lineColor": "#70d6ff",
    "tickCount": 5,
    "maxPoints": 256
}
```

### Default input values

```json
{
    "title": "Line Graph"
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.title-content`

**Title Content** · category `webview` · execution phase `both`

Displays a centered title with selectable heading level.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Title text to display. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `headingLevel` | `dropdown` | `1`, `2`, `3`, `4`, `5`, `6` | HTML heading level (H1–H6). | `control` |
| `title` | `text` | — | — | input `title` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "headingLevel": 2
}
```

### Default input values

```json
{
    "title": ""
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.web-view-tile`

**Tile** · category `webview` · execution phase `init`

Structural tile container with a bordered card layout.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `init` | Parent element to place this element into. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `init` | The rendered web element. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `title` | `text` | — | Title shown at the top of the tile. | `control` |

### Default control values

```json
{
    "title": ""
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `webview.web-view-number-input`

**Value Input** · category `webview` · execution phase `both`

Numeric input field. The backend drives the value; user edits are reported back through the
`value` output. **Persistence (`persist`):** The value lives in the in-memory `_webcontrol`
store, so it survives page reloads and control re-creation. To survive a reboot, trigger **Web
Value Store Save** after changes and place **Web Value Store Load** in a separate **Init** graph
(execution type *Run once on startup*) with `Load` enabled, so the store is restored before the
loop graph starts. A Load node in the same loop graph can run after the controls have already
written their defaults back.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Text shown next to the control. | always |
| 2 | `value` | in | Value | `float` | `float` | `both` | Value shown when the control is created. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |
| 1 | `value` | out | Value | `float` | `float` | `both` | Current value of the control. | — |
| 2 | `changed` | out | Changed | `bool` | `bool` | `both` | True for one tick when the resolved value changes. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `minValue` | `number` | any number | Minimum number value. Smaller values are clamped to this bound. | `control` |
| `maxValue` | `number` | any number | Maximum number value. Larger values are clamped to this bound. | `control` |
| `step` | `number` | ≥ `0.001` | Increment between number-input steps. Typed values are not snapped. | `control` |
| `maxDigits` | `number` | ≥ `1` | Maximum number of digits the user can enter. | `control` |
| `persist` | `checkbox` | `true`, `false` | Keeps the value in the in-memory web control store. Survives page reloads and control re-creation; a reboot additionally needs Web Value Store Save + Load (Load in a separate Init graph). | `control` |
| `title` | `text` | — | — | input `title` |
| `value` | `number` | step `1` | — | input `value` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "minValue": 0,
    "maxValue": 100,
    "step": 1,
    "maxDigits": 6,
    "persist": false
}
```

### Default input values

```json
{
    "title": "",
    "value": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.web-view-string-input`

**Text Input** · category `webview` · execution phase `both`

Text input field. The backend drives the value; user edits are reported back through the `value`
output. **Persistence (`persist`):** The value lives in the in-memory `_webcontrol` store, so it
survives page reloads and control re-creation. To survive a reboot, trigger **Web Value Store
Save** after changes and place **Web Value Store Load** in a separate **Init** graph (execution
type *Run once on startup*) with `Load` enabled, so the store is restored before the loop graph
starts. A Load node in the same loop graph can run after the controls have already written their
defaults back.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Text shown next to the control. | always |
| 2 | `value` | in | Value | `string` | `string` | `both` | Value shown when the control is created. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |
| 1 | `value` | out | Value | `string` | `string` | `both` | Current value of the control. | — |
| 2 | `changed` | out | Changed | `bool` | `bool` | `both` | True for one tick when the resolved value changes. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `maxLength` | `number` | ≥ `1` | Maximum number of characters the user can enter. | `control` |
| `persist` | `checkbox` | `true`, `false` | Keeps the value in the in-memory web control store. Survives page reloads and control re-creation; a reboot additionally needs Web Value Store Save + Load (Load in a separate Init graph). | `control` |
| `title` | `text` | — | — | input `title` |
| `value` | `text` | — | — | input `value` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "maxLength": 20,
    "persist": false
}
```

### Default input values

```json
{
    "title": "",
    "value": ""
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.web-view-slider`

**Slider** · category `webview` · execution phase `both`

Horizontal slider. The backend drives the value; user drags are reported back through the
`value` output. **Persistence (`persist`):** The value lives in the in-memory `_webcontrol`
store, so it survives page reloads and control re-creation. To survive a reboot, trigger **Web
Value Store Save** after changes and place **Web Value Store Load** in a separate **Init** graph
(execution type *Run once on startup*) with `Load` enabled, so the store is restored before the
loop graph starts. A Load node in the same loop graph can run after the controls have already
written their defaults back.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Text shown next to the control. | always |
| 2 | `value` | in | Value | `float` | `float` | `both` | Value shown when the control is created. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |
| 1 | `value` | out | Value | `float` | `float` | `both` | Current value of the control. | — |
| 2 | `changed` | out | Changed | `bool` | `bool` | `both` | True for one tick when the resolved value changes. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `minValue` | `number` | any number | Minimum slider value. | `control` |
| `maxValue` | `number` | any number | Maximum slider value. | `control` |
| `step` | `number` | ≥ `0.001` | Increment between slider steps. | `control` |
| `persist` | `checkbox` | `true`, `false` | Keeps the value in the in-memory web control store. Survives page reloads and control re-creation; a reboot additionally needs Web Value Store Save + Load (Load in a separate Init graph). | `control` |
| `title` | `text` | — | — | input `title` |
| `value` | `number` | step `1` | — | input `value` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "minValue": 0,
    "maxValue": 100,
    "step": 1,
    "persist": false
}
```

### Default input values

```json
{
    "title": "",
    "value": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.web-view-checkbox`

**Checkbox** · category `webview` · execution phase `both`

Boolean checkbox. The backend drives the checked state; user toggles are reported back through
the `value` output. **Persistence (`persist`):** The value lives in the in-memory `_webcontrol`
store, so it survives page reloads and control re-creation. To survive a reboot, trigger **Web
Value Store Save** after changes and place **Web Value Store Load** in a separate **Init** graph
(execution type *Run once on startup*) with `Load` enabled, so the store is restored before the
loop graph starts. A Load node in the same loop graph can run after the controls have already
written their defaults back.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Text shown next to the control. | always |
| 2 | `value` | in | Value | `bool` | `bool` | `both` | Value shown when the control is created. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |
| 1 | `value` | out | Value | `bool` | `bool` | `both` | Current value of the control. | — |
| 2 | `changed` | out | Changed | `bool` | `bool` | `both` | True for one tick when the resolved value changes. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `persist` | `checkbox` | `true`, `false` | Keeps the value in the in-memory web control store. Survives page reloads and control re-creation; a reboot additionally needs Web Value Store Save + Load (Load in a separate Init graph). | `control` |
| `title` | `text` | — | — | input `title` |
| `value` | `checkbox` | `true`, `false` | — | input `value` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "persist": false
}
```

### Default input values

```json
{
    "title": "",
    "value": false
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.web-view-select`

**Select** · category `webview` · execution phase `both`

Dropdown select with up to 8 configurable options, each with a label and a typed value.
**Persistence (`persist`):** The value lives in the in-memory `_webcontrol` store, so it
survives page reloads and control re-creation. To survive a reboot, trigger **Web Value Store
Save** after changes and place **Web Value Store Load** in a separate **Init** graph (execution
type *Run once on startup*) with `Load` enabled, so the store is restored before the loop graph
starts. A Load node in the same loop graph can run after the controls have already written their
defaults back.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 1 | `title` | in | Title | `string` | `string` | `both` | Text shown next to the control. | always |
| 2 | `value` | in | Value | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value shown when the control is created. | always |
| 3 | `label_1` | in | Label 1 | `string` | `string` | `both` | Label of option 1. | `optionCount=1`, `optionCount=2`, `optionCount=3`, `optionCount=4`, `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 4 | `value_1` | in | Value 1 | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value of option 1. | `optionCount=1`, `optionCount=2`, `optionCount=3`, `optionCount=4`, `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 5 | `label_2` | in | Label 2 | `string` | `string` | `both` | Label of option 2. | `optionCount=2`, `optionCount=3`, `optionCount=4`, `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 6 | `value_2` | in | Value 2 | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value of option 2. | `optionCount=2`, `optionCount=3`, `optionCount=4`, `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 7 | `label_3` | in | Label 3 | `string` | `string` | `both` | Label of option 3. | `optionCount=3`, `optionCount=4`, `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 8 | `value_3` | in | Value 3 | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value of option 3. | `optionCount=3`, `optionCount=4`, `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 9 | `label_4` | in | Label 4 | `string` | `string` | `both` | Label of option 4. | `optionCount=4`, `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 10 | `value_4` | in | Value 4 | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value of option 4. | `optionCount=4`, `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 11 | `label_5` | in | Label 5 | `string` | `string` | `both` | Label of option 5. | `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 12 | `value_5` | in | Value 5 | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value of option 5. | `optionCount=5`, `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 13 | `label_6` | in | Label 6 | `string` | `string` | `both` | Label of option 6. | `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 14 | `value_6` | in | Value 6 | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value of option 6. | `optionCount=6`, `optionCount=7`, `optionCount=8` |
| 15 | `label_7` | in | Label 7 | `string` | `string` | `both` | Label of option 7. | `optionCount=7`, `optionCount=8` |
| 16 | `value_7` | in | Value 7 | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value of option 7. | `optionCount=7`, `optionCount=8` |
| 17 | `label_8` | in | Label 8 | `string` | `string` | `both` | Label of option 8. | `optionCount=8` |
| 18 | `value_8` | in | Value 8 | `string`, `int`, `float`, `bool` | `string`, `int`, `float`, `bool` | `both` | Value of option 8. | `optionCount=8` |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |
| 1 | `value` | out | Value | `any` | `any` | `both` | Current value of the selected option. | — |
| 2 | `label` | out | Label | `string` | `string` | `both` | Label of the selected option. | — |
| 3 | `changed` | out | Changed | `bool` | `bool` | `both` | True for one tick when the resolved value changes. | — |

The connector set depends on `optionCount`: an option of that control reveals or hides
connectors, so the indices above describe the declaration and not every option. The
*Shown for* column names the selections that show an input port, and `always` means no
option hides it.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `optionCount`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `0` | 0 | Shows no option row, so the select carries only its title and its current value. | `0 parent`, `1 title`, `2 value` | — |
| `1` | 1 | Shows one option row with its label and value ports. | `0 parent`, `1 title`, `2 value`, `3 label_1`, `4 value_1` | — |
| `2` | 2 | Shows two option rows, each with its label and value ports. | `0 parent`, `1 title`, `2 value`, `3 label_1`, `4 value_1`, `5 label_2`, `6 value_2` | — |
| `3` | 3 | Shows three option rows, each with its label and value ports. | `0 parent`, `1 title`, `2 value`, `3 label_1`, `4 value_1`, `5 label_2`, `6 value_2`, `7 label_3`, `8 value_3` | — |
| `4` | 4 | Shows four option rows, each with its label and value ports. | `0 parent`, `1 title`, `2 value`, `3 label_1`, `4 value_1`, `5 label_2`, `6 value_2`, `7 label_3`, `8 value_3`, `9 label_4`, `10 value_4` | — |
| `5` | 5 | Shows five option rows, each with its label and value ports. | `0 parent`, `1 title`, `2 value`, `3 label_1`, `4 value_1`, `5 label_2`, `6 value_2`, `7 label_3`, `8 value_3`, `9 label_4`, `10 value_4`, `11 label_5`, `12 value_5` | — |
| `6` | 6 | Shows six option rows, each with its label and value ports. | `0 parent`, `1 title`, `2 value`, `3 label_1`, `4 value_1`, `5 label_2`, `6 value_2`, `7 label_3`, `8 value_3`, `9 label_4`, `10 value_4`, `11 label_5`, `12 value_5`, `13 label_6`, `14 value_6` | — |
| `7` | 7 | Shows seven option rows, each with its label and value ports. | `0 parent`, `1 title`, `2 value`, `3 label_1`, `4 value_1`, `5 label_2`, `6 value_2`, `7 label_3`, `8 value_3`, `9 label_4`, `10 value_4`, `11 label_5`, `12 value_5`, `13 label_6`, `14 value_6`, `15 label_7`, `16 value_7` | — |
| `8` | 8 | Shows eight option rows, each with its label and value ports. | `0 parent`, `1 title`, `2 value`, `3 label_1`, `4 value_1`, `5 label_2`, `6 value_2`, `7 label_3`, `8 value_3`, `9 label_4`, `10 value_4`, `11 label_5`, `12 value_5`, `13 label_6`, `14 value_6`, `15 label_7`, `16 value_7`, `17 label_8`, `18 value_8` | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `optionCount` | `dropdown` | `0`, `1`, `2`, `3`, `4`, `5`, `6`, `7` … (+1) | Number of options. | `control` |
| `defaultIndex` | `number` | `0` … `7` | Index of the initially selected option. | `control` |
| `persist` | `checkbox` | `true`, `false` | Keeps the selected option in the in-memory web control store. Survives page reloads and control re-creation; a reboot additionally needs Web Value Store Save + Load (Load in a separate Init graph). | `control` |
| `title` | `text` | — | — | input `title` |
| `value` | `text` | — | — | input `value` |
| `label_1` | `text` | — | — | input `label_1` |
| `value_1` | `text` | — | — | input `value_1` |
| `label_2` | `text` | — | — | input `label_2` |
| `value_2` | `text` | — | — | input `value_2` |
| `label_3` | `text` | — | — | input `label_3` |
| `value_3` | `text` | — | — | input `value_3` |
| `label_4` | `text` | — | — | input `label_4` |
| `value_4` | `text` | — | — | input `value_4` |
| `label_5` | `text` | — | — | input `label_5` |
| `value_5` | `text` | — | — | input `value_5` |
| `label_6` | `text` | — | — | input `label_6` |
| `value_6` | `text` | — | — | input `value_6` |
| `label_7` | `text` | — | — | input `label_7` |
| `value_7` | `text` | — | — | input `value_7` |
| `label_8` | `text` | — | — | input `label_8` |
| `value_8` | `text` | — | — | input `value_8` |

An `input` origin marks a control that belongs to an input row: it is edited in that
row, and its value is stored with the input, so a document carries it in
`inputDefaults` rather than in `controlValues` or in the block below.

### Default control values

```json
{
    "optionCount": 1,
    "defaultIndex": 0,
    "persist": false
}
```

### Default input values

```json
{
    "title": "",
    "value": "",
    "label_1": "Option 1",
    "value_1": "",
    "label_2": "Option 2",
    "value_2": "",
    "label_3": "Option 3",
    "value_3": "",
    "label_4": "Option 4",
    "value_4": "",
    "label_5": "Option 5",
    "value_5": "",
    "label_6": "Option 6",
    "value_6": "",
    "label_7": "Option 7",
    "value_7": "",
    "label_8": "Option 8",
    "value_8": ""
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.web-view-button`

**Button** · category `webview` · execution phase `both`

Button that outputs true for one cycle when pressed, then resets to false.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `parent` | in | Parent | `web.element` | `web.element` | `both` | Parent element to place this element into. | always |
| 0 | `element` | out | Element | `web.element` | `web.element` | `both` | The rendered web element. | — |
| 1 | `value` | out | Value | `bool` | `bool` | `both` | True for one cycle when pressed. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `label` | `text` | — | Text shown on the button. | `control` |

### Default control values

```json
{
    "label": "Press"
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `webview.web-store-read`

**Web Value Read** · category `data` · execution phase `run`

Reads an entry from the web control value store, or the fallback input when missing.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `value` | in | Default | `float`, `int`, `bool`, `string`, `vars.array` | `float`, `int`, `bool`, `string`, `vars.array` | `loop` | Value used when the store entry does not exist. | always |
| 0 | `value` | out | Value | `any` | `any` | `loop` | Current value of the store entry. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `name` | `text` | — | Name of the store entry to read. | `control` |

### Default control values

```json
{
    "name": ""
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

## `webview.web-store-write`

**Web Value Write** · category `data` · execution phase `run`

Writes an entry in the web control value store.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the web value is not updated. | always |
| 1 | `value` | in | Value | `float`, `int`, `bool`, `string`, `vars.array` | `float`, `int`, `bool`, `string`, `vars.array` | `loop` | Value to store. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `name` | `text` | — | Name of the store entry to write. | `control` |

### Default control values

```json
{
    "name": ""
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

## `webview.web-store-save`

**Web Value Store Save** · category `data` · execution phase `loop`

Writes the reserved `_webcontrol` value store to flash on a rising edge of the Save input. Pair
it with **Web Value Store Load** in a separate **Init** graph (execution type *Run once on
startup*) so persisted control values are restored before the loop graph starts. Trigger Save
after the values change.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, the web value is not updated. | always |
| 1 | `save` | in | Save | `bool` | `bool` | `loop` | Trigger saving on a rising edge. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `save` | `checkbox` | `true`, `false` | — | input `save` |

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
    "save": false
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `webview.web-store-load`

**Web Value Store Load** · category `data` · execution phase `loop`

Restores the reserved `_webcontrol` value store from flash on a rising edge of the Load input.
Place it in a separate **Init** graph (execution type *Run once on startup*); the Load input
defaults to `true`, so the node fires on the first tick. It must run before the loop graph,
otherwise the controls overwrite the persisted values with their defaults.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `load` | in | Load | `bool` | `bool` | `loop` | Trigger loading on a rising edge. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `load` | `checkbox` | `true`, `false` | — | input `load` |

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
    "load": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.
