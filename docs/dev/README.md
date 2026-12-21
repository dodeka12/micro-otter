# Developer Documentation Index

This directory contains comprehensive documentation for the Micro-Otter V2 architecture and development practices.

## � Documentation Structure

Documentation is organized into focused subfolders. Each subfolder contains an `index.md` with detailed descriptions.

### [📚 guides/](guides/)

General development guides including architecture overview, build system, and coding standards.

- Includes [testing-architecture.md](guides/testing-architecture.md) as the canonical test framework and runner policy.

### [🏗️ core/](core/)

Core system architectures including data models, internationalization, logging, and event systems.

- [core/server-connection.md](core/server-connection.md) — the one `ServerConnectionMonitor` behind the
  title-bar offline badge and the reconnect dialog: state model, adaptive polling, and what it does not
  own.
- [core/collection-metadata.md](core/collection-metadata.md) — the collection's `metadata` block and its
  `verifiedRun` record: fields, the single normaliser, the repair-versus-normalisation rule, and how both
  survive export, import and backup.
- [core/demo-collections.md](core/demo-collections.md) — the shipped demo collections: the generated
  catalogue, the "adding a demo" recipe, the document contract, the compatibility gate, and the
  authored-language limitation.

### [👁️ view-system/](view-system/)

View architecture and UI components documentation. See the
[view-system index](view-system/index.md) for the full table of contents, and
[firmware-build-view-architecture.md](view-system/firmware-build-view-architecture.md) for the
Firmware tab and
[wiring-tab-architecture.md](view-system/wiring-tab-architecture.md) for the Wiring tab.

### [📦 nodes/](nodes/)

Node definitions, transpiler, and code generation system.

- [nodes/addons/index.md](nodes/addons/index.md) - Add-on node packages authoring guide:
  an overview of an add-on's parts (manifest, `moa_` module namespace, variants, node definitions,
  generators, capability checks) with per-feature detail documents under `nodes/addons/`.
- [nodes/graph-json-format.md](nodes/graph-json-format.md) - The collection document a hand-written
  demo, fixture or bug reproduction is written in: the nine keys a stored node carries, the connector
  indices a connection names, the optional blocks other pages own, and the validator command that
  checks the file before it is used.
- [nodes/node-docs-generation.md](nodes/node-docs-generation.md) - The pipeline behind the generated
  node reference: package resolution through the merged built-in/add-on view, the port model, the
  Markdown and JSON writers, the versioned artefact beside each page, and the drift, coverage and
  golden gates that keep it honest.
- [nodes/generated/index.md](nodes/generated/index.md) - Generated node reference: per node package,
  one page plus a `<package>.json` artefact with each connector's index and description and its
  *Shown for* condition, the controls, the per-option reveal tables and the complete default control
  values of every shipped type, written from the definitions by `uv run mo nodes docs` and gated by
  `uv run mo nodes docs --check`.
- [nodes/core-tuple-node-system.md](nodes/core-tuple-node-system.md) - The `core.tuple` value type
  and the built-in tuple nodes (`compose`, `decompose`, `tuple-select`) plus the single-channel
  `select`, the indexed N-way `select-index` mux, and the union rule that follows a node's active
  inputs.
- [nodes/core-pin-node-system.md](nodes/core-pin-node-system.md) - The `core` pin nodes
  (`adc-input`, the `adc-array` ADC Block, `dac-output`, `digital-input`, `digital-output`,
  `voltage-divider`), their target capabilities, and the paced `vars.array` capture contract.
- [nodes/irq-node-system.md](nodes/irq-node-system.md) - The `irq` node package: `interrupt-input`
  and `interrupt-enable`, the `otter_irq/interrupts.py` runtime contract, the 1:1:1 interrupt-name
  binding, and the exact generated statements.
- [nodes/signal-triggered-graphs.md](nodes/signal-triggered-graphs.md) - Cross-graph pulse signals and
  the `event` execution type (`any`/`all` trigger, run-on-start, generated-code shape, validation).
