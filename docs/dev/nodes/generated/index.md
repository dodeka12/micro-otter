<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# Node reference

One page per node package, generated from that package’s definitions. The package page holds
the connectors, the controls and the default control values of every type it declares.

A document stores every node as a small record: `type` is one of the ids below, and
`controlValues` maps a control id to a value. [The graph JSON
format](../graph-json-format.md) describes that document and the connector indices the
tables below count.

## Packages

| Package | Name | Version | Node types |
| --- | --- | --- | --- |
| [`core`](core.md) | Core Nodes | `1.30.0` | 20 |
| [`stdmo`](stdmo.md) | Standard Motion | `1.4.0` | 1 |
| [`webview`](webview.md) | Web View | `1.44.0` | 21 |
| [`audio`](audio.md) | Audio | `0.46.5` | 12 |
| [`power`](power.md) | Power | `0.5.1` | 1 |
| [`mqtt`](mqtt.md) | MQTT | `0.25.0` | 5 |
| [`hass`](hass.md) | Home Assistant | `0.20.0` | 9 |
| [`vars`](vars.md) | Variables | `0.72.1` | 12 |
| [`led`](led.md) | LED | `0.11.0` | 3 |
| [`time`](time.md) | Time | `0.13.1` | 6 |
| [`irq`](irq.md) | Interrupts | `0.2.2` | 2 |

## All node types

The table lists every shipped node type with its category and its connector counts
(inputs / outputs), and links the section that documents it.

