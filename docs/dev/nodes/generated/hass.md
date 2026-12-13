<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `hass` nodes

Every node type of Home Assistant (`hass`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `hass` |
| Name | Home Assistant |
| Version | `0.20.0` |
| Definitions | `node_pkgs/hass/node_definitions.json` |
| Node types | 9 |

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

## `hass.hass-bridge`

**HA Bridge** · category `hass` · execution phase `run`

Announces this device and its entities to Home Assistant.

### Connectors

This type has no connectors.

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `deviceId` | `text` | — | Stable device identifier used in every topic and unique id, e.g. otter-kitchen. | `control` |
| `deviceName` | `text` | — | Name of the Home Assistant device card. Empty uses the device id. | `control` |
| `discoveryPrefix` | `text` | — | Home Assistant discovery prefix. | `control` |
| `topicPrefix` | `text` | — | Prefix of the state, command and availability topics. | `control` |
| `availability` | `checkbox` | `true`, `false` | Announce an availability topic and configure a last will. | `control` |
| `will` | `checkbox` | `true`, `false` | Let the broker publish offline when the link dies uncleanly. | `control` |
| `manufacturer` | `text` | — | Manufacturer shown on the device card. | `control` |
| `model` | `text` | — | Optional model shown on the device card. | `control` |
| `swVersion` | `text` | — | Optional software version shown on the device card. | `control` |

### Default control values

```json
{
    "deviceId": "",
    "deviceName": "",
    "discoveryPrefix": "homeassistant",
    "topicPrefix": "otter",
    "availability": true,
    "will": true,
    "manufacturer": "Micro-Otter",
    "model": "",
    "swVersion": ""
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `hass.hass-availability`

**HA Availability** · category `hass` · execution phase `run`

Publishes one named availability flag that entities can reference.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no state is published to Home Assistant. | always |
| 1 | `value` | in | Available | `bool` | `bool` | `both` | Publishes online when true and offline when false. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `id` | `text` | — | Flag id appended to the device availability topic. Entities reference the flag by this id. | `control` |

### Default control values

```json
{
    "id": ""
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

## `hass.hass-sensor`

**HA Sensor** · category `hass` · execution phase `run`

Announces a measurement sensor to Home Assistant.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no state is published to Home Assistant. | always |
| 1 | `value` | in | Value | `float`, `int`, `bool`, `string` | `float`, `int`, `bool`, `string` | `both` | Value published as the entity state. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `objectId` | `text` | — | Unique object name inside the component, e.g. temperature. Used to build the topics and the unique id. | `control` |
| `name` | `text` | — | Display name of the entity. Empty uses the object id. | `control` |
| `icon` | `icon` | — | Optional Material Design icon, e.g. mdi:thermometer. | `control` |
| `availabilityMode` | `dropdown` | `all`, `any`, `latest` | How the device flag and the selected flags combine. Only used when at least one flag is selected. | `control` |
| `availabilityFlags` | `multi-dropdown` | — | Availability topics this entity follows. Device is selected by default; an empty list announces no availability. | `control` |
| `deviceClass` | `text` | — | Optional Home Assistant device class, e.g. temperature or humidity. | `control` |
| `unit` | `text` | — | Optional unit of measurement, e.g. C or %. | `control` |
| `stateClass` | `dropdown` | `measurement`, `total`, `total_increasing` | Optional state class, required for long-term statistics. | `control` |
| `expireAfter` | `number` | `0` … `86400`, step `1` | Seconds after which Home Assistant marks the entity unavailable. 0 disables it. The bridge repeats the current value every half window while the device runs, so this is a liveness check, not a replacement for the availability flags. | `control` |

### Default control values

```json
{
    "objectId": "",
    "name": "",
    "icon": "",
    "availabilityMode": "all",
    "availabilityFlags": [
        "__device__"
    ],
    "deviceClass": "",
    "unit": "",
    "stateClass": "",
    "expireAfter": 0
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

## `hass.hass-binary-sensor`

**HA Binary Sensor** · category `hass` · execution phase `run`

Announces a binary sensor (open/closed, motion, ...) to Home Assistant.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no state is published to Home Assistant. | always |
| 1 | `value` | in | Value | `bool` | `bool` | `both` | Value published as the entity state. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `objectId` | `text` | — | Unique object name inside the component, e.g. temperature. Used to build the topics and the unique id. | `control` |
| `name` | `text` | — | Display name of the entity. Empty uses the object id. | `control` |
| `icon` | `icon` | — | Optional Material Design icon, e.g. mdi:thermometer. | `control` |
| `availabilityMode` | `dropdown` | `all`, `any`, `latest` | How the device flag and the selected flags combine. Only used when at least one flag is selected. | `control` |
| `availabilityFlags` | `multi-dropdown` | — | Availability topics this entity follows. Device is selected by default; an empty list announces no availability. | `control` |
| `deviceClass` | `dropdown` | `motion`, `door`, `window`, `moisture`, `smoke`, `connectivity` | Optional Home Assistant device class. | `control` |
| `expireAfter` | `number` | `0` … `86400`, step `1` | Seconds after which Home Assistant marks the entity unavailable. 0 disables it. The bridge repeats the current value every half window while the device runs, so this is a liveness check, not a replacement for the availability flags. | `control` |

### Default control values

```json
{
    "objectId": "",
    "name": "",
    "icon": "",
    "availabilityMode": "all",
    "availabilityFlags": [
        "__device__"
    ],
    "deviceClass": "",
    "expireAfter": 0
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

## `hass.hass-number`

**HA Number** · category `hass` · execution phase `run`

Announces a settable number to Home Assistant. Authority chooses whether the Value output
follows the device input (Device) or keeps the last Home Assistant command; Report State decides
whether that value is published back as the state.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no state is published to Home Assistant. | always |
| 1 | `value` | in | Value | `float`, `int`, `bool`, `string` | `float`, `int`, `bool`, `string` | `both` | Value published as the entity state. | always |
| 0 | `value` | out | Value | `float` | `float` | `both` | Value of the entity: the input while Authority is Device, the last Home Assistant command while Authority is Home Assistant. | — |
| 1 | `command` | out | Command | `float` | `float` | `both` | Last value Home Assistant sent, or the input before the first command. While Authority is Home Assistant it repeats the Value output. | — |
| 2 | `updated` | out | Updated | `bool` | `bool` | `both` | True for the single cycle in which a new command from Home Assistant arrived (an edge, not a level). | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `objectId` | `text` | — | Unique object name inside the component, e.g. temperature. Used to build the topics and the unique id. | `control` |
| `name` | `text` | — | Display name of the entity. Empty uses the object id. | `control` |
| `icon` | `icon` | — | Optional Material Design icon, e.g. mdi:thermometer. | `control` |
| `availabilityMode` | `dropdown` | `all`, `any`, `latest` | How the device flag and the selected flags combine. Only used when at least one flag is selected. | `control` |
| `availabilityFlags` | `multi-dropdown` | — | Availability topics this entity follows. Device is selected by default; an empty list announces no availability. | `control` |
| `authority` | `dropdown` | `device`, `homeassistant` | Who owns the value. Device: the Value output always follows the input and a Home Assistant command only appears on Command/Updated. Home Assistant: the Value output keeps the last command. | `control` |
| `reportState` | `checkbox` | `true`, `false` | Publish the input as the entity state. Off announces a write-only control: Home Assistant keeps the value the user picked, for settings the device cannot measure. | `control` |
| `min` | `number` | `-100000` … `100000`, step `0.01` | Smallest accepted value. | `control` |
| `max` | `number` | `-100000` … `100000`, step `0.01` | Largest accepted value. | `control` |
| `step` | `number` | `0.001` … `10000`, step `0.001` | Increment of the value. | `control` |
| `mode` | `dropdown` | `auto`, `box`, `slider` | How Home Assistant renders the control. | `control` |
| `unit` | `text` | — | Optional unit of measurement. | `control` |

### Default control values

```json
{
    "objectId": "",
    "name": "",
    "icon": "",
    "availabilityMode": "all",
    "availabilityFlags": [
        "__device__"
    ],
    "authority": "device",
    "reportState": true,
    "min": 0,
    "max": 100,
    "step": 1,
    "mode": "auto",
    "unit": ""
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

## `hass.hass-switch`

**HA Switch** · category `hass` · execution phase `run`

Announces a settable switch to Home Assistant. Authority chooses whether the Value output
follows the device input (Device) or keeps the last Home Assistant command; Report State decides
whether that value is published back as the state.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no state is published to Home Assistant. | always |
| 1 | `value` | in | Value | `bool` | `bool` | `both` | Value published as the entity state. | always |
| 0 | `value` | out | Value | `bool` | `bool` | `both` | Value of the entity: the input while Authority is Device, the last Home Assistant command while Authority is Home Assistant. | — |
| 1 | `command` | out | Command | `bool` | `bool` | `both` | Last value Home Assistant sent, or the input before the first command. While Authority is Home Assistant it repeats the Value output. | — |
| 2 | `updated` | out | Updated | `bool` | `bool` | `both` | True for the single cycle in which a new command from Home Assistant arrived (an edge, not a level). | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `objectId` | `text` | — | Unique object name inside the component, e.g. temperature. Used to build the topics and the unique id. | `control` |
| `name` | `text` | — | Display name of the entity. Empty uses the object id. | `control` |
| `icon` | `icon` | — | Optional Material Design icon, e.g. mdi:thermometer. | `control` |
| `availabilityMode` | `dropdown` | `all`, `any`, `latest` | How the device flag and the selected flags combine. Only used when at least one flag is selected. | `control` |
| `availabilityFlags` | `multi-dropdown` | — | Availability topics this entity follows. Device is selected by default; an empty list announces no availability. | `control` |
| `authority` | `dropdown` | `device`, `homeassistant` | Who owns the value. Device: the Value output always follows the input and a Home Assistant command only appears on Command/Updated. Home Assistant: the Value output keeps the last command. | `control` |
| `reportState` | `checkbox` | `true`, `false` | Publish the input as the entity state. Off announces a write-only control: Home Assistant keeps the value the user picked, for settings the device cannot measure. | `control` |
| `payloadOn` | `text` | — | Payload Home Assistant sends and expects for on. | `control` |
| `payloadOff` | `text` | — | Payload Home Assistant sends and expects for off. | `control` |

### Default control values

```json
{
    "objectId": "",
    "name": "",
    "icon": "",
    "availabilityMode": "all",
    "availabilityFlags": [
        "__device__"
    ],
    "authority": "device",
    "reportState": true,
    "payloadOn": "true",
    "payloadOff": "false"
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

## `hass.hass-select`

**HA Select** · category `hass` · execution phase `run`

Announces a selection list to Home Assistant. Authority chooses whether the Value output follows
the device input (Device) or keeps the last Home Assistant command; Report State decides whether
that value is published back as the state.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no state is published to Home Assistant. | always |
| 1 | `value` | in | Value | `string` | `string` | `both` | Value published as the entity state. | always |
| 0 | `value` | out | Value | `string` | `string` | `both` | Value of the entity: the input while Authority is Device, the last Home Assistant command while Authority is Home Assistant. | — |
| 1 | `command` | out | Command | `string` | `string` | `both` | Last value Home Assistant sent, or the input before the first command. While Authority is Home Assistant it repeats the Value output. | — |
| 2 | `updated` | out | Updated | `bool` | `bool` | `both` | True for the single cycle in which a new command from Home Assistant arrived (an edge, not a level). | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `objectId` | `text` | — | Unique object name inside the component, e.g. temperature. Used to build the topics and the unique id. | `control` |
| `name` | `text` | — | Display name of the entity. Empty uses the object id. | `control` |
| `icon` | `icon` | — | Optional Material Design icon, e.g. mdi:thermometer. | `control` |
| `availabilityMode` | `dropdown` | `all`, `any`, `latest` | How the device flag and the selected flags combine. Only used when at least one flag is selected. | `control` |
| `availabilityFlags` | `multi-dropdown` | — | Availability topics this entity follows. Device is selected by default; an empty list announces no availability. | `control` |
| `authority` | `dropdown` | `device`, `homeassistant` | Who owns the value. Device: the Value output always follows the input and a Home Assistant command only appears on Command/Updated. Home Assistant: the Value output keeps the last command. | `control` |
| `reportState` | `checkbox` | `true`, `false` | Publish the input as the entity state. Off announces a write-only control: Home Assistant keeps the value the user picked, for settings the device cannot measure. | `control` |
| `options` | `text` | — | Comma separated list of selectable options, e.g. low,medium,high. | `control` |

### Default control values

```json
{
    "objectId": "",
    "name": "",
    "icon": "",
    "availabilityMode": "all",
    "availabilityFlags": [
        "__device__"
    ],
    "authority": "device",
    "reportState": true,
    "options": "low,medium,high"
}
```

### Default input values

```json
{
    "enabled": true,
    "value": ""
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `hass.hass-text`

**HA Text** · category `hass` · execution phase `run`

Announces a text field to Home Assistant. Authority chooses whether the Value output follows the
device input (Device) or keeps the last Home Assistant text; Report State decides whether that
value is published back as the state.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no state is published to Home Assistant. | always |
| 1 | `value` | in | Value | `string` | `string` | `both` | Text published as the entity state. | always |
| 0 | `value` | out | Value | `string` | `string` | `both` | Text of the entity: the input while Authority is Device, the last Home Assistant text while Authority is Home Assistant. | — |
| 1 | `command` | out | Command | `string` | `string` | `both` | Last text Home Assistant sent, or the input before the first command. While Authority is Home Assistant it repeats the Value output. | — |
| 2 | `updated` | out | Updated | `bool` | `bool` | `both` | True for the single cycle in which a new text from Home Assistant arrived (an edge, not a level). | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `objectId` | `text` | — | Unique object name inside the component, e.g. temperature. Used to build the topics and the unique id. | `control` |
| `name` | `text` | — | Display name of the entity. Empty uses the object id. | `control` |
| `icon` | `icon` | — | Optional Material Design icon, e.g. mdi:thermometer. | `control` |
| `availabilityMode` | `dropdown` | `all`, `any`, `latest` | How the device flag and the selected flags combine. Only used when at least one flag is selected. | `control` |
| `availabilityFlags` | `multi-dropdown` | — | Availability topics this entity follows. Device is selected by default; an empty list announces no availability. | `control` |
| `authority` | `dropdown` | `device`, `homeassistant` | Who owns the value. Device: the Value output always follows the input and a Home Assistant command only appears on Command/Updated. Home Assistant: the Value output keeps the last command. | `control` |
| `reportState` | `checkbox` | `true`, `false` | Publish the input as the entity state. Off announces a write-only control: Home Assistant keeps the value the user picked, for settings the device cannot measure. | `control` |
| `min` | `number` | `0` … `65535`, step `1` | Shortest accepted text, in characters. | `control` |
| `max` | `number` | `0` … `65535`, step `1` | Longest accepted text, in characters. | `control` |
| `pattern` | `text` | — | Optional regular expression the text must match, e.g. [a-z]+. | `control` |
| `mode` | `dropdown` | `text`, `password` | How Home Assistant renders the field. Password hides the typed text in the dashboard. | `control` |

### Default control values

```json
{
    "objectId": "",
    "name": "",
    "icon": "",
    "availabilityMode": "all",
    "availabilityFlags": [
        "__device__"
    ],
    "authority": "device",
    "reportState": true,
    "min": 0,
    "max": 255,
    "pattern": "",
    "mode": "text"
}
```

### Default input values

```json
{
    "enabled": true,
    "value": ""
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `hass.hass-button`

**HA Button** · category `hass` · execution phase `run`

Announces a press button to Home Assistant. Pressed is true for one cycle per press; the node
reports no state and nothing the device can measure.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `pressed` | out | Pressed | `bool` | `bool` | `both` | True for exactly one cycle when Home Assistant pressed the button (an edge). | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `objectId` | `text` | — | Unique object name inside the component, e.g. temperature. Used to build the topics and the unique id. | `control` |
| `name` | `text` | — | Display name of the entity. Empty uses the object id. | `control` |
| `icon` | `icon` | — | Optional Material Design icon, e.g. mdi:thermometer. | `control` |
| `availabilityMode` | `dropdown` | `all`, `any`, `latest` | How the device flag and the selected flags combine. Only used when at least one flag is selected. | `control` |
| `availabilityFlags` | `multi-dropdown` | — | Availability topics this entity follows. Device is selected by default; an empty list announces no availability. | `control` |
| `payloadPress` | `text` | — | Payload Home Assistant publishes when the button is pressed, e.g. PRESS. | `control` |

### Default control values

```json
{
    "objectId": "",
    "name": "",
    "icon": "",
    "availabilityMode": "all",
    "availabilityFlags": [
        "__device__"
    ],
    "payloadPress": "PRESS"
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.
