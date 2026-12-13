<!-- Generated file. Do not edit: the reference is rebuilt from the node definitions by
     `uv run mo nodes docs`, so change the definition and regenerate. -->

# `audio` nodes

Every node type of Audio (`audio`), in the order the definitions
declare them. A document names a type by its fully qualified id, so a section heading below
is the exact `type` value to write.

| Field | Value |
| --- | --- |
| Package | `audio` |
| Name | Audio |
| Version | `0.46.5` |
| Definitions | `node_pkgs/audio/node_definitions.json` |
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

## `audio.i2s-input`

**I2S Input** · category `audio` · execution phase `both`

Reads mono 16-bit audio blocks from an I2S audio input.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | Enable or disable live audio input capture. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Captured mono audio block (16-bit samples). | — |
| 1 | `level` | out | Level | `float` | `float` | `loop` | Current input signal level (0.0 to 1.0). | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `i2sId` | `dropdown` | resolved at run time from `targetResourceValues` | I2S controller id. | `control` |
| `bclkPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | I2S bit-clock pin (shared with the output). | `control` |
| `wsPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | I2S word-select / left-right clock pin (shared with the output). | `control` |
| `dataPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | I2S data input from the source DOUT. | `control` |
| `sampleRate` | `dropdown` | `4000`, `8000`, `16000`, `22050`, `44100` | Audio sample rate in Hz. | `control` |
| `blockSamples` | `dropdown` | `64`, `128`, `256`, `512`, `1024` | Number of samples per audio block. | `control` |

### Default control values

```json
{
    "i2sId": 0,
    "bclkPin": 4,
    "wsPin": 5,
    "dataPin": 7,
    "sampleRate": 16000,
    "blockSamples": 256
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

## `audio.i2s-output`

**I2S Output** · category `audio` · execution phase `both`

Writes mono 16-bit audio blocks to an I2S class-D amplifier (e.g. MAX98357A). The optional SD
(shutdown) and Gain pins map to the amplifier's SD/GAIN inputs.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Audio block to play. | always |
| 1 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | Enable or disable audio output (false also mutes the amplifier). | always |
| 2 | `gainLevel` | in | Gain Level | `bool` | `bool` | `loop` | Drives the amplifier gain pin high when true and low when false. | always |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `i2sId` | `dropdown` | resolved at run time from `targetResourceValues` | I2S controller id. | `control` |
| `bclkPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | I2S bit-clock output (shared with the input). | `control` |
| `wsPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | I2S word-select / left-right clock output (shared with the input). | `control` |
| `dataPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | I2S data output to the amplifier DIN. | `control` |
| `sdPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | Amplifier shutdown/mute pin (optional; MAX98357A SD). | `control` |
| `gainPin` | `dropdown` | resolved at run time from `targetPinsForCapability` | Amplifier gain-select pin (optional). The pin's high/low meaning is hardware dependent and is controlled by the Gain Level input. | `control` |
| `sampleRate` | `dropdown` | `4000`, `8000`, `16000`, `22050`, `44100` | Audio sample rate in Hz. | `control` |
| `blockSamples` | `dropdown` | `64`, `128`, `256`, `512`, `1024` | Number of samples per audio block. | `control` |

### Default control values

```json
{
    "i2sId": 1,
    "bclkPin": 4,
    "wsPin": 5,
    "dataPin": 6,
    "sampleRate": 16000,
    "blockSamples": 256
}
```

### Default input values

```json
{
    "enabled": true,
    "gainLevel": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.overdrive`

**Overdrive** · category `audio` · execution phase `both`

Applies gain and hard clipping to each audio block.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `drive` | in | Drive | `float` | `float` | `loop` | Drive gain in dB applied before hard clipping (0 dB = clean). | always |
| 2 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Processed audio block. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "drive": 0,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.bitcrusher`

**Bitcrusher** · category `audio` · execution phase `both`

Quantizes each sample by dropping low bits for lo-fi digital grit.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `bits` | in | Bits to Drop | `int`, `float` | `int`, `float` | `loop` | Low bits rounded away per sample: 4 ≈ 12-bit, 8 ≈ 8-bit, 15 = 1-bit square. | always |
| 2 | `mix` | in | Mix | `int`, `float` | `int`, `float` | `loop` | Dry/wet blend: 0 passes the input through untouched, 1 is the full crush. | always |
| 3 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Processed audio block. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "bits": 4,
    "mix": 1,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.square-fuzz`

**Square Fuzz** · category `audio` · execution phase `both`

Squares the waveform to a square wave that follows the input, with a dB wet level and a dry/wet
mix.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `level` | in | Level | `int`, `float` | `int`, `float` | `loop` | Gain of the squared wave in dB (0 dB = unity, negative attenuates); the dry share is untouched. | always |
| 2 | `mix` | in | Mix | `int`, `float` | `int`, `float` | `loop` | Dry/wet blend: 0 leaves the input untouched, 1 is the full square wave. | always |
| 3 | `envelopeFollow` | in | Envelope Follow | `bool` | `bool` | `loop` | When true, the square wave level follows the input; when false, samples are snapped to full scale. | always |
| 4 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Processed audio block. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "level": -6,
    "mix": 0.5,
    "envelopeFollow": true,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.downsampler`

**Downsampler** · category `audio` · execution phase `both`

Sample-and-hold decimator with an anti-aliased, block-continuous hold grid.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `hold` | in | Hold | `int`, `float` | `int`, `float` | `loop` | Number of times each held sample is repeated (1 = no change, clamped to the block length). | always |
| 2 | `mix` | in | Mix | `int`, `float` | `int`, `float` | `loop` | Dry/wet blend: 0 passes the input through untouched, 1 is the full sample-and-hold. | always |
| 3 | `antiAlias` | in | Anti-Alias | `bool` | `bool` | `loop` | Band-limit the input before decimating; switch off for raw, aliasing grit. | always |
| 4 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Processed audio block. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "hold": 4,
    "mix": 1,
    "antiAlias": true,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.gain`

**Gain** · category `audio` · execution phase `both`

Applies gain in dB with clipping.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `volume` | in | Volume | `float` | `float` | `loop` | Gain in dB: 0 = unity, +6 = ×2, −6 = ×0.5. | always |
| 2 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Processed audio block. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "volume": 0,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.pitch-shifter`

**Pitch Shifter** · category `audio` · execution phase `both`

Shifts voice pitch up or down in semitones without changing speed.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `semitones` | in | Semitones | `float`, `int` | `float`, `int` | `loop` | Pitch shift in semitones (−12 = one octave down, +12 = one octave up). | always |
| 2 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Pitch-shifted audio block. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "semitones": 0,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.filter`

**Filter** · category `audio` · execution phase `both`

Band-pass filter (high-pass + low-pass) for radio/telephone-style voice.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `lowHz` | in | Low Cutoff | `float`, `int` | `float`, `int` | `loop` | High-pass cutoff in Hz (removes frequencies below this). | always |
| 2 | `highHz` | in | High Cutoff | `float`, `int` | `float`, `int` | `loop` | Low-pass cutoff in Hz (removes frequencies above this). | always |
| 3 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Filtered audio block. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `sampleRate` | `dropdown` | `4000`, `8000`, `16000`, `22050`, `44100` | Audio sample rate in Hz. | `control` |

### Default control values

```json
{
    "sampleRate": 16000
}
```

### Default input values

```json
{
    "lowHz": 300,
    "highHz": 3000,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.ring-mod`

**Ring Modulator** · category `audio` · execution phase `both`

Multiplies the signal by a sine carrier for metallic, bell-like sidebands.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `frequency` | in | Frequency | `float`, `int` | `float`, `int` | `loop` | Carrier frequency in Hz. | always |
| 2 | `depth` | in | Depth | `float` | `float` | `loop` | 0 = dry, 1 = full ring modulation (intermediate values give amplitude modulation at the carrier rate). | always |
| 3 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Ring-modulated audio block. | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `sampleRate` | `dropdown` | `4000`, `8000`, `16000`, `22050`, `44100` | Audio sample rate in Hz. | `control` |

### Default control values

```json
{
    "sampleRate": 16000
}
```

### Default input values

```json
{
    "frequency": 150,
    "depth": 1,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.noise`

**Noise** · category `audio` · execution phase `both`

Adds white noise (static) that follows the input voice level.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Input audio block. | always |
| 1 | `level` | in | Level | `float` | `float` | `loop` | Static level in dB: relative to the input when Envelope Follow is on, otherwise relative to full scale. -60 = off. | always |
| 2 | `threshold` | in | Threshold | `float` | `float` | `loop` | Input amplitude (dBFS) above which static is added. -60 = always on. | always |
| 3 | `envelopeFollow` | in | Envelope Follow | `bool` | `bool` | `loop` | When true, the static amplitude follows the input level; when false, it is relative to full scale. | always |
| 4 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | When false, the effect is bypassed and audio passes through unchanged. | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Audio block with added noise. | — |

### Controls

This type has no controls.

### Default control values

```json
{}
```

### Default input values

```json
{
    "level": -60,
    "threshold": -60,
    "envelopeFollow": true,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.

## `audio.oscillator`

**Oscillator** · category `audio` · execution phase `both`

Generates a periodic test signal (sine, square, triangle, or sawtooth) as an audio block source.

### Connectors

| Index | Id | Direction | Name | Types | Initial types | Phase | Description | Shown for |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | `block` | in | Block | `audio.block` | `audio.block` | `init` | Optional input signal. When connected, the oscillator adds its waveform on top of this signal; when left unconnected, it acts as a standalone source. | always |
| 1 | `frequency` | in | Frequency | `float`, `int` | `float`, `int` | `loop` | Signal frequency in Hz. | always |
| 2 | `phase` | in | Phase | `float`, `int` | `float`, `int` | `loop` | Initial phase offset in degrees (0 to 360). | always |
| 3 | `mix` | in | Mix | `float` | `float` | `loop` | Oscillation level (0.0 to 1.0). | always |
| 4 | `saturate` | in | Saturate | `bool` | `bool` | `loop` | When true, the mixed sum is clamped to the 16-bit range; when false, it wraps. | always |
| 5 | `enabled` | in | Enabled | `bool` | `bool` | `loop` | Enable or disable signal generation (outputs silence when disabled). | always |
| 0 | `block` | out | Block | `audio.block` | `audio.block` | `init` | Generated mono audio block (16-bit samples). | — |
| 1 | `level` | out | Level | `float` | `float` | `loop` | Current output signal level (0.0 to 1.0). | — |

### Controls

| Id | Type | Values | Description | Origin |
| --- | --- | --- | --- | --- |
| `wave` | `dropdown` | `sine`, `square`, `triangle`, `sawtooth` | Waveform shape. | `control` |
| `sampleRate` | `dropdown` | `4000`, `8000`, `16000`, `22050`, `44100` | Audio sample rate in Hz. | `control` |
| `blockSamples` | `dropdown` | `64`, `128`, `256`, `512`, `1024` | Number of samples per audio block. | `control` |

### Default control values

```json
{
    "wave": "sine",
    "sampleRate": 16000,
    "blockSamples": 256
}
```

### Default input values

```json
{
    "frequency": 440,
    "phase": 0,
    "mix": 1,
    "saturate": true,
    "enabled": true
}
```

An unwired input contributes the value above; a node overrides it with an
`inputDefaults` entry of the same name. An input this block does not name declares
no default, so an unwired port reaches the node empty and the node's own code
decides what that means.
