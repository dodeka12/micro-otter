# Generated node documentation

Every shipped node package has a page under [generated/](generated/index.md). Those pages are a build
artefact of the packages' `node_definitions.json` files, not a hand-maintained reference: one command
reads the definitions the server serves, builds a model of every node type, and renders one Markdown
page and one JSON artefact per package. This page is the contract behind them — what the pipeline
reads, what the artefact holds, what fails a run, and where a new field goes.

The pages answer what a hand author cannot read off a definition: every port with its declaration
index, its description and the selections that leave it visible; every control with its description;
every option with a sentence and the ports it reveals; and both maps a fresh node is seeded with —
the control values a new node starts from and the value each unwired input contributes.
[graph-json-format.md](graph-json-format.md) is the consumer side of that contract.

## The pipeline

The command is `uv run mo nodes docs`. Three stages sit behind it, and each one owns a single
question.

| Stage | Module | Question it answers |
|-------|--------|---------------------|
| Package resolution | `micro_otter.tools.node_docs` | Which packages does this server serve, and where is each one's definitions file? |
| The port model | `micro_otter.tools.node_docs` | What does one node type declare, as the app reads it? |
| The writers | `micro_otter.tools.node_docs_pages` | What does a page and an artefact say, byte for byte? |

### Package resolution

`resolve_package_sources(device_root, addons_root=None, *, strict=False)` returns a `PackageSources`
record: one immutable `PackageSource` per package (id, manifest path, definitions path, name, version,
add-on flag), in index order, plus the `NodeDocsWarning`s of the packages it had to skip. It reads
the merged index the server serves (`addon_store.merged_index_payload()`), so the built-in packages
and the add-ons installed in `Config.addons_dir` arrive through one code path and an installed add-on
needs no special case.

A package that cannot be described is skipped with a warning and the run continues; `strict=True`
turns that into a `NodeDocsError` instead. Nothing in this stage writes a file or repairs a
definition.

### The port model

`build_package_docs(sources)` and `build_node_type_docs(sources)` accept the resolved sources — or a
plain sequence of `PackageSource`, so a fixture needs no index — and return the dataclasses a page is
rendered from: `PackageDoc`, `NodeTypeDoc`, `PortDoc`, `OutputDoc`, `ControlDoc`, `OptionDoc`.

Three rules keep the model honest, and a change that breaks one of them is a change to the pages:

- **The app owns the semantics.** Port visibility reproduces `resolveActiveInputIds()`, and the
  seeded values reproduce the runtime patch — each control's default and each input row's — including
  every control type's own normalization. The model does not invent a rule; the golden test below is
  what holds it to that.
- **Nothing is flattened.** Localized text stays a `{lang: text}` map, and a blank or absent text is
  absent (`{}`), the way the app's `hasLocalizedText()` reads it. The renderer chooses the language a
  page prints.
- **Read-only.** A definition is described, never normalized back onto disk.

