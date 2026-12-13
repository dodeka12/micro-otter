# Changes since version 1.50.0

## New Features

- **The node reference describes every port and every option** — each generated page now prints a
  connector's description and the selections that leave it visible, an option table for every
  dropdown whose options change which ports or controls show, and the values a new node is seeded
  with, so a hand-written graph can be read off one page instead of the definitions, the app's
  hydration code and the device-side Python.
- **The server builds the reference** — `uv run mo nodes docs` writes one Markdown page and one
  versioned JSON artefact per package plus an index, for built-in packages and installed add-ons
  alike. `--check` writes nothing and fails the build when a page or an artefact drifts, and
  `--package`, `--format` and `--out` let an add-on author document their own nodes outside the
  package folder. An artefact carries the same facts as its page for a tool that wants data instead
  of Markdown.
- **Every option that changes what shows describes itself** — the 145 options of the 21 inline
  dropdowns that show or hide ports, plus the input-row pickers that do the same, now carry a
  one-sentence description. The doc build refuses to write the reference while one is missing and
  names the package, type, control and option; a dropdown whose options are resolved at run time is
  exempt because it has no inline option to describe.
- **A hand-written graph is checked against its options** — `npm run validate:collection-json` now
  also reports a wire into a port the selected control value hides, an `inputDefaults` key that names
  no input, and a node id the generated Python name cannot carry, each with the cause in the report.
  The shipped demo documents are checked as a corpus by the same command.

- **A sine-wave demo ships with the app** — the new **NeoPixel Sine Wave** collection animates a wave
  along a 60-LED strip on an ESP32-S3 Mini: one lane turns uptime into a phase wrapped into a single
  turn, a second writes two 30-sample periods into the buffer the array node reuses, and the strip
  node receives that array on Channel 0 about thirty times per second. Three boxes on the canvas
  explain the clock, the wave span and the transmission cost, and the wiring tab carries the data pin.

- **The reference names what an unwired input contributes** — every generated page now prints a
  *Default input values* block beside the *Default control values* one, so a hand-written graph can
  read a port's resting value off the page instead of the definition, and the JSON artefact carries
  the same map as `seededInputValues`. The golden fixture pins both maps against the app's own
  control classes, so the page cannot drift from what a fresh node really holds.

## Breaking Changes

- **The doc build needs `uv`** — `npm run generate:node-reference` and `npm run check:node-reference`
  now delegate to `uv run mo nodes docs`, and the JavaScript renderer that wrote the pages before is
  gone, so a checkout without the Python environment can no longer rebuild or verify the reference.
  The generated pages keep their folder, file names and command names, and gain a `<package>.json`
  artefact each.

## Refactor

- **The reference states the span of a wave** — the sine, square and sawtooth options of
  `vars.array-set` and its Period Count port now say that a wave writes Period × Period Count samples
  from Start and leaves the rest of the array untouched, so the page no longer reads as if a wave
  rescales the whole array.
- **A hand-written graph is pointed at the type's user page and reports the gaps it finds** — the graph
  JSON page now says which of the three pages answers which question, documents `triggerIntervalMs` as
  the loop cadence instead of an event-only setting, names the `irq` execution type the record had
  dropped, and the graph-document skill gained a step that reads `user-docs/nodes/<package>/<type>.md`
  plus a rule to report every question the pages left open and ask before closing it. The skill's own
  envelope reference repeats the `irq` type and the cadence, so the procedure cannot contradict the
  page it points at.
- **A hand-written demo is a legitimate way to author one** — the demo page no longer forbids editing a
  demo document. It says when the app is the right tool (a human building a collection, who then
  exports it) and when the JSON route is (an agent, or an author without the hardware), and requires
  the same validator, writer and device run either way; an unrun demo ships without `verifiedRun`.
  The Time node's page now says the tick counter wraps and leaves the period to the port, instead of
  implying only the microsecond counter does.
- **The Interval setting says what the number means** — the graph toolbar, the settings view and the
  graph-mode table now call it the period between the starts of consecutive passes, which is what the
  generated loop keeps.
- **The port-visibility rule has a second implementation, held by a golden fixture** — the Python
  reader that builds the documentation model reproduces the app's visibility rule and its seeded
  control values; `tests/fixtures/node-docs/oracle.json`, written by a tool from the app's own code,
  is what a test compares it against. The rule that a connector index is a position in the declared
  list, never in the visible one, is now stated in the graph JSON page.