- [nodes/function-graphs.md](nodes/function-graphs.md) - The `function` execution type and the graph
  function contract: signature and port rules, structural input/output nodes, the settings editor,
  generated `function_graph.<id>` palette nodes, emitted `async def` code with hoisted init,
  validation message ids, and graph copy/paste.

### [🔌 device-communication/](device-communication/)

Device communication protocols, WebSerial API integration, and testing procedures.

- [device-communication/device-connection-ui.md](device-communication/device-connection-ui.md) -
  The one device connection surface: the `DeviceConnectionMonitor` state table, the title-bar badge,
  the connection dialog and the one-writer port rule.
- [device-communication/micropython-protocol.md](device-communication/micropython-protocol.md) -
  The raw-REPL frame (`OK` + stdout + `0x04` + stderr + `0x04` + `>`), entry/exit timing, and the
  stdout-vs-stderr error contract, verified against the pinned MicroPython sources.
- [device-communication/websocket-serial-bridge.md](device-communication/websocket-serial-bridge.md) -
  The `/serial` byte pipe: wire frames, port ownership, `exclusive` open with retry, and the
  `read(4096)` coalescing contract the protocol layer must survive.

### [🚀 deployment/](deployment/)

Deployment system architecture, access control, and device deployment APIs.

- [deployment/deploy-layout.md](deployment/deploy-layout.md) - Ownership contract for the top-level
  `deploy/` tree, the shared toolchain pin source, and the boundary that keeps node-package source
  upload out of the build/flash backends.
- [deployment/configuration.md](deployment/configuration.md) - Configuration reference: precedence
  chain, `micro-otter.toml` schema, platform defaults, state directory, and the `toolchain` /
  `doctor` / `serve` contracts.
- [deployment/deployment-system-architecture.md](deployment/deployment-system-architecture.md) -
  End-to-end deployment architecture.
- [deployment/hosted-webapp.md](deployment/hosted-webapp.md) - The browser-only hosted build: the
  Vite hosted mode and its env seam, what `/api` and the Firmware tab lose, the CSP, the fixed
  project links, the shipped `privacy.html`, `webapp-build.json`, and `mo webapp build` /
  `mo webapp upload`.

### [⚙️ mpy-precompilation/](mpy-precompilation/)

Developer documentation for MicroPython `.mpy` precompilation workflows, compile-profile metadata, and canonical hash behavior.

### [🧱 firmware-compile/](firmware-compile/)

Developer documentation for firmware-embedded runtime compile contracts, packaging rules, metadata schema, and integration boundaries.

- [firmware-compile/build-backend-contract.md](firmware-compile/build-backend-contract.md) -
  `BuildBackend` protocol, registry, selection precedence, and the ESP-IDF adapter.
- [firmware-compile/flash-backend-contract.md](firmware-compile/flash-backend-contract.md) -
  `FlashBackend` protocol, registry, selection precedence, and the esptool adapter.
- [firmware-compile/board-catalog-contract.md](firmware-compile/board-catalog-contract.md) -
  Board catalog schema, including the optional backend metadata.
- [firmware-compile/process-streaming.md](firmware-compile/process-streaming.md) -
  The one seam every build/flash subprocess runs through: streamed lines, cancellation, timeout, and
  the `output`-frame mapping.
- [firmware-compile/firmware-runtime-payload-contract.md](firmware-compile/firmware-runtime-payload-contract.md) -
  What one image carries end to end: runtime modes, the frozen layout and relative-name invariant,
  the first-boot materialized `/`, the boot sequence, the deploy routing matrix, and the verification
  recipe.
- [firmware-compile/package-selection.md](firmware-compile/package-selection.md) -
  Which packages an image embeds (`packageIds`), the frozen variant, the packaging mode, and why that
  never affects source upload.
