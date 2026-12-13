# Node Definitions

`node_definitions.json` declares the node types an add-on contributes. The editor loads it from the
**base manifest** only — a variant manifest never carries node definitions, generators, or
capability checks, so the node set is stable across variants.

## Shape

```json
{
    "nodeTypes": {
        "greet": {
            "title": { "en": "Greet", "de": "Begrüßen" },
            "info": { "en": "Returns a fixed greeting.", "de": "Gibt einen festen Gruß zurück." },
            "category": "hello",
            "color": "#5b7fc7",
            "shape": "square",
            "executionPhase": "both",
            "outputs": [
                {
                    "id": "value",
                    "name": { "en": "Value", "de": "Wert" },
                    "outputType": "string",
                    "initialTypes": ["string"],
                    "phase": "loop"
                }
            ]
        }
    }
}
```

The node type id becomes the editor's full id as `<package-id>.<type-id>` (e.g. `hello.greet`).

## What an add-on author needs to know

- The node-definition schema is **identical** to a built-in package — inputs, outputs, controls,
  `implementations`, `requiredCapabilities`, `capabilityCheck`, `resourceUsage`, and i18n maps.
- The full schema lives in [node-definition-reference.md](../node-definition-reference.md); use it as
  the authoritative field reference rather than duplicating it here.
- Per-connector and per-control `description` fields (i18n) power the "Show Info" dialog; author them
  directly in the package, as built-ins do.
- Connector type metadata (`data_types.json`) works the same for add-ons as for built-ins.
- `icon` names an SVG inside the package's own `icons/` folder (`"icon": "icons/waving_hand_24dp.svg"`),
  exactly as a built-in does. The file travels in the package tree, so the server serves it from the
  installed add-on and `mo addons package` carries it into the archive. Download and normalization
  rules are in [adding-icons](../../../workflow/adding-icons.md); the field reference is
  [node-definition-reference.md](../node-definition-reference.md#icon-string).

## Documenting the installed nodes

An add-on's definitions produce the same reference a built-in package gets — no hand-written page and
no change to the package:

```bash
mo addons install ./hello
uv run mo nodes docs --package hello --out ./node-docs
```

`--package` names the id from the manifest (repeat the flag to document several, or leave it out to
document every built-in package and every installed add-on in one run). `--out` is the folder the
files land in: point it anywhere outside the package, because nothing is ever written inside a
package folder — no manifest key and no asset list changes, and the package can be uninstalled
without taking its documentation along.

What the run writes:

- `hello.md` — the page: every connector with its index, its description and its *Shown for*
  condition, the controls, and an option table for each dropdown that changes what shows.
- `hello.json` — the versioned artefact of the same page, for a tool that wants data instead of
  Markdown: package identity, and per type the ports, the controls with their options and the
  seeded control values. The contract is
  [node-docs-generation.md](../node-docs-generation.md#the-artefact-contract).
- `index.md` — the package-and-type index of the run, so a documented add-on is reachable from one
  page.

The *Description* column of an affecting dropdown's option table is a gate, not decoration: every
option of a dropdown that declares `affectsInputs` or `affectsControls` has to describe itself, and
the run stops with a table naming the package, type, control and value until it does — the same gate
the built-in packages pass. Author the sentences in `options[].description` (see
[node-definition-reference.md](../node-definition-reference.md#option-descriptions)) and run the
command again. A dropdown whose options are resolved at run time (`dynamicOptions`) is exempt,
because there is no inline option to describe.

Regenerate whenever the definitions change and keep the produced pages beside the add-on's own
documentation. Do not edit them: a page carries the generated-file comment, so the next run
overwrites it, and an artefact is compared byte for byte.

## Generator wiring

A node definition does not embed code. Its `implementations`/`initImplementations` name the
generator functions that the generator file registers — see [generators.md](generators.md).
