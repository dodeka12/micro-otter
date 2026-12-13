---
name: graph-json
description: Write or edit a Micro-Otter collection JSON document by hand — a demo, a test fixture, a bug reproduction — using the nine-key node record, the connector indices of the generated node reference, the type's user page for its run-time behaviour and the validator command, including the report of any gap the pages leave. Use when a collection document has to be authored outside the editor, or when a hand-written document loads but misbehaves.
license: GPL-3.0-only
---

Use this skill when a Micro-Otter collection document has to be written or changed by hand instead of
in the editor: a shipped demo, a test fixture, a bug reproduction, or a document a user pasted into an
issue.

The format page is [docs/dev/nodes/graph-json-format.md](../../../docs/dev/nodes/graph-json-format.md);
this skill is the procedure, and the `references/` files carry the detail. Read the format page before
the first edit of a session, not after the validator complains.

## The one thing to know

A stored node is **nine keys** — identity, the user's name, geometry, collapse state and two value maps
— and nothing else. Ports, controls, icon, colour, display name and height are rebuilt from the node
package's definition when the document loads. So a hand-written document names node *types*, never node
internals, and the shipped packages are the only source of truth for what a type offers.

## Procedure

1. **Start from the smallest valid envelope**: `id`, `title`, `targetId`, `deviceRuntimeId`, `version`,
   `webAssetGenerationMode`, `metadata`, `graphs`, `activeGraphIdx`, `history: null`. Leave out
   `wiring`, `diagram` and `verifiedRun` — all three are optional. Copy the shape from
   [references/envelope.md](references/envelope.md) or from a shipped demo under
   `src/micro_otter/nodes/device/graphs/demo/`.
2. **Add graphs, then nodes.** Each node carries exactly the nine keys of
   [references/minimal-node.md](references/minimal-node.md); keep the key order, because the writer
   always emits that order and the diff stays readable.
3. **Take the type's two default maps from the generated reference**,
   `docs/dev/nodes/generated/<packageId>.md`. Paste its **Default control values** block verbatim into
   `controlValues` and its **Default input values** block into `inputDefaults`, then change only the
   values you mean to change. A control or input you leave out keeps the value the page prints, and
   one you misspell is silently dropped.
4. **Read the type's behaviour page as well** — `user-docs/nodes/<package>/<type>.md`, the counterpart of
   its generated page with the same node names (the file name is the type id without its package
   prefix: `core.math` → `core/math.md`). The generated page says what a node *offers* (ports,
   controls, defaults, option reveals); the user page says what it *does* at run time, and that is what
   decides the shape of a working graph: how far a `vars.array-set` wave reaches, that a NeoPixel frame
   identical to the last one is not retransmitted, that a transmission costs about 30 µs per LED and so
   bounds the graph interval from below, which channels a driver accepts. Skipping this page is how a
   document loads, validates and then does nothing on the device.
5. **Write connections last.** A connection names its ends by node id and picks the port by *position*
   in the hydrated port list (`fromIndex` / `toIndex`), not by connector id. Read the index from the
   **Connectors** table of the generated page; its *Shown for* column names the selections that leave
   an input visible, and the **Options** table lists, per option, the ports that option shows. Hiding
   a port never renumbers the others, so pick the option first and the index second. See
   [references/connector-indices.md](references/connector-indices.md).
6. **Run the validator and fix what it prints**:
   `npm run validate:collection-json -- <file>` (see *Validation* below). It exits `0` with `ok` or
   `1` with one line per problem, each shaped `graph → node → detail`.
7. **Only then** use the document: drop it into a fixture folder, a demo folder, or attach it to the
   issue. A shipped demo is generated, not edited by hand: change its source and run
   `npm run generate:demo-documents`.
8. **Report the gaps the pages left**, and ask before closing them — see *Report the gaps, and ask*.

## Report the gaps, and ask

