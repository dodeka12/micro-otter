<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `mqtt` nodes

Every node type of MQTT (`mqtt`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `mqtt` |
| Name | MQTT |
| Version | `0.25.0` |
| Definitions | `node_pkgs/mqtt/node_definitions.json` |
| Node types | 5 |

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

## `mqtt.mqtt-read`

**MQTT Read** · category `mqtt` · execution phase `run`

Reads the latest value from a subscribed MQTT topic.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `default` | in | Default | `float`, `int`, `bool`, `string` | — | `both` | Value emitted while no usable message is available. | always |
| 0 | `value` | out | Value | `string` | `float`, `int`, `bool`, `string` | `both` | Latest value received from the topic. | — |
| 1 | `updated` | out | Updated | `bool` | `bool` | `both` | True when a new usable message arrived this cycle. | — |

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `topic`

The option list of `topic` is resolved at run time from `graphTopics`: the definition declares no option to print here, and a document writes one of the values that source offers.

#### `payloadMode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `value` | Single value | Reads the payload as the Value Type you set, and the JSON Key picks a field inside a JSON payload. | — | `valueType`, `jsonKey` |
| `json-store` | JSON to store | Reads the outputs as usual and also copies the whole JSON payload into the Store each time it updates. | — | `storeNamespace` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `topic` | `dropdown` | resolved at run time from `graphTopics` | Topic already used in this graph, or create a new one. | `control` |
| `customTopic` | `text` | — | Full topic path to read from, e.g. home/sensor/temperature. | `control` |
| `payloadMode` | `dropdown` | `value`, `json-store` | Single value or one JSON object written into a variable store. | `control` |
| `storeNamespace` | `text` | — | Variables namespace that receives one entry per JSON key. Keys are created as needed. | `control` |
| `qos` | `dropdown` | `0`, `1` | Subscription quality of service. | `control` |
| `valueType` | `dropdown` | `string`, `float`, `int`, `bool` | How the incoming payload is interpreted. | `control` |
| `jsonKey` | `text` | — | Optional key to extract from a JSON payload. | `control` |
| `defaultWhenDisconnected` | `checkbox` | `true`, `false` | Emit the default value whenever no usable message arrived since the current connection was established. | `control` |

### Default control values

```json
{
    "topic": "",
    "customTopic": "",
    "payloadMode": "value",
    "storeNamespace": "",
    "qos": 0,
    "valueType": "string",
    "jsonKey": "",
    "defaultWhenDisconnected": false
}
```

### Default input values

```json
{
    "default": 0
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `mqtt.mqtt-status`

**MQTT Status** · category `mqtt` · execution phase `run`

True while the MQTT connection to the broker is up.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `connected` | out | Connected | `bool` | `bool` | `both` | True while the broker connection is established. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `mqtt.mqtt-write`

**MQTT Write** · category `mqtt` · execution phase `run`

Publishes a value to an MQTT topic.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no MQTT message is published. | always |
| 1 | `value` | in | Value | `float`, `int`, `bool`, `string` | — | `both` | Value to publish. | always |

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `topic`

The option list of `topic` is resolved at run time from `graphTopics`: the definition declares no option to print here, and a document writes one of the values that source offers.

#### `payloadMode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `value` | Single value | Publishes the value arriving at the Value input. | — | — |
| `json-store` | JSON from store | Publishes the Store as one JSON object; without a Store nothing is sent. | — | `storeNamespace` |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `topic` | `dropdown` | resolved at run time from `graphTopics` | Topic already used in this graph, or create a new one. | `control` |
| `customTopic` | `text` | — | Full topic path to publish to, e.g. home/sensor/temperature. | `control` |
| `payloadMode` | `dropdown` | `value`, `json-store` | Publish the input value, or the whole variable store as one JSON object. | `control` |
| `storeNamespace` | `text` | — | Variables namespace whose entries are published as one JSON object. | `control` |
| `qos` | `dropdown` | `0`, `1` | Publish quality of service. | `control` |
| `retain` | `checkbox` | `true`, `false` | Publish the message as retained. Recommended for state topics, since brokers keep the last value for new subscribers. | `control` |
| `publishMode` | `dropdown` | `on-change`, `every-loop` | Publish only when the value changes, or every loop. | `control` |

### Default control values

```json
{
    "topic": "",
    "customTopic": "",
    "payloadMode": "value",
    "storeNamespace": "",
    "qos": 0,
    "retain": true,
    "publishMode": "on-change"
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

## `mqtt.mqtt-will`

**MQTT Will** · category `mqtt` · execution phase `run`

Let the broker publish a payload if this device disconnects uncleanly.

### Connectors

This type has no connectors.

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `willTopic`

The option list of `willTopic` is resolved at run time from `graphTopics`: the definition declares no option to print here, and a document writes one of the values that source offers.

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `willTopic` | `dropdown` | resolved at run time from `graphTopics` | Topic the broker publishes the will to, e.g. home/device/status. | `control` |
| `customWillTopic` | `text` | — | Full topic path for the will, e.g. home/device/status. | `control` |
| `willPayload` | `text` | — | Payload the broker publishes when the link dies uncleanly. | `control` |
| `willRetain` | `checkbox` | `true`, `false` | Keep the will as the retained value of the topic. | `control` |
| `willQos` | `dropdown` | `0`, `1` | Quality of service of the will delivery. | `control` |

### Default control values

```json
{
    "willTopic": "",
    "customWillTopic": "",
    "willPayload": "offline",
    "willRetain": true,
    "willQos": 0
}
```

### Default input values

No input declares a default, so every unwired port reaches the node empty.

## `mqtt.mqtt-announce`

**MQTT Announce** · category `mqtt` · execution phase `run`

Publish a retained payload now, again after every reconnect and when a trigger topic fires.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `both` | When off, no MQTT message is published. | always |
| 1 | `payload` | in | Payload | `float`, `int`, `bool`, `string` | — | `both` | Value to announce. Replaces the Payload control when connected. | always |

### Options

An option of the controls below changes which ports or controls show. *Shows ports*
names the input ports an option leaves visible, together with their declaration index.

#### `announceTopic`

The option list of `announceTopic` is resolved at run time from `graphTopics`: the definition declares no option to print here, and a document writes one of the values that source offers.

#### `payloadMode`

| Value | Label | Description | Shows ports | Shows controls |
| --- | --- | --- | --- | --- |
| `value` | Single value | Publishes the Payload input, or the text in the Payload field when no input is connected. | — | — |
| `json-store` | JSON from store | Publishes the Store as one JSON object; without a Store nothing is sent. | — | `storeNamespace` |

#### `triggerTopic`

The option list of `triggerTopic` is resolved at run time from `graphTopics`: the definition declares no option to print here, and a document writes one of the values that source offers.

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `announceTopic` | `dropdown` | resolved at run time from `graphTopics` | Topic the retained announcement is published to. | `control` |
| `customAnnounceTopic` | `text` | — | Full topic path for the announcement, e.g. homeassistant/sensor/kitchen/config. | `control` |
| `payloadMode` | `dropdown` | `value`, `json-store` | Publish the payload value, or the whole variable store as one JSON object. | `control` |
| `storeNamespace` | `text` | — | Variables namespace published as one JSON object. | `control` |
| `payload` | `text` | — | Payload announced while the Payload input is not connected. | `control` |
| `retain` | `checkbox` | `true`, `false` | Keep the announcement as the retained value of the topic. | `control` |
| `qos` | `dropdown` | `0`, `1` | Publish quality of service. | `control` |
| `publishMode` | `dropdown` | `on-change`, `every-loop` | Publish only when the payload changes, or every loop. | `control` |
| `triggerTopic` | `dropdown` | resolved at run time from `graphTopics` | Optional topic whose messages re-assert the announcement, e.g. homeassistant/status. | `control` |
| `customTriggerTopic` | `text` | — | Full topic path of the trigger, e.g. homeassistant/status. | `control` |
| `triggerValue` | `text` | — | Only re-announce when the trigger payload equals this value. Empty means any message triggers. | `control` |

### Default control values

```json
{
    "announceTopic": "",
    "customAnnounceTopic": "",
    "payloadMode": "value",
    "storeNamespace": "",
    "payload": "",
    "retain": true,
    "qos": 0,
    "publishMode": "on-change",
    "triggerTopic": "",
    "customTriggerTopic": "",
    "triggerValue": "online"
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