| Type | Title | Category | Connectors |
| --- | --- | --- | --- |
| [`core.const`](core.md#coreconst) | Constant | `data` | 0 / 1 |
| [`core.print`](core.md#coreprint) | Print | `debugging` | 3 / 0 |
| [`core.math`](core.md#coremath) | Math | `calculation` | 2 / 1 |
| [`core.range-adapt`](core.md#corerange-adapt) | Range Adapt | `calculation` | 5 / 1 |
| [`core.range-convert`](core.md#corerange-convert) | Range Convert | `calculation` | 8 / 1 |
| [`core.compare`](core.md#corecompare) | Compare | `logic` | 2 / 1 |
| [`core.logic`](core.md#corelogic) | Logic | `logic` | 2 / 1 |
| [`core.time`](core.md#coretime) | Time | `time` | 0 / 2 |
| [`core.memoryInfo`](core.md#corememoryinfo) | Memory Info | `debugging` | 0 / 1 |
| [`core.adc-input`](core.md#coreadc-input) | ADC Input | `hardware` | 0 / 1 |
| [`core.adc-array`](core.md#coreadc-array) | ADC Block | `hardware` | 0 / 1 |
| [`core.dac-output`](core.md#coredac-output) | DAC Output | `hardware` | 2 / 0 |
| [`core.digital-input`](core.md#coredigital-input) | Digital Input | `hardware` | 0 / 1 |
| [`core.digital-output`](core.md#coredigital-output) | Digital Output | `hardware` | 2 / 0 |
| [`core.voltage-divider`](core.md#corevoltage-divider) | Voltage Divider | `calculation` | 1 / 1 |
| [`core.select`](core.md#coreselect) | Select | `logic` | 3 / 1 |
| [`core.select-index`](core.md#coreselect-index) | Select by Index | `logic` | 9 / 1 |
| [`core.compose`](core.md#corecompose) | Compose | `data` | 8 / 1 |
| [`core.decompose`](core.md#coredecompose) | Decompose | `data` | 1 / 8 |
| [`core.tuple-select`](core.md#coretuple-select) | Tuple Select | `data` | 3 / 1 |
| [`stdmo.servo`](stdmo.md#stdmoservo) | Servo | `hardware` | 2 / 1 |
| [`webview.web-root`](webview.md#webviewweb-root) | Web Root | `webview` | 0 / 1 |
| [`webview.web-page`](webview.md#webviewweb-page) | Web Page | `webview` | 0 / 1 |
| [`webview.row`](webview.md#webviewrow) | Row | `webview` | 1 / 4 |
| [`webview.column`](webview.md#webviewcolumn) | Column | `webview` | 1 / 10 |
| [`webview.content`](webview.md#webviewcontent) | Content | `webview` | 3 / 1 |
| [`webview.value-table`](webview.md#webviewvalue-table) | Value Table | `webview` | 11 / 1 |
| [`webview.radar-display`](webview.md#webviewradar-display) | Radar Display | `webview` | 3 / 1 |
| [`webview.joystick-display`](webview.md#webviewjoystick-display) | Joystick Display | `webview` | 4 / 4 |
| [`webview.graph-display`](webview.md#webviewgraph-display) | Line Graph | `webview` | 4 / 1 |
| [`webview.title-content`](webview.md#webviewtitle-content) | Title Content | `webview` | 2 / 1 |
| [`webview.web-view-tile`](webview.md#webviewweb-view-tile) | Tile | `webview` | 1 / 1 |
| [`webview.web-view-number-input`](webview.md#webviewweb-view-number-input) | Value Input | `webview` | 3 / 3 |
| [`webview.web-view-string-input`](webview.md#webviewweb-view-string-input) | Text Input | `webview` | 3 / 3 |
| [`webview.web-view-slider`](webview.md#webviewweb-view-slider) | Slider | `webview` | 3 / 3 |
| [`webview.web-view-checkbox`](webview.md#webviewweb-view-checkbox) | Checkbox | `webview` | 3 / 3 |
| [`webview.web-view-select`](webview.md#webviewweb-view-select) | Select | `webview` | 19 / 4 |
| [`webview.web-view-button`](webview.md#webviewweb-view-button) | Button | `webview` | 1 / 2 |
| [`webview.web-store-read`](webview.md#webviewweb-store-read) | Web Value Read | `data` | 1 / 1 |
| [`webview.web-store-write`](webview.md#webviewweb-store-write) | Web Value Write | `data` | 2 / 0 |
| [`webview.web-store-save`](webview.md#webviewweb-store-save) | Web Value Store Save | `data` | 2 / 0 |
| [`webview.web-store-load`](webview.md#webviewweb-store-load) | Web Value Store Load | `data` | 1 / 0 |
| [`audio.i2s-input`](audio.md#audioi2s-input) | I2S Input | `audio` | 1 / 2 |
| [`audio.i2s-output`](audio.md#audioi2s-output) | I2S Output | `audio` | 3 / 0 |
| [`audio.overdrive`](audio.md#audiooverdrive) | Overdrive | `audio` | 3 / 1 |
| [`audio.bitcrusher`](audio.md#audiobitcrusher) | Bitcrusher | `audio` | 4 / 1 |
| [`audio.square-fuzz`](audio.md#audiosquare-fuzz) | Square Fuzz | `audio` | 5 / 1 |
| [`audio.downsampler`](audio.md#audiodownsampler) | Downsampler | `audio` | 5 / 1 |
| [`audio.gain`](audio.md#audiogain) | Gain | `audio` | 3 / 1 |
| [`audio.pitch-shifter`](audio.md#audiopitch-shifter) | Pitch Shifter | `audio` | 3 / 1 |
| [`audio.filter`](audio.md#audiofilter) | Filter | `audio` | 4 / 1 |
| [`audio.ring-mod`](audio.md#audioring-mod) | Ring Modulator | `audio` | 4 / 1 |
| [`audio.noise`](audio.md#audionoise) | Noise | `audio` | 5 / 1 |
| [`audio.oscillator`](audio.md#audiooscillator) | Oscillator | `audio` | 6 / 2 |
| [`power.battery-monitor`](power.md#powerbattery-monitor) | Battery Monitor | `power` | 0 / 3 |
| [`mqtt.mqtt-read`](mqtt.md#mqttmqtt-read) | MQTT Read | `mqtt` | 1 / 2 |
| [`mqtt.mqtt-status`](mqtt.md#mqttmqtt-status) | MQTT Status | `mqtt` | 0 / 1 |
| [`mqtt.mqtt-write`](mqtt.md#mqttmqtt-write) | MQTT Write | `mqtt` | 2 / 0 |
| [`mqtt.mqtt-will`](mqtt.md#mqttmqtt-will) | MQTT Will | `mqtt` | 0 / 0 |
| [`mqtt.mqtt-announce`](mqtt.md#mqttmqtt-announce) | MQTT Announce | `mqtt` | 2 / 0 |
| [`hass.hass-bridge`](hass.md#hasshass-bridge) | HA Bridge | `hass` | 0 / 0 |
| [`hass.hass-availability`](hass.md#hasshass-availability) | HA Availability | `hass` | 2 / 0 |
| [`hass.hass-sensor`](hass.md#hasshass-sensor) | HA Sensor | `hass` | 2 / 0 |
| [`hass.hass-binary-sensor`](hass.md#hasshass-binary-sensor) | HA Binary Sensor | `hass` | 2 / 0 |
| [`hass.hass-number`](hass.md#hasshass-number) | HA Number | `hass` | 2 / 3 |
| [`hass.hass-switch`](hass.md#hasshass-switch) | HA Switch | `hass` | 2 / 3 |
| [`hass.hass-select`](hass.md#hasshass-select) | HA Select | `hass` | 2 / 3 |
| [`hass.hass-text`](hass.md#hasshass-text) | HA Text | `hass` | 2 / 3 |
| [`hass.hass-button`](hass.md#hasshass-button) | HA Button | `hass` | 0 / 1 |
| [`vars.var-read`](vars.md#varsvar-read) | Variable Read | `data` | 2 / 1 |
| [`vars.var-write`](vars.md#varsvar-write) | Variable Write | `data` | 3 / 0 |
| [`vars.array-generate`](vars.md#varsarray-generate) | Array Generate | `data` | 1 / 1 |
| [`vars.array-math`](vars.md#varsarray-math) | Array Math | `data` | 2 / 1 |
| [`vars.var-store-save`](vars.md#varsvar-store-save) | Store Save | `data` | 3 / 0 |
| [`vars.var-store-load`](vars.md#varsvar-store-load) | Store Load | `data` | 2 / 0 |
| [`vars.array-modify`](vars.md#varsarray-modify) | Array Modify | `data` | 6 / 1 |
| [`vars.array-select`](vars.md#varsarray-select) | Array Select | `data` | 3 / 1 |
| [`vars.array-set`](vars.md#varsarray-set) | Array Set | `data` | 18 / 1 |
| [`vars.random-value`](vars.md#varsrandom-value) | Random Value | `data` | 4 / 1 |
| [`vars.random-seed`](vars.md#varsrandom-seed) | Random Seed | `data` | 2 / 0 |
| [`vars.signal-post`](vars.md#varssignal-post) | Post Signal | `data` | 2 / 0 |
| [`led.led-neopixel-output`](led.md#ledled-neopixel-output) | LED Strip (NeoPixel) | `led` | 5 / 0 |
| [`led.led-pwm-strip-output`](led.md#ledled-pwm-strip-output) | LED RGB Strip (PWM) | `led` | 4 / 0 |
| [`led.led-single-output`](led.md#ledled-single-output) | Single LED | `led` | 2 / 0 |
| [`time.time-service`](time.md#timetime-service) | Time Service | `time` | 4 / 0 |
| [`time.time-status`](time.md#timetime-status) | Time Status | `time` | 0 / 3 |
| [`time.time-clock-parts`](time.md#timetime-clock-parts) | Clock Parts | `time` | 2 / 3 |
| [`time.time-date-parts`](time.md#timetime-date-parts) | Date Parts | `time` | 2 / 4 |
| [`time.time-between`](time.md#timetime-between) | Time Between | `time` | 2 / 1 |
| [`time.time-format`](time.md#timetime-format) | Format Time | `time` | 2 / 1 |
| [`irq.interrupt-input`](irq.md#irqinterrupt-input) | Interrupt Input | `hardware` | 0 / 3 |
| [`irq.interrupt-enable`](irq.md#irqinterrupt-enable) | Interrupt Enable | `hardware` | 1 / 0 |