The model is also what the coverage gate reads, see [the two gates](#the-two-gates).

### The writers

`build_pages(sources, *, definitions_base=None, formats=("md", "json"))` renders every requested file
and returns a `dict` keyed by the file name inside the output folder. It is pure: the command in
`micro_otter.cli.nodes` owns all I/O and decides whether to write, compare or remove a file.

| File | Contents |
|------|----------|
| `<package>.md` | One page per package: a header table, then one section per node type with its Connectors, Options (only where a control changes what shows), Controls, Default control values and Default input values. |
| `index.md` | The package table and the list of every node type, each linked to its section anchor. |
| `<package>.json` | The [artefact](#the-artefact-contract) of that page, for a consumer that wants data instead of Markdown. |

The default output folder is `docs/dev/nodes/generated` inside the resolved workspace; `--out`
redirects the whole run. A run only ever replaces or removes a file it recognises as its own output —
a page carries the generated-file comment, an artefact carries the generator name and the schema
version — so a hand-written file in the same folder survives. Nothing is written inside a package
folder, which is what lets an add-on author point `--out` at their own documentation directory
without touching a manifest or an asset list; see
[addons/node-definitions.md](addons/node-definitions.md).

```bash
uv run mo nodes docs                         # write the whole server's reference
uv run mo nodes docs --check                 # compare, write nothing, exit 1 on drift
uv run mo nodes docs --package vars --out build/node-docs-vars
uv run mo nodes docs --format json --out build/node-docs-json
```

`--package` and `--format` narrow what a run produces, and a run removes the generated files it no
longer produces — so pair either flag with `--out` and leave the default folder to the whole-set runs
the gates compare. A narrowed run against `docs/dev/nodes/generated` would delete the pages it did not
render.

The npm scripts delegate to the same command with `--no-addons`, so an add-on installed on the
machine running a gate cannot turn the repository's drift check red:

| Script | Command |
|--------|---------|
| `npm run generate:node-reference` | `uv run mo nodes docs --no-addons` |
| `npm run check:node-reference` | `uv run mo nodes docs --check --no-addons` |

Exit codes match the other commands: `0` for a run that wrote or a check that found nothing, `1` for
drift, for an unusable package under `--strict` or for the coverage gate, and `2` for an unknown
`--format` or `--package` id.

## The artefact contract

`node_docs_payload(sources)` writes the whole tree as one document and `package_docs_payload(package)`
writes one package the same way, so a consumer parses both with one reader. The envelope is fixed;
the sample below is one real type with its long lists shortened to two entries, so the key order and
the value shapes are exact and the repetition is not:

```json
{
  "schemaVersion": 1,
  "generator": { "name": "micro-otter node-docs", "module": "micro_otter.tools.node_docs" },
  "packages": [
    {
      "id": "vars",
      "name": "Variables",
      "version": "0.72.0",
      "types": [
        {
          "typeId": "vars.array-set",
          "localTypeId": "array-set",
          "packageId": "vars",
          "title": { "en": "Array Set" },
          "category": "data",
          "icon": "icons/cell_merge_24dp.svg",
          "executionPhase": "run",
          "info": { "en": "Sets values into an array (set, set at indices, fill, ramp, …)" },
          "inputs": [
            {
              "index": 0,
              "id": "in",
              "name": { "en": "Array" },
              "description": { "en": "Array to write into." },
              "allowedTypes": ["vars.array"],
              "initialTypes": ["vars.array"],
              "phase": "loop",
              "defaultControl": null,
              "shownFor": ["setType=set", "setType=fill"],
              "always": true
            }
          ],
          "outputs": [
            {
              "index": 0,
              "id": "out",
              "name": { "en": "Array" },
              "description": { "en": "Array with values set." },
              "allowedTypes": ["vars.array"],
              "initialTypes": ["vars.array"],
              "phase": "loop",
              "typeInputSources": []
            }
          ],
          "controls": [
            {
              "id": "setType",
              "type": "dropdown",
              "origin": "control",
              "label": { "en": "Set Type" },
              "description": { "en": "How values are written into the array." },
              "default": "set",
              "min": null,
              "max": null,
              "step": null,
              "affectsInputs": true,
              "affectsControls": true,
              "affectsOutputs": false,
              "dynamic": false,
              "dynamicSource": "",
              "options": [
                {
                  "value": "set",
                  "label": { "en": "Set" },
                  "description": {
                    "en": "Writes one value at one index; every other entry keeps its value."
                  },
                  "activeInputs": ["in", "index", "value", "fillValue"],
                  "activeControls": ["indexMode", "inplace", "clamp"],
                  "activeOutputs": []
                }
              ]
            }
          ],
          "seededControlValues": {
            "setType": "set",
            "indexMode": "clamp",
            "inplace": false,
            "clamp": false
          },
          "seededInputValues": {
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
        }
      ]
    }
  ]
}
```

The shapes behind that sample, field by field:

- **Package** — `id`, `name`, `version`, `types`. The definitions path is not part of the record: a
  page names it, an artefact does not, because the path depends on where the package is installed.
- **Type** — `typeId` (the `<package>.<local>` id a document writes), `localTypeId`, `packageId`,
  `title`, `category`, `icon`, `executionPhase`, `info`, `inputs`, `outputs`, `controls`,
  `seededControlValues`, `seededInputValues`.
- **Input port** — `index` (the connector number a document writes), `id`, `name`, `description`,
  `allowedTypes`, `initialTypes`, `phase`, `defaultControl` (the id of an input row's picker, or
  `null`), `shownFor` (the selection keys that leave the port visible, each `"<controlId>=<value>"`)
  and `always` (no selection hides it).
- **Output port** — `index`, `id`, `name`, `description`, `allowedTypes`, `initialTypes`, `phase`,
  `typeInputSources`.
- **Control** — `id`, `type`, `origin` (`"control"`, or `"input:<portId>"` for an input row's
  picker), `label`, `description`, `default`, `min`, `max`, `step`, `affectsInputs`,
  `affectsControls`, `affectsOutputs`, `dynamic`, `dynamicSource`, `options`.
- **Option** — `value`, `label`, `description`, `activeInputs`, `activeControls`, `activeOutputs`.

`shownFor` lists the selection keys in dropdown-then-option declaration order, and `always` states the
same fact for a port no selection hides; a type whose dropdowns narrow nothing carries `shownFor: []`
with `always: true` on every port. `seededControlValues` covers declared controls only — an input
row's picker seeds `inputDefaults` instead — and a control whose normalized default is `null` seeds
nothing, exactly as the runtime patch behaves. `seededInputValues` is the other half of that pair: it
maps an input id to the value its row's `defaultControl` contributes while nothing is wired, which is
what the transpiler falls back to when `inputDefaults` has no entry, so the two maps together are the
whole resting state of a fresh node.

The envelope carries no timestamp, no host path and no dependency version, and the key order is
fixed. That is not tidiness: the drift gate compares bytes, and any run-dependent value would make
the comparison useless. `schemaVersion` is the one number a consumer must read — a reader that does
not know the number refuses the file instead of guessing at its shape.

The artefact has no in-browser reader: the editor holds each option's description in its own model,
so a future view reads data the app already has. The artefact exists for consumers outside the
editor — the drift gate, a documentation tool, an agent writing a collection by hand — and it is
written wherever `--out` points.

## The two gates

The reference is trustworthy only while two different things are checked, and neither one replaces
the other.

### Drift

`uv run mo nodes docs --check` (and its npm script `npm run check:node-reference`) renders the whole
set into memory, compares page and artefact **bytes** with the output folder, writes nothing and exits
`1` when a file would change. The failure table names the file and its state — `missing`,
`out of date` or `no longer generated` — and the last line says which command fixes it. The gate is a
step of `check:ci-local`, so a definition edited without regenerating its page stops the build, and a
hand edit of a generated page fails the same way.

### Coverage

`option_description_coverage(packages)` answers a question about the definitions, not about the
pages: does every option of a control that changes what shows describe itself? A control is in scope
when it is a `dropdown` — declared, or an input row's picker — that declares `affectsInputs` or
`affectsControls`. A `multi-dropdown` is out of scope (it adds values to a port that always exists),
and so is a dropdown that only narrows outputs. A control with `dynamicOptions` cannot be judged: it
is reported separately with the name of the source that resolves its options, never counted as
missing, because there is no inline option to describe.

The command runs the gate after package selection and **before** any write, so a failing run leaves
neither a page nor an artefact on disk. It prints a table titled `Option descriptions missing` with
one row per gap, naming package, type, control and option value, and exits `1`. The check lives in
`micro_otter.cli.nodes`, not in the renderer, because a page with a blank *Description* cell renders
without complaint — a gate that only reads the rendered file would see a finished page.

The gate proves a description *exists*, never that it is true. The per-package node-system pages
under this folder and [graph-json-format.md](graph-json-format.md#values-a-node-reads-at-run-time)
remain the cross-check for what a description should say.

### The golden test

One rule is implemented twice: "which ports does this selection show" lives in the app
(`resolveActiveInputIds()`) and in Python (the port model). `tests/test_node_docs_golden.py` is what
keeps the two honest. It compares the Python model against `tests/fixtures/node-docs/oracle.json`,
which `tools/node-docs-oracle.mjs` writes from the app's own `NodeType`, its runtime snapshot builder
and its visibility function — so the fixture is the app's answer, not a second reading of the JSON.

The pair guards more than visibility: the fixture also pins each type's execution phase, its port
lists, the seeded control values and the seeded input values, and the comparison accepts exactly one
deliberate difference (the page prints `run` where an undeclared phase runs in the loop). Regenerate
the fixture whenever a definition moves:

```bash
node --import tsx tools/node-docs-oracle.mjs           # rewrite the fixture
node --import tsx tools/node-docs-oracle.mjs --check   # report drift without writing
```

`tests/tools/node-docs-oracle.test.js` fails first if that is forgotten. If the golden test is skipped
or deleted, the pages keep rendering and start lying, silently — the risk is recorded in the plan and
not solved by anything else.

## How to extend it

A new fact on a page is one field, read once, rendered once.

1. **Add the field to the model** in `src/micro_otter/tools/node_docs.py`: a dataclass field with its
   docstring, the read in the matching `_build_*` function, and the key in the matching
   `_serialize_*` function. If the app has a rule for the value, reproduce that rule here — the reader
   is the only implementation the renderer, the gate and the artefact may use.
2. **Render it** in `src/micro_otter/tools/node_docs_pages.py`. The page layout is composed there:
   `_package_header()` for a package page's header, `render_node_type_section()` for a type section,
   and `_connector_table()`, `_connector_notes()`, `_option_blocks()`, `_control_blocks()` and
   `describe_control_values()` for the cells. Adding a column means adding it to the header list and
   to every row of that table in the same function, never to only one of them.
3. **Test it** where its neighbours are tested: `tests/test_node_docs.py` for the reader and the
   payload, `tests/test_node_docs_pages.py` for the rendered text, and the golden comparison when the
   field reproduces an app rule.
4. **Regenerate and gate**, in this order:

   ```bash
   uv run mo nodes docs          # write the pages and the artefacts
   uv run mo nodes docs --check  # must now report every file up to date
   npm run check:node-reference  # the same gate as the build runs, without local add-ons
   ```

The page layout is the only place a heading or a column name exists, so a change there needs no
second edit — but it does rewrite every package page in one diff, and code elsewhere may link a
generated page by file name. Check `graph-json-format.md` and the per-package node-system pages when
a heading or a file name moves.

An add-on author runs the same command against their installed package; the authoring path is in
[addons/node-definitions.md](addons/node-definitions.md).
