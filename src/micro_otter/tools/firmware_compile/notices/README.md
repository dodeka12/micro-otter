# Canonical firmware licence texts

These files are the wheel's self-contained fallback for the licence texts a firmware notice
quotes. The build backend's own copy wins whenever it is readable; the notice says which of the
two it used. A copy is needed because a notice must also be renderable where no toolchain exists:
packaging an image exported months earlier, importing a package, or regenerating a release asset.

The same pattern as `tools/open-source-package-overrides.json` applies here: the wheel carries the
canonical data it needs instead of reaching back into a toolchain or a repository checkout.

| File | Copied from | Version |
| --- | --- | --- |
| `licenses/Apache-2.0.txt` | `<esp-idf>/LICENSE` | ESP-IDF 5.5.2 |
| `licenses/MIT.txt` | `<micropython>/LICENSE` | MicroPython 1.29.0 |
| `licenses/BSD-3-Clause.txt` | `<esp-idf>/components/lwip/lwip/COPYING` | ESP-IDF 5.5.2 |
| `licenses/GPL-2.0-only.txt` | `<esp-idf>/components/esptool_py/LICENSE` | ESP-IDF 5.5.2 |
| `licenses/GPL-3.0-only.txt` | this repository's `LICENSE` | Micro-Otter source tree |

Re-verify a copy with the path above before trusting it. The files are copied byte-for-byte and are
never edited; the SHA-256 of each copy is recorded when a notice is rendered from it.

`lib/uzlib`, which MicroPython links, has no licence file of its own. Its component row is reported
under the component that supplies the text, with that fact stated in the row. BSD-2-Clause and Zlib
have no verified source document in either pinned tree, so no canonical copy is invented for them:
an unrecognised text is quoted verbatim from the toolchain and labelled *licence not identified*.
