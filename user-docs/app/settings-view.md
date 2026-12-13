# Settings view

The Settings tab configures the workspace and the active collection, and the Target Config tab reports
what the selected target offers.

## Settings tab

The tab stacks three collapsible sections — General Settings, Collection Settings and Graph Settings —
all open by default.

### General Settings

| Setting | Effect |
|---|---|
| Theme | switches the editor theme immediately; shipped themes: Standard Compact Dark |
| Language | switches the interface language immediately; English or Deutsch |

Both values are stored in the browser workspace and restored on the next visit.

### Collection Settings

These apply to the active collection.

| Setting | Effect |
|---|---|
| Collection Name | the collection title; committed with Enter or when the field loses focus, a blank name is reverted |
| Runtime | the runtime profile the collection is built against |
| Target Device | the board the collection is built for; the list follows the selected runtime |
| Web Asset Format | Compressed (`.gz`) or Plain text for generated web assets |
| Collection Version | read-only; the version the collection is currently at |
| Description | free text describing what the collection is for; shown on several lines |
| Tags | labels for the collection, separated by commas |
| Author | who built the collection |
| Licence | the licence the collection is under, such as `MIT` or `GPL-3.0-only` |
| Licence URL | a web address holding the licence text; any other text is dropped |
| Source | where the collection came from, such as the demo it was based on |

The six descriptive fields are your own words: they are stored as written, they are not translated,
and they never change the version number. An inserted demo fills them in from the demo; edit them
freely.

Changing the runtime rebuilds the target list. When the current target is not offered by the new
runtime, the first target of that runtime is selected instead.

The title bar shows the same runtime, target and version; see [The app](index.md).

#### Verified run

Below the descriptive fields sits a read-only **Verified Run** group. It is empty until you record a
run, and it holds what a run is worth remembering:

| Part | Content |
|---|---|
| Date | when you recorded the run |
| App version | the Micro-Otter version you recorded it with |
| Runtime and target | the runtime and the board, by the names in the target list |
| Collection version | the collection's version at the time of the run |
| Packages | the node packages the collection uses, with their versions |

Two buttons drive it:

- **Record successful run** fills the group with the current date, app version, target, runtime,
  collection version and package versions. Press it only after you have seen the program work on the
  device.
- **Remove record** deletes it. That is the undo — there is no edit path, because the record stands
  for one run.

The app cannot check any of it. It knows that a program was transferred, not that it worked, so the
record is your own note about your own device, not a guarantee, and it does not say which firmware
image was running. Any collection can carry one, including one built for the *Generic* target.

If you change the collection after recording a run, the group says so and keeps showing the record:
a note that the program has moved on is more useful than a record that disappears. Recording or
removing a run does not change the collection version.

### Graph Settings

These apply to the graph in the active tab.

| Setting | Effect |
|---|---|
| Enabled | unticked graphs stay in the tab strip but are skipped by code generation |
| Name | the graph name; must be unique inside the collection |
| Execution Type | Startup, Loop, Interrupt, Event or Function |

The remaining rows depend on the execution type.

| Execution type | Extra settings |
|---|---|
| Startup | — (runs once at boot) |
| Loop | Interval (ms) — the period between the start of one pass and the next; `0` yields without waiting |
| Interrupt | Interrupt — a trigger name taken from the interrupt-capable nodes in the collection |
| Event | Signals, Trigger mode (Any / All), Run once at startup |
| Function | Category, Icon, Description, Inputs, Outputs |

- **Signals** lists the signal names that `signal-post` nodes declare in the collection. An event graph
  with no signal shows an error, and a selected name that no node produces any more is marked with a
  warning so you can remove it.
- **Any** runs the graph when one watched signal fires; **All** needs every watched signal to have
  fired since the last run.
- **Function** describes the callable node the graph becomes: its palette category, an MDI icon
  (`mdi:…`), a description, and its input and output ports. Each port has a name, the data types it
  accepts (`Any` accepts everything), an optional default value with Min/Max/Step for numbers, and its
  own documentation. Ports can be reordered and deleted; the list stops adding ports at its limit.

The graph toolbar in the graph panel edits the same values; see [Graph panel](graph-panel.md).

## Target Config tab

This tab is read-only reference data for the target picked in Collection Settings, with a single
**Refresh** button. Without a target it says `No target selected`.

| Section | Content |
|---|---|
| Target Header | target display name and the firmware target line |
| General Capabilities | Wi-Fi and Bluetooth status, notes, other capability flags |
| Pin Capability Icon Legend | what each capability icon means; collapsed by default |
| Hardware Resources | resource limits of the target |
| Capabilities Per Pin | per-pin capability icons and pin notes |
| Capability to Pins | the pins that provide each capability |

The firmware target line reads `Firmware target: <board> (port: <port>)` when the target maps to a
compile target, and `Firmware target: any board (not specific)` when it does not.

| Capability | Meaning |
|---|---|
| Digital I/O, Digital Input, Digital Output | general-purpose pin use in either direction |
| Interrupt (IRQ) | pin can raise an interrupt |
| PWM I/O, PWM Input, PWM Output | pulse-width modulation |
| Pull Up/Down, Pull Up, Pull Down | internal pull resistors |
| ADC | analog input |
| DAC | analog output |
| Touch | capacitive touch input |
| SPI, SPI MISO, SPI MOSI, SPI SCK, SPI CS | SPI bus roles |
| I2C, I2C SDA, I2C SCL | I2C bus roles |
| UART / Serial, Serial RX, Serial TX | serial port roles |
| I2S, I2S Data Out, I2S Data In, I2S Bit Clock, I2S Word Select, I2S Master Clock | I2S bus roles |
| RTC GPIO | pin usable by the low-power/RTC domain |

## Related

- [The app](index.md) — title-bar shortcuts for runtime, target and version.
- [Graph panel](graph-panel.md) — the graph toolbar with the same execution settings.
- [Collection view](collection-view.md) — collecting and switching collections.