Writing a document by hand is also the sharpest test of the pages that claim to describe it. Whenever a
question about a shipped type or about the format cannot be answered from this skill, the
[format page](../../../docs/dev/nodes/graph-json-format.md), the generated reference or the type's user
page, that is a **documentation gap**. Do not answer it from the generator, the device driver, the
transpiler or a test and then move on as if the pages had said it.

1. **Keep the question.** Write down what you asked, which page should have answered it, and what the
   answer turned out to be together with where it actually came from.
2. **Finish the document first.** A gap is reported next to the work, never instead of it: complete the
   graph with the best answer you have, then report.
3. **Ask before closing it.** Name the page, the sentence you would add and the fact it would state, and
   wait for the user's go-ahead. Closing a gap changes documentation that ships — a definition edit
   regenerates the reference and needs its own check run and changelog line — so this is the user's
   decision, not an unrequested tidy-up.
4. **Close it where the fact belongs**: what a type *offers* in the definition's `description` cells
   (then `uv run mo nodes docs`); what a node *does* in its `user-docs/nodes/<package>/<type>.md`; what
   the *document* carries in the format page; the *procedure* for writing one here.
5. **Say when there is no gap.** If every question had an answer on a page, report that too — it is the
   signal that the pages are keeping up with the nodes.

A gap left in the chat is lost: the next author pays for the same question, and usually pays for it by
reading the driver. Report every gap you hit, including the ones that look obvious in hindsight.

## Hard rules

- **Never** write `inputs`, `outputs`, `controls`, `typeName`, `title`, `icon`, `color` or `height` on a
  node. They are derived at load and ignored in the document, so a value there is a lie that survives
  review and disappears at runtime.
- **Never guess** a connector index or invent a control id. An out-of-range index drops the connection
  silently; an undeclared control key is dropped silently; a wire into a port the selected option
  hides loads but is drawn nowhere. The validator is the only thing that says so, and it names which
  of the three it found.
- **Read the user page before the driver.** A run-time question the generated reference does not answer
  belongs to `user-docs/nodes/<package>/<type>.md`. When neither page answers it, report the gap (see
  *Report the gaps, and ask*) instead of opening the Python and leaving the pages as they were.
- **Never hand-edit** a shipped demo document under `src/micro_otter/nodes/device/graphs/demo/` or a
  page under `docs/dev/nodes/generated/`: both are generated and both have a `check:` script that fails
  the build on drift.
- Keep node ids unique inside their graph and stable; connections and `wiring` notes refer to them.
- A node type whose id no shipped package provides loads as a placeholder: it keeps its place and its
  wires, draws the message from `core/missing-node-type-issue.ts`, and blocks transpile and deploy. That
  is the correct state for a document that exercises a missing package — not a bug to work around by
  inventing ports.
- Keep `history` at `null`. A stored document carries no undo stack.

## Validation

```bash
npm run validate:collection-json -- path/to/collection.json
```

```
ok
```

The command is the gate: it loads the file through the same reader the editor uses, hydrates it with
the shipped node packages, and reports an unknown node type, a connection whose endpoint is missing, a
connector index outside the hydrated port list, a connection into a port the selected control value
hides, a control key the type does not declare, an `inputDefaults` key that names no input, a node id
that cannot become a Python name, and a `targetId` / `deviceRuntimeId` the shipped device tree does
not define. Nothing else checks a hand-written document — the loader is forgiving by design, so a
broken file opens without complaint.

## References

- [references/envelope.md](references/envelope.md) — every top-level key and the block that owns it.
- [references/minimal-node.md](references/minimal-node.md) — the nine stored keys with their types.
- [references/connector-indices.md](references/connector-indices.md) — the index rule, the
  control-dependent-port caveat, and how to read the generated table.
- [references/worked-example.md](references/worked-example.md) — a complete two-node document, with the
  validator output it produces. The test suite validates this document, so an example that drifts fails.
- `user-docs/nodes/<package>/<type>.md` — not part of this skill, but the page step 4 sends you to: the
  run-time behaviour of every type, one page per node, under the same names as its generated page.