- [firmware-compile/archive-source-contract.md](firmware-compile/archive-source-contract.md) -
  The one "where is the archive?" rule for `addon.install`, `firmware.import`, and the
  `mo addons` / `mo firmware` verbs: the path policy, the URL policy, and the reproducible
  directory→zip packaging.
- [firmware-compile/server-firmware-api.md](firmware-compile/server-firmware-api.md) -
  `GET /api/server-capabilities`, its feature keys (including `local-file-access`), and the loopback
  `Host`/`Origin` trust model.
- [firmware-compile/firmware-build-websocket-protocol.md](firmware-compile/firmware-build-websocket-protocol.md) -
  The `WS /firmware` frame contract: client/server frames, the `fs.list` side channel, stable error
  codes, cancel/timeout/cleanup.
- [firmware-compile/firmware-deploy-contract.md](firmware-compile/firmware-deploy-contract.md) -
  The headless deploy helper: request/report types, image resolution, deploy payload, `flash-*` codes.
- [firmware-compile/firmware-index.md](firmware-compile/firmware-index.md) -
  `tools/make_release_index.py`: the `index.json` and release-body shape a manual firmware release
  publishes, why the `--base-url` is required, and the `release-index-*` failure codes.
- [firmware-compile/firmware-release-script.md](firmware-compile/firmware-release-script.md) -
  `tools/publish_firmware_release.py`: the one command that builds, gates and uploads a firmware
  release at its existing `firmware-v*` tag, its `firmware-release-*` failure codes, and what it
  leaves manual.

## 📚 Additional Resources

### Development Planning

- `dev/todos/` - Implementation plans and roadmaps: one folder per plan with an `overview.md` plus one
  file per phase, and finished plans under `dev/todos/_done/`
- `dev/nodes/` - Node type design documents

### AI Guidance

- [AGENTS.md](../../AGENTS.md) - Canonical, harness-agnostic instructions for AI coding agents
- [ai/README.md](../../ai/README.md) - Canonical skills and the Cline/Copilot adapter layout

### Testing

- `../../tests/` - Unit and integration test suites
- Each architecture doc references related test files
- `guides/testing-architecture.md` - Framework/runner conventions for JS, browser, and Python tests

### Tools

- [../tools/mpy-runtime-workflow.md](../tools/mpy-runtime-workflow.md) - MPY tooling workflow for probing device ABI, compiling runtime profiles, and deploying .mpy files.
- [mpy-precompilation/hash-spec.md](mpy-precompilation/hash-spec.md) - Canonical compile-profile hash specification for Python and JavaScript parity.
- [../workflow/release/index.md](../workflow/release/index.md) - The release overview: which page to follow for each task, the order the steps take, the one-time setup and the rules that always apply.
- [../workflow/release/app.md](../workflow/release/app.md) - Release the app from the merge-minted `v<version>` tag: **Release draft**, the TestPyPI rehearsal, a manual wheel and exe check, publishing, and the PyPI upload.
- [../workflow/release/webapp.md](../workflow/release/webapp.md) - Release the hosted web app only: what qualifies, the build, the upload with `--verify` and the version check.
- [../workflow/release/firmware.md](../workflow/release/firmware.md) - Release the firmware: the one command that checks `release.json`, builds, gates and uploads at the `firmware-v<base>` tag the merge workflow minted.
- [../workflow/release/details.md](../workflow/release/details.md) - The release reference: tag naming, what a release contains, the docs-site lifecycle, the pipeline detail, fallbacks, checks and rules.

## 🤝 Contributing

When adding new documentation:

1. Place files in the appropriate subfolder within `docs/dev/`
2. Follow existing naming conventions (kebab-case)
3. Update the subfolder's `index.md` with a short description
4. Cross-reference related documents
5. Include code examples where applicable
6. Link to implementation files

## 📝 Documentation Standards

- Use clear, descriptive headings
- Include code examples for complex concepts
- Cross-reference related documents
- Keep examples up-to-date with implementation
- Explain **why** not just **what**
- Document design decisions and trade-offs

For general documentation, see `docs/general/`.
