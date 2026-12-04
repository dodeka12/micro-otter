# Changes since version 1.44.2

## New Features

- **Demo collections.** Hamburger menu → **Collection → Browse Demos** opens a shelf of finished
  programs shipped with Micro-Otter, with a filter, sortable Title / Tags / Author columns, and a
  Status column that says why a demo cannot run in the current setup. Inserting one creates an
  ordinary collection you can edit, rename, export or delete.
- **First-run welcome.** On the first start after a release, a welcome dialog offers the starter demo
  once per feature release and points at the picker, the settings and the documentation. Dismissing it
  costs nothing and startup never waits on it.
- **Collection settings.** A collection can carry a description, tags, author, licence, licence URL
  and source, edited in Collection Settings and shown wherever the collection is identified. Existing
  collections gain the block on first load, silently.
- **Verified-run record.** *Record successful run* stores the date, app version, runtime, target,
  collection version and package versions of a run you confirmed on the device; *Remove record*
  deletes it. The record is your note, not a guarantee: the app cannot check whether a program worked.
- **Demo authoring.** A demo is an exported collection dropped into the demo folder; the catalogue is
  generated from that folder, so a build cannot list a demo it does not ship or ship one it does not
  list.
- **Wiring tab.** Every collection has one extra tab that lists every pin the program uses, across all
  graphs, with a note you type beside it; the note stays with the node and its slot, so choosing a
  different pin keeps the text.
- **Wiring diagram.** A collection can now carry one picture of the bench: import an SVG under the pin
  table, caption it, zoom and pan it, fit it back to view, download it again or remove it. The picture is
  stored inside the collection, so it travels with an export and a backup, and it is never uploaded to the
  device.

## Bug Fixes

- A withdrawn demo no longer leaves its tag translations behind in the shipped locales.
- The welcome dialog's settings pointer names the language, theme and collection options instead of
  describing them.

## Refactor

- The demo catalogue carries file names and the starter only; a demo's title, tags and author are read
  from the demo's own document, so the shelf and the inserted collection cannot disagree about what a
  demo is called. The shelf loses its Level column and the per-language catalogue text with it.

## Build

- **Package installs need approval** — the agent instructions forbid installing or upgrading a
  package, and adding a dependency, before the maintainer agrees; the request has to name the
  package and state what it costs (a lockfile change, a new published dependency) first, and until
  then only what the lockfile already provides may be used.
- **The dev container runs as your user** — the container runs as the image's own account with its uid
  rewritten to yours, so files it creates in the bind-mounted workspace stay yours instead of becoming
  root-owned and unmanageable on the host. No `sudo` is installed anywhere: `uv` moves onto the shared
  path, the ESP-IDF launcher is linked into the mounted toolchain root, and the GPG keyring and the agent
  history live in that account's home. Setup stops with the exact host command when a tree is still
  root-owned instead of failing later inside the installers. An existing checkout needs one one-time
  ownership sweep, one keyring reclaim, one rebuild and one `gh auth login`; the dev container guide
  carries the recipe.
